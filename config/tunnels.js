'use strict';

const fs = require('fs');
const path = require('path');

const TUNNELS_PATH = path.join(__dirname, 'tunnels.json');

let cached = {};
let cachedMtimeMs = -1;

function getTunnels() {
  try {
    const stat = fs.statSync(TUNNELS_PATH);
    if (stat.mtimeMs !== cachedMtimeMs) {
      const raw = fs.readFileSync(TUNNELS_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      cached = parsed && typeof parsed === 'object' ? parsed : {};
      cachedMtimeMs = stat.mtimeMs;
    }
  } catch (_) {
    // Missing or unreadable file: keep safe empty fallback.
    if (cachedMtimeMs === -1) cached = {};
  }
  return cached;
}

function normalizeUrl(value, trailingSlash = false) {
  const s = String(value || '').trim();
  if (!s) return '';
  const withScheme = s.includes('://') ? s : `https://${s}`;
  if (trailingSlash) return withScheme.endsWith('/') ? withScheme : `${withScheme}/`;
  return withScheme.replace(/\/+$/, '');
}

function hostOnly(value) {
  const s = String(value || '').trim();
  if (!s) return '';
  try {
    if (s.includes('://')) return new URL(s).hostname;
  } catch (_) {}
  return s.replace(/\/+$/, '').split(':')[0];
}

module.exports = { TUNNELS_PATH, getTunnels, normalizeUrl, hostOnly };
