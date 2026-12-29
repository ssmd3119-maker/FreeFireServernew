// Shared helpers for the admin, shop and reward pages.
(function () {
  var P = {
    gem: '<path d="M6 3h12l4 6-10 13L2 9z"/><path d="M2 9h20M12 22 8 9l4-6 4 6z"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    users: '<circle cx="9" cy="7" r="4"/><path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2M16 3.1a4 4 0 0 1 0 7.8M22 21v-2a4 4 0 0 0-3-3.9"/>',
    gift: '<path d="M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z"/>',
    cart: '<circle cx="9" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 2-1.6L22 6H6"/>',
    home: '<path d="m3 10 9-8 9 8v11H3z"/><path d="M9 21v-8h6v8"/>',
    log: '<path d="M4 6h16M4 12h16M4 18h10"/>',
    out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'
  };
  window.icon = function (n) { return '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + (P[n] || '') + '</svg>'; };
  document.querySelectorAll('[data-i]').forEach(function (e) { e.insertAdjacentHTML('afterbegin', window.icon(e.dataset.i)); });
  window.esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  window.$ = function (id) { return document.getElementById(id); };
  window.note = function (el, kind, text) { el.hidden = !text; el.className = 'note ' + kind; el.textContent = text || ''; };
  // Run fn again and again while the page is visible, never two at once.
  window.live = function (fn, ms) {
    var busy = false;
    async function tick() {
      if (busy || document.hidden) return;
      busy = true;
      try { await fn(); } catch (e) { /* offline: try again next time */ } finally { busy = false; }
    }
    setInterval(tick, ms);
    document.addEventListener('visibilitychange', tick);
  };
  window.api = async function (method, url, body, headers) {
    var r = await fetch(url, { method: method, headers: Object.assign({ Accept: 'application/json', 'Content-Type': 'application/json' }, headers), body: body ? JSON.stringify(body) : undefined });
    var d = await r.json().catch(function () { return {}; });
    if (r.status === 429) d.message = d.error = 'Too many tries. Please wait a little and try again.';
    d._status = r.status; d._ok = r.ok; return d;
  };
})();
