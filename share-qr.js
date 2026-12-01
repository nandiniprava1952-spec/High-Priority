/* Share-app QR: adds a small button that opens a QR code of this app's address.
   Works offline (QR is drawn on the device). Needs lib/qrcode.js next to it.
   Usage: <script src="share-qr.js" data-name="App name" data-accent="#1f5fbf"></script>
   Call ShareQR.open() from any menu/button of your own if you prefer. */
(function () {
  'use strict';
  var S = document.currentScript;
  var BASE = S && S.src ? S.src.replace(/[^\/]*$/, '') : './';
  var NAME = (S && S.dataset.name) || document.title || 'App';
  var ACC = (S && S.dataset.accent) || '#1f5fbf';
  var POS = (S && S.dataset.pos) || 'bottom-left'; // or 'top-right'
  var BOT = (S && S.dataset.bottom) || '78px'; // lift the button above your own bottom buttons
  var ready = false, box, fab, cv, urlEl, msg;

  function appUrl() { return location.href.split('#')[0].split('?')[0].replace(/index\.html$/i, ''); }

  function withLib(cb) {
    if (window.QRCodeLib) return cb();
    var s = document.createElement('script');
    s.src = BASE + 'lib/qrcode.js';
    s.onload = cb;
    s.onerror = function () { say('Could not load QR code'); };
    document.head.appendChild(s);
  }

  function draw(text, px) {
    var q = new QRCodeLib(-1, 3); q.addData(text); q.make();
    var n = q.getModuleCount(), quiet = 2, total = n + quiet * 2, s = Math.max(1, Math.floor(px / total)), size = s * total;
    cv.width = cv.height = size;
    var c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, size, size); c.fillStyle = '#000';
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (q.isDark(r, k)) c.fillRect((k + quiet) * s, (r + quiet) * s, s, s);
  }

  function say(t) { if (msg) { msg.textContent = t; clearTimeout(say.t); say.t = setTimeout(function () { msg.textContent = ''; }, 2200); } }

  function css() {
    var st = document.createElement('style');
    st.textContent =
      '.sqr-fab{position:fixed;' + (POS === 'top-right' ? 'right:12px;top:calc(12px + env(safe-area-inset-top,0px));' : 'left:12px;bottom:calc(' + BOT + ' + env(safe-area-inset-bottom,0px));') + 'z-index:25;width:46px;height:46px;border-radius:50%;border:0;background:' + ACC + ';color:#fff;box-shadow:0 3px 10px rgba(0,0,0,.3);display:grid;place-items:center;padding:0;cursor:pointer}' +
      '.sqr-fab svg{width:24px;height:24px}' +
      '.sqr-ov{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.6);display:none;align-items:center;justify-content:center;padding:16px;font:16px/1.4 "Noto Sans Oriya",Kalinga,system-ui,sans-serif}' +
      '.sqr-ov.on{display:flex}' +
      '.sqr-card{background:#fff;color:#14211f;border-radius:18px;padding:18px 16px;width:min(92vw,360px);max-height:92vh;overflow:auto;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.4)}' +
      '.sqr-card h2{margin:0 0 2px;font-size:1.1rem;color:' + ACC + '}' +
      '.sqr-card p{margin:0 0 10px;color:#5b6b68;font-size:.85rem}' +
      '.sqr-card canvas{width:min(72vw,260px);height:auto;image-rendering:pixelated;border:1px solid #dbe4e2;border-radius:10px;display:block;margin:0 auto}' +
      '.sqr-url{margin:8px 0 2px;word-break:break-all;color:#5b6b68;font:12px/1.3 ui-monospace,Menlo,Consolas,monospace}' +
      '.sqr-row{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:12px}' +
      '.sqr-row button{min-height:42px;padding:6px 14px;border-radius:999px;border:2px solid ' + ACC + ';background:#fff;color:' + ACC + ';font:700 .9rem system-ui,sans-serif;cursor:pointer}' +
      '.sqr-row button.p{background:' + ACC + ';color:#fff}' +
      '.sqr-msg{min-height:1.3em;margin-top:6px;font-size:.82rem;color:#5b6b68}' +
      '@media print{.sqr-fab,.sqr-ov{display:none!important}}';
    document.head.appendChild(st);
  }

  function build() {
    if (ready) return; ready = true; css();
    fab = document.createElement('button');
    fab.className = 'sqr-fab'; fab.type = 'button';
    fab.setAttribute('aria-label', 'Share app with QR code'); fab.title = 'Share app (QR)';
    fab.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 3h8v8H3V3zm2 2v4h4V5H5zm8-2h8v8h-8V3zm2 2v4h4V5h-4zM3 13h8v8H3v-8zm2 2v4h4v-4H5zm9-2h2v2h-2v-2zm2 2h2v2h-2v-2zm2-2h2v2h-2v-2zm-4 4h2v2h-2v-2zm4 0h2v2h-2v-2zm-2 2h2v2h-2v-2z"/></svg>';
    fab.onclick = open;

    box = document.createElement('div');
    box.className = 'sqr-ov'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Share app');
    box.innerHTML =
      '<div class="sqr-card"><h2></h2><p>Scan to open &amp; install · ସ୍କାନ୍ କରି ଖୋଲନ୍ତୁ</p>' +
      '<canvas width="260" height="260" aria-label="QR code"></canvas><div class="sqr-url"></div>' +
      '<div class="sqr-row"><button type="button" class="p" data-a="share">Share · ସେୟାର୍</button><button type="button" data-a="copy">Copy link</button><button type="button" data-a="png">Save QR</button><button type="button" data-a="close">Close</button></div>' +
      '<div class="sqr-msg" role="status"></div></div>';
    box.querySelector('h2').textContent = NAME;
    cv = box.querySelector('canvas'); urlEl = box.querySelector('.sqr-url'); msg = box.querySelector('.sqr-msg');
    box.addEventListener('click', function (e) {
      if (e.target === box) return close();
      var a = e.target.getAttribute && e.target.getAttribute('data-a'); if (!a) return;
      if (a === 'close') close(); else if (a === 'copy') copy(); else if (a === 'png') save(); else if (a === 'share') share();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && box.classList.contains('on')) close(); });
    document.body.appendChild(fab); document.body.appendChild(box);
  }

  function open() {
    build();
    withLib(function () {
      var u = appUrl();
      try { draw(u, 520); } catch (e) { say('Link too long for QR'); }
      urlEl.textContent = u; box.classList.add('on');
      var b = box.querySelector('[data-a=share]'); if (b) b.focus();
    });
  }
  function close() { box.classList.remove('on'); if (fab) fab.focus(); }

  function copy() {
    var u = appUrl(), ok = function () { say('Link copied ✓'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).then(ok, function () { say(u); });
    else { var t = document.createElement('textarea'); t.value = u; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); ok(); } catch (e) { say(u); } t.remove(); }
  }
  function png(cb) { var u = appUrl(); draw(u, 1024); cv.toBlob(function (b) { draw(u, 520); cb(b); }, 'image/png'); }
  function save() {
    png(function (b) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(b);
      a.download = (NAME.replace(/[^\w]+/g, '-').toLowerCase() || 'app') + '-qr.png';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    });
  }
  function share() {
    var u = appUrl(), data = { title: NAME, text: NAME, url: u };
    if (!navigator.share) return copy();
    png(function (b) {
      try {
        var f = new File([b], 'qr.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [f] })) data = { title: NAME, text: NAME + '\n' + u, files: [f] };
      } catch (e) { /* link-only share */ }
      navigator.share(data).catch(function () { });
    });
  }

  window.ShareQR = { open: open, close: close };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
