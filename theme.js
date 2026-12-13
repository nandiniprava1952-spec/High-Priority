/* Light / dark theme switch: a floating button in the lower-right corner, mirroring the share (QR) button on the left.
   The choice is remembered on this device; until the first tap the app follows the phone's own setting. */
(function () {
  'use strict';
  var KEY = 'mch-theme', root = document.documentElement, btn;
  function saved() { try { var v = localStorage.getItem(KEY); return v === 'dark' || v === 'light' ? v : null; } catch (e) { return null; } }
  function sysDark() { return !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches); }
  function current() { return saved() || (sysDark() ? 'dark' : 'light'); }
  function apply() { var s = saved(); if (s) root.setAttribute('data-theme', s); else root.removeAttribute('data-theme'); paint(); }
  var MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  var SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/></svg>';
  function paint() {
    if (!btn) return;
    var dark = current() === 'dark';
    btn.innerHTML = dark ? SUN : MOON;                      // shows what you will switch to
    var label = dark ? 'Switch to light theme' : 'Switch to dark theme';
    btn.setAttribute('aria-label', label); btn.title = label;
  }
  function toggle() { try { localStorage.setItem(KEY, current() === 'dark' ? 'light' : 'dark'); } catch (e) { /* not saved */ } apply(); }
  function build() {
    var st = document.createElement('style');
    st.textContent = '.theme-fab{position:fixed;right:12px;bottom:calc(78px + env(safe-area-inset-bottom,0px));z-index:25;width:46px;height:46px;border-radius:50%;border:2px solid #16a34a;background:#fff;color:#16a34a;box-shadow:0 3px 10px rgba(0,0,0,.3);display:grid;place-items:center;padding:0;cursor:pointer}.theme-fab svg{width:24px;height:24px}@media print{.theme-fab{display:none!important}}';
    document.head.appendChild(st);
    btn = document.createElement('button'); btn.type = 'button'; btn.className = 'theme-fab';
    btn.addEventListener('click', toggle);
    document.body.appendChild(btn); paint();
    if (window.matchMedia) { var mq = matchMedia('(prefers-color-scheme: dark)'), f = function () { if (!saved()) paint(); }; if (mq.addEventListener) mq.addEventListener('change', f); }
  }
  apply();                                                    // set the saved theme before the page paints
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
