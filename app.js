(() => {
  const D = window.MCH_DATA;
  const $ = (s) => document.querySelector(s);
  const main = $('#main');
  const U = (f) => D.base + f;                                  // file in the GitHub repo
  const VIEW = (f) => 'https://docs.google.com/viewer?url=' + encodeURIComponent(U(f)) + '&embedded=true';
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const base = (f) => f.split('/').pop();
  const MIME = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', mp4: 'video/mp4' };
  const mime = (f) => MIME[f.split('.').pop().toLowerCase()] || 'application/octet-stream';
  const fmt = (b) => b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';

  const DAY_SHORT = { day1_maternal: 'Maternal', day1_newborn: 'Newborn', day2_programs: 'Programs', day3_skills: 'Skills', video_gallery: 'Videos', other_trainings: 'Other', offline: 'Offline' };
  const DAY_ICON = { day1_maternal: '🤱', day1_newborn: '👶', day2_programs: '📋', day3_skills: '🩺', video_gallery: '🎬', other_trainings: '📚', offline: '📥' };
  const DAY_SUB = { day1_maternal: 'Day 1', day1_newborn: 'Day 1', day2_programs: 'Day 2', day3_skills: 'Day 3', video_gallery: 'Gallery', other_trainings: 'Trainings', offline: 'Saved' };
  const tabs = D.days.map((d) => ({ id: d.id, label: DAY_SHORT[d.id], full: d.label }));
  const navTabs = tabs.filter((t) => t.id !== 'other_trainings');                                   // the bottom-bar tabs (swipe order)
  tabs.push({ id: 'offline', label: 'Offline', full: 'Saved on this device' });   // opened from the top bar

  // ---- viewed topics (stored on this device only) ----
  const store = {
    get() { try { return new Set(JSON.parse(localStorage.getItem('mch-viewed') || '[]')); } catch { return new Set(); } },
    add(id) { try { const s = this.get(); s.add(id); localStorage.setItem('mch-viewed', JSON.stringify([...s])); } catch {} }
  };

  // ---- toast ----
  let toastT;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 3200); }

  // =====================================================================
  //  OFFLINE STORAGE  (Cache API; files are served back by sw.js)
  // =====================================================================
  const OFF = {
    name: 'mch-offline-v1',
    sizes: new Map(),                 // saved file -> bytes
    busy: new Map(),                  // unit -> percent while saving
    get ok() { return 'caches' in window && 'serviceWorker' in navigator && !!navigator.serviceWorker.controller; },
    key: (f) => new URL('offline-file/' + f, document.baseURI).href,
    has: (f) => OFF.sizes.has(f),
    async init() {
      if (!('caches' in window)) return;
      try {
        const c = await caches.open(this.name);
        for (const rq of await c.keys()) {
          const f = decodeURIComponent(rq.url.split('/offline-file/')[1] || '');
          const r = await c.match(rq);
          if (f && r) this.sizes.set(f, +r.headers.get('content-length') || 0);
        }
      } catch {}
    }
  };

  // unit = 's:<sectionId>' (all PPTX/PDF of a topic)  or  'v:<videoIndex>'
  function unitFiles(u) {
    if (u[0] === 'v') return [D.videos[+u.slice(2)].file];
    const s = D.sections.find((x) => x.id === u.slice(2));
    return s.items.flatMap((i) => [i.pptx, i.pdf, i.docx]).filter(Boolean);
  }
  function unitCovers(u) {
    if (u[0] === 'v') return [D.videos[+u.slice(2)].cover];
    return D.sections.find((x) => x.id === u.slice(2)).items.map((i) => i.image);
  }
  const unitState = (u) => {
    const f = unitFiles(u), n = f.filter(OFF.has).length;
    return n === 0 ? 'none' : n === f.length ? 'saved' : 'partial';
  };

  async function fetchBlob(f, onp) {
    let lastErr;
    for (const url of [U(f), (D.cdn || D.base) + f]) {              // GitHub raw first, jsDelivr as backup
      try {
        const r = await fetch(url);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const total = +r.headers.get('content-length') || 0;
        if (!r.body) return await r.blob();
        const rd = r.body.getReader(), parts = []; let got = 0;
        for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onp(got, total); }
        return new Blob(parts);
      } catch (e) { lastErr = e; }
    }
    throw lastErr;
  }

  function unitBtn(u, mini) {
    const st = unitState(u), busy = OFF.busy.get(u);
    let txt, cls = 'save' + (mini ? ' mini' : '');
    if (busy !== undefined) { txt = mini ? busy + '%' : `Saving… ${busy}%`; cls += ' busy'; }
    else if (st === 'saved') { txt = mini ? '✓' : '✓ Saved offline · tap to remove'; cls += ' done'; }
    else { txt = '⬇'; }
    return `<button class="${cls}" data-unit="${u}" aria-label="Save offline" title="Save for offline">${txt}</button>`;
  }
  const paint = (u) => document.querySelectorAll(`[data-unit="${u}"]`).forEach((el) => (el.outerHTML = unitBtn(u, el.classList.contains('mini'))));
  function afterChange() { const y = scrollY; route(); scrollTo(0, y); }

  async function saveUnit(u, quiet) {
    if (!OFF.ok) return toast('Offline saving is not ready yet — reload the app once and try again.');
    if (OFF.busy.has(u)) return;
    const files = unitFiles(u).filter((f) => !OFF.has(f));
    if (!files.length) return;
    if (!navigator.onLine) return toast('You are offline — connect to the internet to save this.');
    OFF.busy.set(u, 0); paint(u);
    try {
      navigator.storage?.persist?.();
      const c = await caches.open(OFF.name);
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const blob = await fetchBlob(f, (g, t) => { OFF.busy.set(u, Math.min(99, Math.round((i + (t ? g / t : .5)) / files.length * 100))); paint(u); });
        await c.put(OFF.key(f), new Response(blob, { headers: { 'Content-Type': mime(f), 'Content-Length': String(blob.size) } }));
        OFF.sizes.set(f, blob.size);
      }
      unitCovers(u).filter(Boolean).forEach((src) => { const im = new Image(); im.src = U(src); });   // warm the image cache
      if (!quiet) toast('Saved — available offline');
    } catch (e) {
      toast(e && e.name === 'QuotaExceededError' ? 'Not enough storage on this device.' : 'Could not save. Check your connection and try again.');
      throw e;
    } finally { OFF.busy.delete(u); paint(u); if (!quiet) afterChange(); }
  }

  async function removeUnit(u, quiet) {
    const c = await caches.open(OFF.name);
    for (const f of unitFiles(u)) { await c.delete(OFF.key(f)); OFF.sizes.delete(f); }
    if (!quiet) { toast('Removed from offline storage'); afterChange(); }
  }

  // Header ⬇ : save every topic and video in one go (opens the Offline view when all is already saved)
  let bulk = null;
  const allUnits = () => [...D.sections.filter((x) => x.day !== 'other_trainings').map((x) => 's:' + x.id), ...D.videos.map((_, i) => 'v:' + i)];   // "save everything" skips the big Other Trainings library (each topic can still be saved on its own)
  const offBtn = $('#offBtn');
  function paintBulk() {
    if (bulk) { offBtn.textContent = `${bulk.i}/${bulk.n}`; offBtn.classList.add('busy'); }
    else { offBtn.textContent = '⬇'; offBtn.classList.remove('busy'); }
  }
  async function saveEverything() {
    if (bulk) return;
    if (!OFF.ok) return toast('Offline saving is not ready yet — reload the app once and try again.');
    const todo = allUnits().filter((u) => unitState(u) !== 'saved');
    if (!todo.length) { $('#cover').hidden = true; goTab('offline'); return; }
    if (!navigator.onLine) return toast('You are offline — connect to the internet to save.');
    if (!confirm(`Save all ${todo.length} remaining item${todo.length > 1 ? 's' : ''} for offline use?\nThis includes videos, so it uses a lot of mobile data and phone storage. Use WiFi if you can.`)) return;
    bulk = { i: 0, n: todo.length }; paintBulk();
    try {
      for (const u of todo) { bulk.i++; paintBulk(); await saveUnit(u, true); }
      toast('Everything saved — available offline');
    } catch { /* toast already shown */ }
    bulk = null; paintBulk(); afterChange();
  }


  // =====================================================================
  //  NOTIFICATIONS  (files listed in notifications/index.json + files added on this device)
  // =====================================================================
  const svg = (p, s = 20) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const IC = {
    bell: svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>', 22),
    eye: svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    down: svg('<path d="M12 4v11"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/>'),
    up: svg('<path d="M12 20V9"/><path d="M7 13l5-5 5 5"/><path d="M5 4h14"/>'),
    trash: svg('<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>', 18)
  };
  const FILE_ICON = { pdf: '📄', pptx: '📑', ppt: '📑', xlsx: '📊', xls: '📊', csv: '📊', docx: '📝', doc: '📝', png: '🖼', jpg: '🖼', jpeg: '🖼' };
  const ext = (f) => (f.split('.').pop() || '').toLowerCase();
  const fmtDate = (d) => { try { return new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return d; } };

  const N = {
    SEEN: 'mch-notif-seen', MINE: 'mch-notif-mine', CACHE: 'mch-notif-uploads-v1',
    remote: [], known: null,
    get seen() { try { return new Set(JSON.parse(localStorage.getItem(this.SEEN) || '[]')); } catch { return new Set(); } },
    markSeen(ids) { try { const s = this.seen; ids.forEach((i) => s.add(i)); localStorage.setItem(this.SEEN, JSON.stringify([...s])); } catch {} },
    get mine() { try { return JSON.parse(localStorage.getItem(this.MINE) || '[]'); } catch { return []; } },
    setMine(l) { try { localStorage.setItem(this.MINE, JSON.stringify(l)); } catch {} },
    all() { return [...this.mine.map((m) => ({ ...m, mine: true })), ...this.remote].sort((x, y) => (y.date || '').localeCompare(x.date || '') || 0); },
    unseen() { const s = this.seen; return this.remote.filter((n) => !s.has(n.id)); },
    async load() {                                              // network first, so new uploads show up at once
      let listed = [];
      try {
        const r = await fetch('notifications/index.json?t=' + Date.now(), { cache: 'no-store' });
        if (!r.ok) throw 0;
        listed = (await r.json()).items || [];
      } catch {}
      let items = listed.map((n) => ({ ...n, url: 'notifications/' + encodeURIComponent(n.file) }));
      // Auto-discover: any file dropped into the notifications/ folder on GitHub is listed, no index.json edit needed
      try {
        const m = /githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\//.exec(D.base);
        if (m) {
          const api = `https://api.github.com/repos/${m[1]}/${m[2]}`;
          const r = await fetch(`${api}/contents/notifications?ref=${m[3]}&t=${Date.now()}`, { cache: 'no-store' });
          if (r.ok) {
            const files = (await r.json()).filter((f) => f.type === 'file' && /\.(pdf|docx?|xlsx?|csv|pptx?|png|jpe?g)$/i.test(f.name));
            const have = new Set(files.map((f) => f.name));
            items = items.filter((n) => have.has(n.file));       // deleted from GitHub -> removed from the app
            const dates = (() => { try { return JSON.parse(localStorage.getItem('mch-notif-dates') || '{}'); } catch { return {}; } })();
            for (const f of files) {
              const hit = items.find((n) => n.file === f.name);
              if (hit) { hit.size = hit.size || f.size; continue; }
              const base = f.name.replace(/\.[^.]+$/, '');
              let d = dates[f.sha];
              if (!d) {
                let x;
                if ((x = /(\d{2})[-_.](\d{2})[-_.](20\d{2})/.exec(base))) d = `${x[3]}-${x[2]}-${x[1]}`;
                else if ((x = /(20\d{2})[-_.](\d{2})[-_.](\d{2})/.exec(base))) d = `${x[1]}-${x[2]}-${x[3]}`;
                else {
                  try {                                          // upload date = date of the file's latest commit
                    const c = await (await fetch(`${api}/commits?path=notifications/${encodeURIComponent(f.name)}&per_page=1&sha=${m[3]}`)).json();
                    d = (c[0].commit.committer.date || '').slice(0, 10);
                  } catch { d = new Date().toISOString().slice(0, 10); }
                }
                dates[f.sha] = d;
              }
              items.push({ id: 'f-' + f.sha.slice(0, 10), title: base.replace(/[_]+/g, ' '), desc: '', cat: 'Notification', date: d, file: f.name, size: f.size, url: 'notifications/' + encodeURIComponent(f.name) });
            }
            try { localStorage.setItem('mch-notif-dates', JSON.stringify(dates)); } catch {}
          }
        }
      } catch {}
      this.remote = items;
      const ids = items.map((n) => n.id);
      const fresh = this.known ? items.filter((n) => !this.known.has(n.id) && !this.seen.has(n.id)) : [];
      this.known = new Set(ids);
      return fresh;
    },
    viewUrl(n) {
      const e = ext(n.file);
      if (e === 'pdf' || /^(png|jpe?g)$/.test(e)) return n.url;
      return 'https://docs.google.com/viewer?url=' + encodeURIComponent(new URL(n.url, document.baseURI).href) + '&embedded=true';
    }
  };

  function stripHtml() {
    const un = N.unseen(), all = N.all(), latest = all[0], n = un.length;
    const sub = !all.length ? 'No notifications yet' : n ? `${n} new · ${esc(un[0].title)}` : `${all.length} file${all.length === 1 ? '' : 's'} · all read`;
    return `<div id="nstrip" class="nstrip${n ? ' has-new' : ''}">
      <button class="nmain" data-na="open" aria-label="Open notifications">
        <span class="nbell">${IC.bell}${n ? `<b class="nbadge">${n}</b>` : ''}</span>
        <span class="ntxt"><strong>Notifications</strong><small>${sub}</small></span>
      </button>
      <div class="nicons">
        <button class="nic" data-na="open" aria-label="View all notifications" title="View">${IC.eye}</button>
        <button class="nic" data-na="latest" aria-label="Download latest notification" title="Download latest"${latest ? '' : ' disabled'}>${IC.down}</button>
      </div></div>`;
  }
  const paintStrip = () => { const el = $('#nstrip'); if (el) el.outerHTML = stripHtml(); };

  // "Other Trainings" entry bar, shown just below the Notifications bar on the home screens
  function otherStripHtml(active) {
    const n = D.sections.filter((x) => x.day === 'other_trainings').length;
    return `<button class="nstrip ostrip${active ? ' on' : ''}" data-gotab="other_trainings" aria-label="Open Other Trainings">
      <span class="nbell obook">${DAY_ICON.other_trainings}</span>
      <span class="ntxt"><strong>Other Trainings</strong><small>${n} topics · IMNCI, BLS, Dakshata, NVBDCP &amp; more</small></span>
      <span class="ochev" aria-hidden="true">›</span>
    </button>`;
  }

  function rowHtml(n, seen) {
    const isNew = !n.mine && !seen.has(n.id), e = ext(n.file);
    const meta = [n.mine ? 'Added by you' : n.cat, fmtDate(n.date), e.toUpperCase() + (n.size ? ' · ' + fmt(n.size) : '')].filter(Boolean).join(' · ');
    const btns = n.mine
      ? `<button class="nic sm" data-na="view" data-id="${esc(n.id)}" aria-label="View" title="View">${IC.eye}</button>
         <button class="nic sm" data-na="dl" data-id="${esc(n.id)}" aria-label="Download" title="Download">${IC.down}</button>
         <button class="nic sm del" data-na="del" data-id="${esc(n.id)}" aria-label="Remove" title="Remove">${IC.trash}</button>`
      : `<a class="nic sm" data-online data-seen="${esc(n.id)}" target="_blank" rel="noopener" href="${esc(N.viewUrl(n))}" aria-label="View" title="View">${IC.eye}</a>
         <a class="nic sm" data-online data-seen="${esc(n.id)}" href="${esc(n.url)}" download="${esc(n.file)}" aria-label="Download" title="Download">${IC.down}</a>`;
    return `<div class="nrow${isNew ? ' new' : ''}">
      <div class="nfi" aria-hidden="true">${FILE_ICON[e] || '📎'}</div>
      <div class="nbody"><div class="nttl">${esc(n.title)}${isNew ? '<span class="newchip">NEW</span>' : ''}</div>
        <div class="nmeta">${esc(meta)}</div>${n.desc ? `<div class="ndesc">${esc(n.desc)}</div>` : ''}</div>
      <div class="nbtns">${btns}</div></div>`;
  }

  function notifView() {
    setBar(true, 'Notifications', 'Letters, guidelines & training files');
    const nav = $('#bnav'); nav.hidden = false;
    nav.innerHTML = navTabs.map((t) => `<button role="tab" aria-selected="false" data-tab="${t.id}"><span class="ni">${DAY_ICON[t.id]}</span><span class="nt">${esc(DAY_SHORT[t.id])}</span><span class="ns">${DAY_SUB[t.id]}</span></button>`).join('');
    $('#offBtn').classList.remove('active');
    const seen = N.seen, all = N.all(), n = N.unseen().length;
    main.innerHTML = `<div class="nhead"><div><b>${all.length} file${all.length === 1 ? '' : 's'}</b><small>${n ? n + ' new' : 'All caught up'}</small></div>
        <div class="nhbtns">${n ? '<button class="rm wide" data-na="readall">Mark all read</button>' : ''}</div></div>
      ${all.length ? `<div class="nlist">${all.map((x) => rowHtml(x, seen)).join('')}</div>` : '<div class="empty">No notifications yet.</div>'}`;
    scrollTo(0, 0);
  }

  // ---- files added on this device ----
  async function addLocal(files) {
    if (!('caches' in window)) return toast('This browser cannot store uploaded files.');
    const c = await caches.open(N.CACHE), mine = N.mine; let ok = 0;
    for (const f of files) {
      if (f.size > 50e6) { toast(f.name + ' is larger than 50 MB.'); continue; }
      const id = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      try {
        await c.put('/notif-up/' + id, new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream' } }));
        mine.unshift({ id, title: f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' '), file: f.name, cat: 'Uploaded', date: new Date().toISOString().slice(0, 10), size: f.size, type: f.type });
        ok++;
      } catch (e) { toast(e && e.name === 'QuotaExceededError' ? 'Not enough storage on this device.' : 'Could not save ' + f.name); }
    }
    N.setMine(mine);
    if (ok) { toast(ok + ' file' + (ok > 1 ? 's' : '') + ' added to Notifications'); if (location.hash === '#/n/all') notifView(); else location.hash = '#/n/all'; }
  }
  async function localBlobUrl(id) {
    const c = await caches.open(N.CACHE), r = await c.match('/notif-up/' + id);
    return r ? URL.createObjectURL(await r.blob()) : null;
  }
  async function localAct(act, id) {
    const m = N.mine.find((x) => x.id === id); if (!m) return;
    if (act === 'del') {
      if (!confirm('Remove this file from Notifications?')) return;
      (await caches.open(N.CACHE)).delete('/notif-up/' + id); N.setMine(N.mine.filter((x) => x.id !== id)); return notifView();
    }
    const u = await localBlobUrl(id); if (!u) return toast('File not found on this device.');
    const a = document.createElement('a'); a.href = u;
    if (act === 'dl') a.download = m.file; else a.target = '_blank';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  }
  function downloadLatest() {
    const n = N.all()[0]; if (!n) return;
    if (n.mine) return localAct('dl', n.id);
    if (!navigator.onLine) return toast('You are offline. Connect to the internet to download.');
    const a = document.createElement('a'); a.href = n.url; a.download = n.file; document.body.appendChild(a); a.click(); a.remove();
    N.markSeen([n.id]); paintStrip(); toast('Downloading: ' + n.title);
  }

  // ---- background refresh: picks up new uploads while the app is open ----
  async function refreshNotifs() {
    discoverVideos();
    const fresh = await N.load();
    if (!$('#app').hidden) { if (location.hash === '#/n/all') notifView(); else paintStrip(); }
    if (fresh.length) toast(fresh.length === 1 ? 'New notification: ' + fresh[0].title : fresh.length + ' new notifications');
  }

  // neat tile shown if a cover picture is missing or fails to load (instead of a blank space)
  const phSvg = (n) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#46553a"/><circle cx="270" cy="30" r="38" fill="none" stroke="#c98a2b" stroke-width="4"/><text x="24" y="92" font-family="sans-serif" font-size="22" font-weight="700" fill="#c98a2b">TOPIC</text><text x="24" y="150" font-family="sans-serif" font-size="58" font-weight="800" fill="#fff">${n}</text></svg>`);
  // n = topic number; later = true for the 2nd+ item inside a topic page, which just hides a missing cover so the TOPIC tile shows only once
  window.__ph = (img, n, later) => { img.onerror = null; if (later) { img.style.display = 'none'; return; } img.src = phSvg(n); img.style.visibility = 'visible'; };

  // ---------- Views ----------
  let query = '';


  // ---------- Videos by topic ----------
  let vFilter = null;                                              // section id when the gallery is filtered to one topic
  const vidsOf = (sid) => D.videos.map((v, i) => ({ v, i })).filter((x) => (x.v.sections || []).includes(String(sid)));
  const secById = (id) => D.sections.find((s) => String(s.id) === String(id));
  function vcardHtml(v, i) {
    return `<div class="vcard">
          <button class="poster" data-video="${i}" aria-label="Play ${esc(v.title)}">${v.cover ? `<img loading="lazy" src="${esc(U(v.cover))}" alt="" onerror="this.style.display='none'">` : ''}<span class="play"></span></button>
          <div class="vfoot"><span class="vt">${esc(v.title)}</span>${OFF.ok ? unitBtn('v:' + i, true) : ''}</div>
        </div>`;
  }
  function galleryHtml() {
    const withV = D.sections.map((s) => ({ s, vs: vidsOf(s.id) })).filter((x) => x.vs.length);
    const other = D.videos.map((v, i) => ({ v, i })).filter((x) => !(x.v.sections || []).some(secById));
    if (vFilter) {
      const s = secById(vFilter), vs = s ? vidsOf(s.id) : [];
      return `<div class="vhead"><div><b>🎬 ${esc(s ? s.title : 'Videos')}</b><small>${s ? 'Topic ' + s.num + ' · ' : ''}${vs.length} video${vs.length === 1 ? '' : 's'}</small></div>
          <div class="vhbtns">${s ? `<button class="rm wide" data-sec="${s.id}">Open topic</button>` : ''}<button class="rm wide" data-vall>All videos</button></div></div>` +
        (vs.length ? `<div class="vgrid">${vs.map((x) => vcardHtml(x.v, x.i)).join('')}</div>` : '<div class="empty">No videos for this topic yet.</div>');
    }
    const chips = withV.length ? `<div class="vchips" role="navigation" aria-label="Videos by topic">${withV.map((x) => `<button class="vchip" data-vtopic="${x.s.id}">${esc(x.s.title.replace(/\s*\(.*?\)\s*/g, ' ').trim().slice(0, 26))} <b>${x.vs.length}</b></button>`).join('')}</div>` : '';
    const dayName = (id) => (tabs.find((t) => t.id === id) || {}).full || '';
    return chips + withV.map((x) => `<h3 class="sub vsub"><button data-vtopic="${x.s.id}">Topic ${x.s.num} · ${esc(x.s.title)}</button><small>${esc(dayName(x.s.day))}</small></h3><div class="vgrid">${x.vs.map((y) => vcardHtml(y.v, y.i)).join('')}</div>`).join('') +
      (other.length ? `<h3 class="sub vsub"><span>Other videos</span></h3><div class="vgrid">${other.map((y) => vcardHtml(y.v, y.i)).join('')}</div>` : '');
  }

  function homeView(dayId) {
    const tab = tabs.find((t) => t.id === dayId) || tabs[0];
    setBar(false, 'MCH Training Hub', tab.full);
    const nav = $('#bnav'); nav.hidden = false;
    nav.innerHTML = navTabs.map((t) =>
      `<button role="tab" aria-selected="${t.id === tab.id && !query}" data-tab="${t.id}"><span class="ni">${DAY_ICON[t.id]}</span><span class="nt">${esc(DAY_SHORT[t.id])}</span><span class="ns">${DAY_SUB[t.id]}</span></button>`).join('');

    $('#offBtn').classList.toggle('active', tab.id === 'offline');
    if (tab.id === 'offline') return offlineView();

    if (tab.id === 'video_gallery' && !query) { main.innerHTML = stripHtml() + otherStripHtml(false) + galleryHtml(); return; }

    const viewed = store.get();
    const q = query.trim().toLowerCase();
    const list = D.sections.filter((s) => q ? s.title.toLowerCase().includes(q) || String(s.num) === q : s.day === tab.id);
    const mine = D.sections.filter((s) => s.day === tab.id);
    const done = mine.filter((s) => viewed.has(s.id)).length;

    main.innerHTML = stripHtml() + otherStripHtml(tab.id === 'other_trainings') +
      `<input id="q" class="search" type="search" placeholder="Search all topics…" value="${esc(query)}" autocomplete="off">` +
      (q ? '' : `<div class="offhint"><span aria-hidden="true">📶</span> Tap “↓” once to save everything for use without internet. / ଇଣ୍ଟରନେଟ୍ ବିନା ବ୍ୟବହାର ପାଇଁ ଥରେ “↓” ଦବାନ୍ତୁ।</div>`) +
      (q ? `<div class="progress">${list.length} result${list.length === 1 ? '' : 's'}</div>` :
        `<div class="progress">${done} of ${mine.length} topics viewed<div class="bar"><i style="width:${mine.length ? done / mine.length * 100 : 0}%"></i></div></div>`) +
      (list.length ? groupedList(list, viewed, !q) : `<div class="empty">No topics match “${esc(query)}”.</div>`);

    const q$ = $('#q');
    if (q$) q$.addEventListener('input', (e) => {
      query = e.target.value; const pos = e.target.selectionStart; homeView(dayId);
      const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos);
    });
  }

  // topics may carry a `group` (e.g. Day 3: IEC Job Aids first, then Evaluation Forms) -> shown under headings
  function groupedList(list, viewed, headings) {
    if (!headings || !list.some((s) => s.group)) return `<div class="grid">${list.map((s) => cardHtml(s, viewed)).join('')}</div>`;
    let out = '', cur = null, buf = [];
    const flush = () => { if (buf.length) out += (cur ? `<h3 class="sub">${esc(cur)}</h3>` : '') + `<div class="grid">${buf.map((s) => cardHtml(s, viewed)).join('')}</div>`; buf = []; };
    for (const s of list) { if ((s.group || '') !== cur) { flush(); cur = s.group || ''; } buf.push(s); }
    flush(); return out;
  }

  function cardHtml(s, viewed) {
    const saved = unitState('s:' + s.id) === 'saved', nv = vidsOf(s.id).length;
    return `<button class="card" data-sec="${s.id}">
      <img class="thumb" loading="lazy" src="${esc(s.cover || U(s.items[0].image))}" alt="" onerror="__ph(this,'${s.num}')">
      <div class="meta"><div class="num">${esc('TOPIC ' + s.num + (s.label ? ' · ' + s.label : ''))}${s.items.some((x) => x.tag === 'new') ? ' <span class="vtag new">NEW</span>' : ''}${saved ? ' <span class="chip" title="Saved offline" aria-label="Saved offline">⬇</span>' : ''}</div><div class="ttl">${esc(s.title)}</div>${nv ? `<span class="vbadge" role="link" data-vtopic="${s.id}" aria-label="Watch ${nv} video${nv === 1 ? '' : 's'} for this topic">🎬 ${nv} video${nv === 1 ? '' : 's'}</span>` : ''}</div>
      <span class="tick ${viewed.has(s.id) ? 'on' : ''}">✓</span>
    </button>`;
  }

  function offlineView() {
    const viewed = store.get();
    const secs = D.sections.filter((s) => unitFiles('s:' + s.id).some(OFF.has));
    const vids = D.videos.map((v, i) => ({ v, i })).filter((x) => OFF.has(x.v.file));
    const total = [...OFF.sizes.values()].reduce((a, b) => a + b, 0);
    const empty = !secs.length && !vids.length;
    main.innerHTML =
      `<div class="offsum"><div><b>${empty ? 'Nothing saved yet' : fmt(total) + ' saved on this device'}</b>
         <small>${OFF.sizes.size} file${OFF.sizes.size === 1 ? '' : 's'} · <span id="quota"></span></small></div>
         ${empty ? '' : '<button class="rm wide" data-clearall="1">Remove all</button>'}</div>` +
      (OFF.ok ? '' : `<div class="note">Offline saving becomes available after the app has loaded once with internet. Reload the app to enable it.</div>`) +
      (empty ? `<div class="empty">Open any topic or video and tap <b>⬇</b>,<br>or tap <b>⬇</b> in the top bar to save everything.<br>Saved items open without internet.</div>` : '') +
      (secs.length ? `<h3 class="sub">Topics</h3><div class="grid">${secs.map((s) => `
        <div class="row">${cardHtml(s, viewed)}<button class="rm" data-remove="s:${s.id}" aria-label="Remove">🗑</button></div>`).join('')}</div>` : '') +
      (vids.length ? `<h3 class="sub">Videos</h3><div class="vgrid">${vids.map(({ v, i }) => `
        <div class="vcard">
          <button class="poster" data-video="${i}" aria-label="Play ${esc(v.title)}">${v.cover ? `<img loading="lazy" src="${esc(U(v.cover))}" alt="" onerror="this.style.display='none'">` : ''}<span class="play"></span></button>
          <div class="vfoot"><span class="vt">${esc(v.title)}<small> · ${fmt(OFF.sizes.get(v.file) || 0)}</small></span><button class="rm" data-remove="v:${i}" aria-label="Remove">🗑</button></div>
        </div>`).join('')}</div>` : '');
    navigator.storage?.estimate?.().then((e) => { const q = $('#quota'); if (q && e.quota) q.textContent = `${fmt(e.usage)} of ${fmt(e.quota)} storage used`; });
  }

  function detailView(id) {
    const i = D.sections.findIndex((s) => s.id === id);
    const s = D.sections[i];
    if (!s) return (location.hash = '#/');
    $('#bnav').hidden = true;
    store.add(s.id);
    setBar(true, `Topic ${s.num}`, (s.label ? s.label + ' · ' : '') + (tabs.find((t) => t.id === s.day)?.full || ''));
    const prev = D.sections[i - 1], next = D.sections[i + 1];
    const file = (f, label, view) => {
      const saved = OFF.has(f), local = 'offline-file/' + f;
      if (saved) return `<div class="label">${label} · ⬇</div>
        <a class="act fill" target="_blank" rel="noopener" href="${esc(local)}">📂 Open</a>
        <a class="act" href="${esc(local)}" download="${esc(base(f))}" aria-label="Download" title="Download">📥</a>`;
      return `<div class="label">${label}</div>
        <a class="act fill" data-online target="_blank" rel="noopener" href="${esc(VIEW(f))}">👁 View</a>
        <a class="act" data-online target="_blank" rel="noopener" href="${esc(U(f))}" download aria-label="Download" title="Download">📥</a>`;
    };
    const art = (it, ix) => `
      <article class="doc${it.tag === 'old' ? ' isold' : ''}">
        <img class="hero" src="${esc(U(it.image))}" alt="" onerror="__ph(this,'${s.num}',${ix > 0})">
        <div class="body">
          <h2>${esc(s.items.length > 1 ? it.title : s.title)}${it.tag ? `<span class="vtag ${it.tag}">${it.tag === 'new' ? 'NEW' : 'OLD'}</span>` : ''}</h2>
          ${it.note ? `<p>${esc(it.note)}</p>` : ''}
          <div class="actions">
            ${it.pptx ? file(it.pptx, '📑 PRESENTATION (PPTX)') : ''}
            ${it.pdf ? file(it.pdf, '📄 DOCUMENT (PDF)') : ''}
            ${it.docx ? file(it.docx, '📝 EDITABLE COPY (WORD)') : ''}
          </div>
        </div>
      </article>`;
    // Items with a "group" (e.g. Dakshata Day 1 / 2 / 3) become collapsible sub-topics
    let bodyHtml;
    if (s.items.some((i) => i.group)) {
      const groups = [];
      s.items.forEach((it, ix) => { let g = groups.find((x) => x.name === it.group); if (!g) groups.push((g = { name: it.group, list: [] })); g.list.push([it, ix]); });
      bodyHtml = groups.map((g) => `<details class="subtopic"><summary><span class="stxt"><h3 class="sn">${esc(g.name)}</h3><span class="sc">${g.list.length} item${g.list.length === 1 ? '' : 's'}</span></span><span class="sch" aria-hidden="true">›</span></summary><div class="subbody">${g.list.map(([it, ix]) => art(it, ix)).join('')}</div></details>`).join('');
    } else bodyHtml = s.items.map(art).join('');
    main.innerHTML = `<div class="detail">
      ${OFF.ok ? unitBtn('s:' + s.id) : ''}
      ${bodyHtml}
      <div class="pager">
        <button ${prev ? `data-sec="${prev.id}"` : 'disabled'}>← Previous</button>
        <button ${next ? `data-sec="${next.id}"` : 'disabled'}>Next →</button>
      </div></div>`;
    scrollTo(0, 0);
  }

  function setBar(back, title, sub) {
    $('#back').hidden = !back;
    $('#title').textContent = title;
    $('#subtitle').textContent = sub;
  }

  // ---------- Routing ----------
  function route() {
    const h = location.hash.replace(/^#\/?/, '');
    const [kind, arg] = h.split('/');
    vFilter = kind === 'v' ? arg : null;
    if (kind === 's') detailView(arg); else if (kind === 'n') notifView(); else if (kind === 'v') homeView('video_gallery'); else homeView(kind === 't' ? arg : tabs[0].id);
  }
  addEventListener('hashchange', () => { if (!$('#app').hidden) route(); });
  const goTab = (id) => { query = ''; const h = '#/t/' + id; if (location.hash === h) route(); else location.hash = h; scrollTo(0, 0); };

  main.addEventListener('click', (e) => {
    const t = e.target.closest('[data-vtopic],[data-vall],[data-sec],[data-video],[data-unit],[data-remove],[data-clearall]');
    if (!t) return;
    const d = t.dataset;
    if (d.vtopic) { e.stopPropagation(); location.hash = '#/v/' + d.vtopic; scrollTo(0, 0); }
    else if (d.vall !== undefined) location.hash = '#/t/video_gallery';
    else if (d.sec) location.hash = '#/s/' + d.sec;
    else if (d.video) openVideo(D.videos[+d.video], +d.video);
    else if (d.unit) {
      if (OFF.busy.has(d.unit)) return;
      if (unitState(d.unit) === 'saved') { if (confirm('Remove this from offline storage?')) removeUnit(d.unit); }
      else saveUnit(d.unit).catch(() => {});
    }
    else if (d.remove) { if (confirm('Remove this from offline storage?')) removeUnit(d.remove); }
    else if (d.clearall) { if (confirm('Remove everything saved for offline use?')) caches.delete(OFF.name).then(() => { OFF.sizes.clear(); toast('Offline storage cleared'); afterChange(); }); }
  });

  // Notification strip / list actions
  main.addEventListener('click', (e) => {
    const t = e.target.closest('[data-na]');
    if (t) {
      const act = t.dataset.na;
      if (act === 'open') location.hash = '#/n/all';
      else if (act === 'latest') downloadLatest();
      else if (act === 'readall') { N.markSeen(N.remote.map((x) => x.id)); notifView(); }
      else localAct(act, t.dataset.id);
      return;
    }
    const a = e.target.closest('a[data-seen]');                       // opening or downloading a file marks it as read
    if (a && navigator.onLine) { N.markSeen([a.dataset.seen]); setTimeout(() => { const y = scrollY; notifView(); scrollTo(0, y); }, 400); }
  });
  $('#bnav').addEventListener('click', (e) => { const t = e.target.closest('[data-tab]'); if (t) goTab(t.dataset.tab); });
  main.addEventListener('click', (e) => { const t = e.target.closest('[data-gotab]'); if (t) goTab(t.dataset.gotab); });
  offBtn.addEventListener('click', saveEverything);
  $('#back').addEventListener('click', () => (history.length > 1 ? history.back() : (location.hash = '#/')));

  // Online-only links (Google viewer / GitHub) while offline
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-online]');
    if (a && !navigator.onLine) { e.preventDefault(); toast('You are offline. Save this topic first to open it without internet.'); }
  });

  // ---------- Cover / enter ----------
  function enter() {
    $('#cover').hidden = true; $('#app').hidden = false;
    document.querySelector('meta[name=theme-color]').content = '#33402a';
    route();
  }
  function showCover() {
    $('#app').hidden = true; $('#cover').hidden = false; $('#bnav').hidden = true;
    document.querySelector('meta[name=theme-color]').content = '#2a2418';
  }
  $('#enter').addEventListener('click', enter);
  $('#logoBtn').addEventListener('click', showCover);            // header logo -> cover image page
  // While the cover page is showing, a class on <body> moves the floating buttons to its top corners (see styles.css)
  const syncCover = () => document.body.classList.toggle('on-cover', !$('#cover').hidden);
  new MutationObserver(syncCover).observe($('#cover'), { attributes: true, attributeFilter: ['hidden'] });
  syncCover();
  $('#home').addEventListener('click', () => {                   // header home -> menu list page
    query = '';
    if (location.hash === '#/' || location.hash === '') route(); else location.hash = '#/';
    scrollTo(0, 0);
  });

  // ---------- Video player ----------
  const player = $('#player'), video = $('#video'), perr = $('#playerErr');
  function openVideo(v, idx) {
    $('#playerTitle').textContent = v.title;
    perr.hidden = true;
    const direct = U(v.file), local = 'offline-file/' + v.file;
    perr.querySelector('a').href = direct;
    if (v.cover) video.poster = U(v.cover); else video.removeAttribute('poster');
    const srcs = (OFF.has(v.file) ? [local] : []).concat([direct, (D.cdn || D.base) + v.file]);
    video.innerHTML = srcs.map((s) => `<source src="${esc(s)}" type="video/mp4">`).join('');
    video.querySelectorAll('source').forEach((s) => s.addEventListener('error', () => { if (!s.nextElementSibling) perr.hidden = false; }));
    video.load();
    player.hidden = false; video.play().catch(() => {});
  }
  function closeVideo() { video.pause(); video.innerHTML = ''; video.removeAttribute('src'); video.load(); player.hidden = true; }
  $('#playerClose').addEventListener('click', closeVideo);
  player.addEventListener('click', (e) => { if (e.target === player) closeVideo(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !player.hidden) closeVideo(); });

  // ---------- Swipe between sections ----------
  let sx = 0, sy = 0, st = 0, tracking = false;
  document.addEventListener('touchstart', (e) => {
    tracking = !$('#app').hidden && player.hidden && !/^#\/(s|n)\//.test(location.hash) && e.touches.length === 1 && !(e.target.closest && e.target.closest('input,video'));
    if (tracking) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now(); }
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!tracking) return; tracking = false;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6 || Date.now() - st > 700) return;
    const cur = location.hash.startsWith('#/t/') ? location.hash.slice(4) : tabs[0].id;
    const k = navTabs.findIndex((t) => t.id === cur);
    if (k < 0) return;
    const i = k + (dx < 0 ? 1 : -1);
    if (i >= 0 && i < navTabs.length) goTab(navTabs[i].id);
  }, { passive: true });

  // ---------- Install ----------
  let deferred;
  const isApp = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const installHelp = () => toast(/iphone|ipad|ipod/i.test(navigator.userAgent) ? 'To install: tap Share, then Add to Home Screen.' : 'To install: open the browser menu (⋮) and tap Install app or Add to Home screen.');
  $('#install').hidden = isApp();   // cover button shows right away, unless already installed
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; $('#install').hidden = isApp(); $('#hInstall').hidden = isApp(); });
  $('#install').addEventListener('click', async () => { if (!deferred) return installHelp(); deferred.prompt(); await deferred.userChoice; deferred = null; });
  addEventListener('appinstalled', () => { $('#install').hidden = true; $('#hInstall').hidden = true; });
  const iosInstallable = /iphone|ipad|ipod/i.test(navigator.userAgent) && !navigator.standalone;
  if (iosInstallable) { $('#iosHint').hidden = false; $('#hInstall').hidden = false; }
  // header 📲: same as the cover's Install button; on iPhone it shows how to add to Home Screen
  $('#hInstall').addEventListener('click', async () => {
    if (deferred) { deferred.prompt(); await deferred.userChoice; deferred = null; }
    else installHelp();
  });

  // ---------- Offline badge ----------
  const net = () => { const on = navigator.onLine, el = $('#net'); el.classList.toggle('off', !on); el.lastElementChild.textContent = on ? 'Online' : 'Offline'; };
  addEventListener('online', net); addEventListener('offline', net); net();

  // ---------- Service worker, update notice, offline index ----------
  OFF.init().then(() => { if (!$('#app').hidden) afterChange(); });

  // First install: offline saving becomes ready once the service worker takes control.
  if ('serviceWorker' in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController && !$('#app').hidden) afterChange();
    });
  }


  // Notifications: load the list, then re-check when the app is reopened, comes back online, and every 5 minutes
  N.load().then(() => { if (!$('#app').hidden) { if (location.hash === '#/n/all') notifView(); else paintStrip(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshNotifs(); });
  addEventListener('online', refreshNotifs);
  setInterval(() => { if (!document.hidden) refreshNotifs(); }, 5 * 60 * 1000);


  // Videos: any .mp4/.webm dropped into the videos/ folder on GitHub is added to the gallery automatically.
  // A picture with the same name (e.g. My_Video.mp4 + My_Video.png/.jpg) is used as its cover.
  const VKEY = 'mch-vid-found', vBase = D.videos.length;
  const vNames = new Set(D.videos.map((v) => base(v.file)));
  function addFoundVideos(list) {
    let n = 0;
    for (const v of list) if (!vNames.has(base(v.file))) { vNames.add(base(v.file)); D.videos.push(v); n++; }
    return n;
  }
  try { addFoundVideos(JSON.parse(localStorage.getItem(VKEY) || '[]')); } catch {}      // last known list (works offline)
  function relinkVideos() {                                           // match T<number>_ videos to topics (also topics made from presentations/)
    for (const v of D.videos) if (v.nums && v.nums.length) v.sections = v.nums.map((n) => (D.sections.find((s) => s.num === n) || {}).id).filter(Boolean).map(String);
  }
  async function discoverVideos() {
    const m = /githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\//.exec(D.base);
    if (!m) return;
    try {
      const r = await fetch(`https://api.github.com/repos/${m[1]}/${m[2]}/contents/videos?ref=${m[3]}&t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) return;
      const files = (await r.json()).filter((f) => f.type === 'file');
      const covers = new Map(files.filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name)).map((f) => [f.name.replace(/\.[^.]+$/, '').toLowerCase(), 'videos/' + f.name]));
      const found = files.filter((f) => /\.(mp4|webm)$/i.test(f.name)).map((f) => {
        const b = f.name.replace(/\.[^.]+$/, '');
        const pre = /^T(\d+(?:-\d+)*)_/i.exec(b);                       // T7_Name.mp4 or T7-13_Name.mp4 -> shown under topic(s) 7 (and 13)
        const secs = pre ? pre[1].split('-').map((n) => (D.sections.find((s) => String(s.num) === n) || {}).id).filter(Boolean).map(String) : [];
        return { title: (pre ? b.slice(pre[0].length) : b).replace(/_+/g, ' '), cover: covers.get(b.toLowerCase()) || '', file: 'videos/' + f.name, sections: secs, nums: pre ? pre[1].split('-').map(Number) : [] };
      });
      try { localStorage.setItem(VKEY, JSON.stringify(found)); } catch {}
      const added = addFoundVideos(found);
      relinkVideos();
      if (added && !$('#app').hidden && !/^#\/(s|n)\//.test(location.hash) && document.activeElement?.id !== 'q') afterChange();
    } catch {}
  }
  discoverVideos();

  // Documents: any .pptx/.pdf/.docx dropped into the presentations/ folder on GitHub is added under its topic automatically.
  // Name it T17_My_Title.pptx (Topic 17) or T7-13_My_Title.pptx (Topics 7 and 13). A .pdf/.docx/.jpg/.png with the SAME name joins the same card.
  const DKEY = 'mch-doc-found';
  const GROUPS = { M: 'day1_maternal', N: 'day1_newborn', P: 'day2_programs', S: 'day3_skills', O: 'other_trainings' };   // optional letter after the number
  function applyFoundDocs(list) {
    D.sections = D.sections.filter((s) => !s.foundTopic);                         // drop topics created from the folder last time
    D.sections.forEach((s) => { s.items = s.items.filter((i) => !i.found); });
    for (const d of list) {
      const nums = d.nums || (d.sections || []).map((id) => (D.sections.find((x) => String(x.id) === id) || {}).num).filter(Boolean);
      for (const n of nums) {
        let s = D.sections.find((x) => x.num === n);
        const it = { title: d.title, image: d.cover || (s && s.items[0] && s.items[0].image) || '', pptx: d.pptx, pdf: d.pdf, docx: d.docx, found: true };
        if (!s) {                                                                     // number not used yet -> brand-new topic
          s = { id: 'n' + n, num: n, day: GROUPS[d.group] || 'other_trainings', title: d.title, items: [], foundTopic: true, cover: d.cover ? U(d.cover) : '' };
          D.sections.push(s);
        }
        s.items.push(it);
      }
    }
    D.sections.sort((x, y) => x.num - y.num);
    if (typeof relinkVideos === 'function') relinkVideos();
  }
  try { applyFoundDocs(JSON.parse(localStorage.getItem(DKEY) || '[]')); } catch {}       // last known list (works offline)
  if (/^#\/(s|t|n|v)\//.test(location.hash)) enter();          // deep link skips the cover (after cached topics are rebuilt)
  async function discoverDocs() {
    const m = /githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\//.exec(D.base);
    if (!m) return;
    try {
      const r = await fetch(`https://api.github.com/repos/${m[1]}/${m[2]}/contents/presentations?ref=${m[3]}&t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok && r.status !== 404) return;
      const files = r.ok ? (await r.json()).filter((f) => f.type === 'file') : [];
      const groups = new Map();
      for (const f of files) {
        const ext = (f.name.split('.').pop() || '').toLowerCase(), b = f.name.replace(/\.[^.]+$/, '');
        const g = groups.get(b.toLowerCase()) || { b };
        const p = 'presentations/' + f.name;
        if (/^pptx?$/.test(ext)) g.pptx = p; else if (ext === 'pdf') g.pdf = p; else if (/^docx?$/.test(ext)) g.docx = p; else if (/^(png|jpe?g|webp)$/.test(ext)) g.cover = p;
        groups.set(b.toLowerCase(), g);
      }
      const found = [];
      for (const g of groups.values()) {
        if (!(g.pptx || g.pdf || g.docx)) continue;
        const pre = /^T(\d+(?:-\d+)*)([MNPSO])?_/i.exec(g.b);                         // no T-prefix -> ignored
        if (!pre) continue;
        const nums = pre[1].split('-').map(Number).filter((n) => n > 0);
        if (nums.length) found.push({ title: g.b.slice(pre[0].length).replace(/_+/g, ' '), cover: g.cover || '', pptx: g.pptx, pdf: g.pdf, docx: g.docx, nums, group: (pre[2] || 'O').toUpperCase() });
      }
      const before = localStorage.getItem(DKEY) || '[]', after = JSON.stringify(found);
      try { localStorage.setItem(DKEY, after); } catch {}
      applyFoundDocs(found);
      if (before !== after && !$('#app').hidden && !/^#\/n\//.test(location.hash) && document.activeElement?.id !== 'q') afterChange();
    } catch {}
  }
  discoverDocs();

  // Updates (ring -> Update/Later -> installing -> "Updated") are started from index.html via update-kit.js
})();
