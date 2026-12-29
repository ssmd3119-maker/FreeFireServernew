'use strict';

/**
 * Lightweight local CDN server mirroring docker/cdn.nginx.conf.
 * Serves static assets from cdn/, proxies optional-pack fileinfo from Garena
 * first (falling back to local then empty 200), and proxies missing assets
 * from https://dl.cdn.freefiremobile.com.
 */
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream');
const logger = require('../logger');

const CDN_ROOT = path.resolve(__dirname, '..', '..', 'cdn');
const PORT = Number(process.env.CDN_PORT || 3005);
const UPSTREAM_HOST = 'dl.cdn.freefiremobile.com';

const MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.xml': 'application/xml',
};

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
}

function safeFilePath(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch (_) {
    return null;
  }
  const rel = decoded.replace(/^\/+/, '');
  const full = path.resolve(CDN_ROOT, rel);
  if (full !== CDN_ROOT && !full.startsWith(CDN_ROOT + path.sep)) return null;
  return full;
}

// Single "bytes=a-b" ranges only. null = send everything, 'invalid' = 416.
function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || '').trim());
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (m[1] && m[2] && Number(m[2]) < Number(m[1])) return null;
  return start > end ? 'invalid' : { start, end };
}

function tryServeLocal(filePath, req, res) {
  if (!filePath) return false;
  let stat;
  try {
    stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
  } catch (_) {
    return false;
  }
  const ext = path.extname(filePath).toLowerCase();
  const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  res.setHeader('X-CDN-Source', 'local');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('ETag', etag);
  res.setHeader('Last-Modified', stat.mtime.toUTCString());
  // no-transform: hot-update bundles are already gzip files checked by SHA-1.
  if (filePath.includes(`${path.sep}ABHotUpdates${path.sep}`)) res.setHeader('Cache-Control', 'public, no-transform');

  // The game resumes interrupted downloads with a Range request. Answering 200
  // with the whole file makes it append the wrong bytes and fail its checksum.
  let range = parseRange(req.headers.range, stat.size);
  const ifRange = req.headers['if-range'];
  if (range && ifRange && ifRange !== etag && ifRange !== stat.mtime.toUTCString()) range = null;
  if (range === 'invalid') {
    res.statusCode = 416;
    res.setHeader('Content-Range', `bytes */${stat.size}`);
    res.setHeader('Content-Length', 0);
    res.end();
    return true;
  }
  if (range) {
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${stat.size}`);
    res.setHeader('Content-Length', range.end - range.start + 1);
  } else {
    res.statusCode = 200;
    res.setHeader('Content-Length', stat.size);
  }
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  if (stat.size === 0) { res.end(); return true; }
  // pipeline closes the file when the client disconnects mid-download.
  pipeline(fs.createReadStream(filePath, range || {}), res, () => {});
  return true;
}

function sendEmpty200(res, source) {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/plain');
  res.setHeader('Content-Length', '0');
  res.setHeader('X-CDN-Source', source);
  res.end('');
}

function proxyUpstream(req, res, { onMiss }) {
  const upstreamReq = https.request(
    {
      hostname: UPSTREAM_HOST,
      port: 443,
      path: req.url,
      method: req.method === 'HEAD' ? 'HEAD' : 'GET',
      headers: {
        Host: UPSTREAM_HOST,
        'User-Agent': req.headers['user-agent'] || 'FreeFireCDN/1.0',
        ...(req.headers.range ? { Range: req.headers.range } : {}),
        ...(req.headers['if-range'] ? { 'If-Range': req.headers['if-range'] } : {}),
      },
      timeout: 15000,
    },
    (upRes) => {
      const code = upRes.statusCode || 502;
      if (onMiss && (code === 403 || code === 404 || code === 502 || code === 504)) {
        upRes.resume();
        onMiss();
        return;
      }
      res.statusCode = code;
      for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified', 'cache-control']) {
        if (upRes.headers[h] !== undefined) res.setHeader(h, upRes.headers[h]);
      }
      res.setHeader('X-CDN-Source', 'garena');
      upRes.pipe(res);
    }
  );
  upstreamReq.on('timeout', () => {
    upstreamReq.destroy();
    if (onMiss) onMiss();
    else if (!res.headersSent) { res.statusCode = 504; res.end('Gateway Timeout'); }
  });
  upstreamReq.on('error', () => {
    if (onMiss) onMiss();
    else if (!res.headersSent) { res.statusCode = 502; res.end('Bad Gateway'); }
  });
  upstreamReq.end();
}

const server = http.createServer((req, res) => {
  setCors(res);
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/health') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ status: 'ok', server: 'cdn' }));
    return;
  }

  const filePath = safeFilePath(urlPath);
  const isOptionalFileinfo = /^\/live\/ABHotUpdates\/android\/optional\/.+\/(fileinfo|fileinfo_latest)$/i.test(urlPath);
  const isFileinfo = /(fileinfo|fileinfo_latest)$/i.test(urlPath);

  // One line per finished download: status, resume offset, bytes and time.
  const began = Date.now();
  let sent = 0;
  const write = res.write, end = res.end;
  res.write = function (c, ...a) { if (c && typeof c !== 'function') sent += Buffer.byteLength(c); return write.call(this, c, ...a); };
  res.end = function (c, ...a) { if (c && typeof c !== 'function') sent += Buffer.byteLength(c); return end.call(this, c, ...a); };
  res.on('close', () => logger.info(
    `[CDN] ${req.method} ${req.url} -> ${res.statusCode} ${res.writableFinished || sent >= Number(res.getHeader('content-length')) ? 'done' : 'CLIENT DISCONNECTED'} ` +
    `${sent}/${res.getHeader('content-length') ?? '?'}B ${Date.now() - began}ms${req.headers.range ? ` range=${req.headers.range}` : ''}`
  ));

  // 1. Optional pack fileinfo: Garena first -> local -> empty 200
  if (isOptionalFileinfo) {
    proxyUpstream(req, res, {
      onMiss: () => {
        if (!tryServeLocal(filePath, req, res)) sendEmpty200(res, 'empty-fallback');
      },
    });
    return;
  }

  // 2. Branding assets: local only
  if (urlPath.startsWith('/assets/')) {
    if (!tryServeLocal(filePath, req, res)) {
      res.statusCode = 404;
      res.end('Not found');
    }
    return;
  }

  // 3. HotUpdate fileinfo: local first -> Garena -> empty 200
  if (isFileinfo) {
    if (tryServeLocal(filePath, req, res)) return;
    proxyUpstream(req, res, {
      onMiss: () => sendEmpty200(res, 'empty-fallback'),
    });
    return;
  }

  // 4. Everything else: local first -> Garena proxy
  if (tryServeLocal(filePath, req, res)) return;
  proxyUpstream(req, res, {});
});

server.listen(PORT, process.env.HTTP_BIND_HOST || undefined, () => {
  logger.info(`[cdn] listening on port ${PORT} (root=${CDN_ROOT})`);
});

function shutdown(sig) {
  logger.info(`[cdn] received ${sig}, shutting down.`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
