// ShotNotes session viewer: the flow of screens, and a player that plays them like a video.
(async () => {
// Infinite-canvas camera: Ctrl+wheel or pinch zooms around the cursor, wheel or dragging the background pans.
// Only the camera moves (one transform on the inner layer); cards keep their places.
function zoomify(view, inner, st, onMove) {
  st.s ??= 1; st.x ??= 0; st.y ??= 0; const goal = { ...st }; let raf = 0;
  const apply = () => { inner.style.transform = `translate(${st.x}px,${st.y}px) scale(${st.s})`; onMove?.(st); };
  const ease = () => { raf = 0; let done = true;
    for (const k of ['s', 'x', 'y']) { const d = goal[k] - st[k]; if (Math.abs(d) > (k === 's' ? 1e-4 : .3)) { st[k] += d * .25; done = false; } else st[k] = goal[k]; }
    apply(); if (!done) raf = requestAnimationFrame(ease); };
  const go = () => { if (!raf) raf = requestAnimationFrame(ease); };
  const zoomAt = (f, cx, cy) => { const s = Math.min(4, Math.max(.2, goal.s * f)), r = s / goal.s; goal.x = cx - (cx - goal.x) * r; goal.y = cy - (cy - goal.y) * r; goal.s = s; go(); };
  view.addEventListener('wheel', e => { const l = !e.ctrlKey && e.target.closest?.('.acts,.ftl'); if (l && l.scrollHeight > l.clientHeight + 1) return; e.preventDefault(); const r = view.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * .0025), e.clientX - r.left, e.clientY - r.top);
    else { goal.x -= e.shiftKey ? e.deltaY : e.deltaX; goal.y -= e.shiftKey ? 0 : e.deltaY; go(); } }, { passive: false });
  let drag = null;
  view.addEventListener('pointerdown', e => { if (e.button || e.target.closest('button,a,li,input,img,.card,.fcard,.zbar')) return; drag = { x: e.clientX, y: e.clientY, gx: goal.x, gy: goal.y }; view.setPointerCapture(e.pointerId); view.style.cursor = 'grabbing'; });
  view.addEventListener('pointermove', e => { if (!drag) return; goal.x = drag.gx + e.clientX - drag.x; goal.y = drag.gy + e.clientY - drag.y; st.x = goal.x; st.y = goal.y; apply(); });
  view.addEventListener('pointerup', () => { drag = null; view.style.cursor = ''; });
  const bar = document.createElement('div'); bar.className = 'zbar';
  const b = (t, tip, f) => { const x = document.createElement('button'); x.textContent = t; x.title = tip; x.onclick = f; bar.append(x); };
  const mid = () => { const r = view.getBoundingClientRect(); return [r.width / 2, r.height / 2]; };
  b('−', 'Zoom out (Ctrl + wheel)', () => zoomAt(1 / 1.3, ...mid())); b('+', 'Zoom in (Ctrl + wheel)', () => zoomAt(1.3, ...mid()));
  b('⤢', 'Fit everything', () => { const r = view.getBoundingClientRect(), w = inner.scrollWidth, h = inner.scrollHeight, s = Math.min(1.5, Math.max(.2, Math.min(r.width / w, r.height / h) * .95)); goal.s = s; goal.x = (r.width - w * s) / 2; goal.y = Math.max(0, (r.height - h * s) / 2); go(); });
  apply(); return bar;
}
const $ = i => document.getElementById(i);
// ---- load ----
let D = window.MARKCAST, BASE = '', FILES = null;
// Inside the extension's editor: the session comes from the editor page.
if (!D && location.hash === '#embed') { const m = await new Promise(ok => addEventListener('message', e => { if (e.source === parent && e.data?.markcast) ok(e.data); })); D = m.doc; FILES = m.files; window.__range = m.range || null; }
if (!D) {
  const [rawSrc, hq] = location.hash.slice(1).split('&h='), src = decodeURIComponent(rawSrc); window.__expect = hq || null;
  if (!/^https:\/\//.test(src)) { document.body.innerHTML = '<div id="msg">Open this page from a ShotNotes share link.</div>'; return; }
  BASE = src.replace(/\/?$/, '/');
  // Shared sessions are deleted 24 hours after upload: a missing session.json almost always means the link expired.
  const EXPIRED = '<div id="msg"><b>This link has expired.</b><br>ShotNotes links work for 24 hours, then the pictures are deleted. Ask the sender for a new link.</div>';
  let r; try { r = await fetch(BASE + 'session.json'); } catch { document.body.innerHTML = '<div id="msg">Could not reach the server. Check your connection and try again.</div>'; return; }
  if (r.status === 400 || r.status === 404) { document.body.innerHTML = EXPIRED; return; }
  try { D = await r.json(); } catch { document.body.innerHTML = '<div id="msg">Could not load this session. The link may be wrong.</div>'; return; }
  if (D.expires_at && Date.parse(D.expires_at) < Date.now()) { document.body.innerHTML = EXPIRED; return; }
}
// How long a shared link still works (the server deletes it 24 hours after upload).
if (BASE && D.expires_at) { const h = Math.max(1, Math.ceil((Date.parse(D.expires_at) - Date.now()) / 3600e3)), x = $('ttl'); x.textContent = `Link works for ${h} more hour${h > 1 ? 's' : ''}`; x.title = 'Expires ' + new Date(D.expires_at).toLocaleString(); x.hidden = false; }
// ---- copy link and download, for people who opened a shared link ----
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function makeZip(files) {
  const enc = new TextEncoder(), d = new Date(), parts = [], dir = [];
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
    const head = (sig, extra) => { const h = new DataView(new ArrayBuffer(extra)); h.setUint32(0, sig, true); return h; };
    const l = head(0x04034b50, 30);
    l.setUint16(4, 20, true); l.setUint16(6, 0x800, true); l.setUint16(10, time, true); l.setUint16(12, date, true);
    l.setUint32(14, crc, true); l.setUint32(18, data.length, true); l.setUint32(22, data.length, true); l.setUint16(26, name.length, true);
    const c = head(0x02014b50, 46);
    c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(12, time, true); c.setUint16(14, date, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    parts.push(l, name, data); dir.push(c, name); off += 30 + name.length + data.length;
  }
  const size = dir.reduce((s, p) => s + p.byteLength, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...dir, e], { type: 'application/zip' });
}
// Verification: the link carries the expected code; the page recomputes SHA-256 of every file listed in manifest.json.
if (BASE) (async () => {
  const c = $('code'), paint = (txt, ok, tip) => { c.hidden = false; c.textContent = txt; c.title = tip; c.style.background = ok ? '#1f6f54' : ok === false ? '#b3261e' : '#5a6661'; };
  try {
    const r = await fetch(BASE + 'manifest.json'); if (!r.ok) return paint('No code (older link)', null, 'This link was shared before verification codes existed.');
    const m = await r.json(), hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''), sha = async b => hex(await crypto.subtle.digest('SHA-256', b));
    paint('Code ' + m.code + ' · checking...', null, '');
    const bad = [];
    for (const [n, h] of Object.entries(m.files)) { const f = await fetch(url(n)); if (!f.ok || await sha(await f.arrayBuffer()) !== h) bad.push(n); }
    const root = await sha(new TextEncoder().encode(Object.keys(m.files).sort().map(n => n + ':' + m.files[n]).join('\n')));
    const ok = !bad.length && root === m.root && (!window.__expect || window.__expect === m.root);
    paint('Code ' + m.code + (ok ? ' · Verified' : ' · Changed!'), ok, ok ? 'Every file matches the code made when this session was shared (SHA-256).' : 'Does not match: ' + (bad.join(', ') || 'the code in the link'));
  } catch (e) { paint('Code: could not check', null, String(e)); }
})();
// Where this session was continued from (newest first), with a link to it.
const prev = (D.continued_from || []).slice(-1)[0]; if (prev) { $('from').hidden = false; $('from').textContent = 'Continued from "' + (prev.project || 'session') + '"'; if (/^https:\/\//.test(prev.link)) $('from').href = prev.link; }
// Edit and continue: only with the ShotNotes extension installed (it marks the page). The extension makes a copy; this link never changes.
if (BASE && document.documentElement.dataset.markcastExt && D.raw) {
  $('edit').hidden = false;
  $('edit').onclick = () => { $('edit').disabled = true; $('edit').textContent = 'Opening in ShotNotes...'; postMessage({ markcastImport: 1, base: BASE }, location.origin); };
  addEventListener('message', e => { if (e.source !== window || !e.data?.markcastImported) return; const b = $('edit'); b.disabled = false;
    b.textContent = e.data.ok ? 'Opened in ShotNotes' : e.data.busy ? 'Stop your recording first' : 'Could not open: ' + (e.data.error || 'error'); setTimeout(() => b.textContent = 'Edit and continue', 6000); });
}
// A clean copy of the session, taken before the page adds its own fields to the events.
const RAW = JSON.stringify(D);
if (BASE) {
  $('copy').hidden = $('dl').hidden = false;
  $('copy').onclick = async () => { await navigator.clipboard.writeText(location.href).catch(() => {}); $('copy').textContent = 'Copied'; setTimeout(() => $('copy').textContent = 'Copy link', 1500); };
  $('dl').onclick = async () => {
    const b = $('dl'); b.disabled = true; b.textContent = 'Preparing...';
    try {
      const names = [...new Set([...D.events.map(e => e.screenshot), ...D.prints.map(p => p.file), ...(D.audio || []).map(a => a.file), ...(D.raw?.shots || []).map(s => s.file)].filter(Boolean))], files = [];
      for (const n of names) { const r = await fetch(url(n)); if (r.ok) files.push({ name: n, data: new Uint8Array(await r.arrayBuffer()) }); }
      for (const n of ['timeline.md']) { const r = await fetch(BASE + n); if (r.ok) files.push({ name: n, data: new Uint8Array(await r.arrayBuffer()) }); }
      const here = location.href.split('#')[0].split('?')[0], [html, code] = await Promise.all([fetch(here).then(r => r.text()), fetch(new URL('replay.js', here)).then(r => r.text())]);
      const page = html.replace('<script src="replay.js"></script>', () => '<script>window.MARKCAST=' + RAW.replace(/</g, '\\u003c') + ';<\/script>\n<script>' + code.replace(/<\/script/gi, '<\\/script') + '<\/script>');
      files.push({ name: 'session.json', data: JSON.stringify(JSON.parse(RAW), null, 2) }, { name: 'replay.html', data: page });
      const a = document.createElement('a'); a.href = URL.createObjectURL(makeZip(files)); a.download = 'session-' + (D.project || 'shotnotes').replace(/[^\p{L}\d_-]+/gu, '-') + '.zip'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      b.textContent = 'Download .zip';
    } catch (e) { console.error(e); b.textContent = 'Download failed, try again'; }
    b.disabled = false;
  };
}

const url = p => p && (FILES ? FILES[p] : BASE ? BASE + p.split('/').map(encodeURIComponent).join('/') : p);
// ---- session data ----
const A = D.events, E = A.filter(e => ['page', 'click', 'print', 'pause', 'scroll', 'frame', 'idle'].includes(e.type)), end = Math.max(1, ...A.map(e => e.t_ms));
const fmt = ms => { const s = Math.floor(ms / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
const sec = ms => ms < 60000 ? (ms / 1000).toFixed(ms < 10000 ? 1 : 0) + 's' : fmt(ms);
const real = e => new Date(e.at).toLocaleTimeString();
const HOW = { double: 'double click', drag: 'drag', select: 'text selection', middle: 'new tab', ctrl: 'new tab', shift: 'new window', key: 'Enter key' };
const KIND = { link: 'link', button: 'button', field: 'field', area: 'page area' };
const genShot = n => D.raw?.shots?.find(s => s.name === n)?.auto;
const what = e => e.type === 'click' ? `${e.how && HOW[e.how] ? HOW[e.how][0].toUpperCase() + HOW[e.how].slice(1) : 'Click'} on ${KIND[e.kind] || 'page area'} "${e.label || '-'}"` : e.type === 'page' ? `Opened ${e.title || e.url}` : e.type === 'idle' ? `Idle ${sec(e.duration_ms)}` : e.type === 'frame' ? `Screen changing${e.direction ? ' · scrolling ' + e.direction : ''}` : e.type === 'scroll' ? `Scrolled ${e.direction} ${Math.abs(e.delta_px)}px · ${e.from_pct}% → ${e.to_pct}% of the page` : e.type === 'print' ? `Print @${e.print}${genShot(e.print) ? ' (generated)' : ''}` : 'Paused';
const xy = e => e.position ? `x ${e.position.page_px.x}, y ${e.position.page_px.y}` : '';
// Screens: every page starts one; events before the first page go to a screen of their own.
const pages = E.filter(e => e.type === 'page'); if (!pages.length || E[0] !== pages[0]) pages.unshift({ type: 'page', t_ms: 0, at: A[0]?.at, title: 'Start', url: '', step: null, how: 'first', synthetic: true });
let scr = pages[0], pic = null;
for (const e of E) {
  if (e.type === 'page') { scr = e; pic = e.screenshot || pic; }
  else if (!(e.type === 'frame' && e.in_strip)) pic = e.screenshot || (e.type === 'print' && D.prints.find(p => p.name === e.print)?.file) || pic;
  e.scr = scr; e.pic = pic;
}
pages.forEach((p, i) => { p.n = i + 1; p.to = pages[i + 1]?.t_ms ?? end; p.items = E.filter(e => e.scr === p && e !== p); if (!p.pic) p.pic = p.screenshot || p.items.find(e => e.pic)?.pic || null; });
const opener = new Map(pages.filter(p => p.opened_by_step != null).map(p => [p.opened_by_step, p]));
$('h').textContent = `${D.project || 'Session'} · ${pages.length} screen${pages.length > 1 ? 's' : ''} · ${fmt(end)}`; document.title = (D.project || 'Session') + ' · ShotNotes';
// ---- flow: one card per screen ----
const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
const cards = pages.map(p => {
  const c = el('section', 'card'), h = el('header'), pl = el('button', 'play', '▶');
  pl.title = 'Play this screen'; pl.onclick = () => openPlayer(p.t_ms, p.to);
  h.append(el('b', null, `Screen ${p.n}: ${p.title || p.url || 'Start'}`)); if (p.url) h.append(el('small', null, p.url));
  h.append(el('small', 'how', p.opened_by_step != null ? `opened by click ${p.opened_by_step}` : p.how === 'url' ? 'address typed or changed by the page' : p.how === 'switch' ? 'switched tab or window' : 'first screen'), el('small', null, `${p.at ? real(p) + ' · ' : ''}rec ${fmt(p.t_ms)} · on screen ${sec(p.to - p.t_ms)}`));
  c.append(pl, h);
  if (p.pic) { const im = el('img', 'thumb'); im.src = url(p.pic); im.alt = ''; c.append(im); }
  const ol = el('ol', 'acts');
  for (const e of p.items.filter(e => e.type !== 'frame')) {
    const li = el('li', e.type); li.dataset.step = e.step ?? '';
    if (e.since_prev_ms > 5000) li.append(el('span', 'idle', `⏸ idle ${sec(e.since_prev_ms)} before this`));
    li.append(el('b', null, what(e)));
    const d = [xy(e), e.selected_text && `"${e.selected_text}"`, e.href].filter(Boolean).join(' · '); if (d) li.append(el('small', null, d));
    if (opener.has(e.step)) { li.classList.add('opens'); li.append(el('small', 'go', `→ opens screen ${opener.get(e.step).n}`)); }
    li.append(el('time', null, `${real(e)} · rec ${fmt(e.t_ms)}`)); if (e.selector) li.title = e.selector;
    li.onclick = () => openPlayer(p.t_ms, p.to, e.t_ms); ol.append(li);
  }
  if (!p.items.some(e => e.type !== 'frame')) ol.append(el('li', 'pause', 'No actions on this screen.'));
  c.append(ol); c.dataset.n = p.n; p.card = c; return c;
});
const fin = el('div'); fin.id = 'fin'; fin.append($('links'), ...cards); $('flow').append(fin);
const vcam = {}; $('flow').append(zoomify($('flow'), fin, vcam));
// Arrows: from the click that opened a screen; dashed from the card before when no click did.
function links() {
  const g = $('fin'), svg = $('links'), o = g.getBoundingClientRect(), z = vcam.s || 1, NS = 'http://www.w3.org/2000/svg';
  svg.setAttribute('width', g.scrollWidth); svg.setAttribute('height', g.scrollHeight); svg.replaceChildren();
  const box = n => { const r = n.getBoundingClientRect(); return { l: (r.left - o.left) / z, r: (r.right - o.left) / z, m: (r.top - o.top + r.height / 2) / z }; };
  pages.forEach((p, i) => {
    if (!i) return; const by = p.opened_by_step != null && pages[i - 1].card.querySelector(`li[data-step="${p.opened_by_step}"]`) || [...g.querySelectorAll(`li[data-step="${p.opened_by_step}"]`)][0];
    const a = box(by || pages[i - 1].card.querySelector('header')), b = box(p.card.querySelector('header')), mid = (a.r + b.l) / 2, cls = by ? '' : 'dash';
    for (const d of [`M${a.r},${a.m} C${mid},${a.m} ${mid},${b.m} ${b.l - 6},${b.m}`, `M${b.l - 12},${b.m - 6} L${b.l},${b.m} L${b.l - 12},${b.m + 6}`]) { const path = document.createElementNS(NS, 'path'); path.setAttribute('d', d); if (cls) path.setAttribute('class', cls); svg.append(path); }
  });
}
requestAnimationFrame(links); addEventListener('resize', links);
// ---- simple view (the default for a shared link): the marked photos in order, each with what its marks say ----
const EMBED_PAGE = location.hash === '#embed';
const PR = (D.prints || []).filter(p => p.file).sort((a, b) => String(a.at).localeCompare(String(b.at)));
function drawSimple() {
  const box = $('simple'); if (box.dataset.done) return; box.dataset.done = 1; $('sgen').textContent = D.comment || '';
  PR.forEach((p, i) => {
    const c = el('section', 'sp'), h = el('header'); h.append(el('b', null, `${i + 1} / ${PR.length} · ${p.title || '@' + p.name}`));
    if (p.url) h.append(el('small', null, p.url)); if (p.at) h.append(el('small', null, `@${p.name} · ${new Date(p.at).toLocaleString()}`)); c.append(h);
    const pic = el('div', 'pic'), im = el('img'); im.src = url(p.file); im.alt = p.title || p.name; im.loading = 'lazy'; im.title = 'Click to see it full size';
    im.onclick = () => im.classList.toggle('big'); pic.append(im); c.append(pic);
    if (p.caption) c.append(el('p', 'capt', p.caption));
    const said = (p.marks || []).filter(m => m.text || m.note);
    if (said.length) { const ol = el('ol'); for (const m of said) { const li = el('li'); li.append(el('i', null, m.n), el('span', null, [m.text, m.note].filter(Boolean).join(' — '))); ol.append(li); } c.append(ol); }
    else if (p.marks?.length) c.append(el('p', 'capt', `${p.marks.length} mark${p.marks.length > 1 ? 's' : ''} on the photo, no description.`));
    box.append(c);
  });
}
function view(v) {
  const s = v === 'simple'; $('simple').hidden = !s; $('flow').hidden = s; $('playall').hidden = s;
  $('vsimple').setAttribute('aria-pressed', s); $('vflow').setAttribute('aria-pressed', !s); if (s) drawSimple(); else requestAnimationFrame(links);
}
// A simple export carries only the marked photos: no Flow and no Play all, just the photos.
const SIMPLE_ONLY = D.mode === 'simple';
if (PR.length && !EMBED_PAGE) {
  if (!SIMPLE_ONLY) { $('views').hidden = false; $('vsimple').onclick = () => view('simple'); $('vflow').onclick = () => view('flow'); }
  view(!SIMPLE_ONLY && location.search.includes('view=flow') ? 'flow' : 'simple');
}

$('playall').onclick = () => openPlayer(0, end);
// ---- player: plays the screens like a video; long waits are skipped and named ----
const IDLE = 2000, DWELL = 1200; let R = { from: 0, to: end }, now = 0, playing = false, last = 0, skipping = null, curIdx = -2;
const inR = () => E.filter(e => e.t_ms >= R.from && e.t_ms <= R.to);
function openPlayer(from, to, at) {
  R = { from, to }; $('player').hidden = false; $('ptitle').textContent = from === 0 && to === end ? 'Whole session' : `Screen ${pages.find(p => p.t_ms === from)?.n ?? ''}: ${pages.find(p => p.t_ms === from)?.title || ''}`;
  const bar = $('bar'); bar.querySelectorAll('.k').forEach(k => k.remove());
  for (const e of inR().filter(e => e.type !== 'frame' || e.key)) { const k = el('div', 'k ' + (e.type === 'frame' ? 'key' : e.type)); k.style.left = (e.t_ms - R.from) / Math.max(1, R.to - R.from) * 100 + '%'; k.title = what(e); bar.append(k); }
  now = at ?? from; skipping = null; curIdx = -2; render(); play();
}
function close() { pause(); $('player').hidden = true; }
const play = () => { if (now >= R.to) now = R.from; pin = null; playing = true; $('pp').textContent = '⏸'; $('editf').hidden = true; last = performance.now(); requestAnimationFrame(loop); };
const pause = () => { playing = false; $('pp').textContent = '▶'; skipping = null; $('idle').hidden = true; $('scrollb').hidden = true;
  // Inside the editor: tell it which frame is on screen, so it selects it; offer Edit for that frame.
  const f = curFrame(); if (EMBED) { parent.postMessage({ markcast: 'paused', id: f?.id || null, t: now }, '*'); $('editf').hidden = !f; } };
const EMBED = location.hash === '#embed';
// The frame on screen now: the last frame up to this moment (on this screen), else the screen's own picture event.
const curFrame = () => { const e = E.filter(x => x.t_ms <= now).pop(); return A.filter(x => x.type === 'frame' && x.t_ms <= now && x.scr === e?.scr && x.screenshot).pop() || null; };
function loop(ts) {
  if (!playing) return; const dt = ts - last; last = ts;
  const ev = inR(), prev = ev.filter(e => e.t_ms <= now).pop(), next = ev.find(e => e.t_ms > now), prevT = prev ? prev.t_ms + (prev.type === 'idle' ? prev.duration_ms : 0) : R.from;
  if (skipping) { $('idle').textContent = `⏸ Idle ${sec(skipping.gap)} · skipping in ${Math.max(0, (skipping.until - ts) / 1000).toFixed(1)}s`; if (ts >= skipping.until) { now = skipping.to; skipping = null; $('idle').hidden = true; } }
  else {
    // Scrolling stretch: a run of scroll events and scrolling frames close together. Fast-forward it (x4) when asked.
    const isS = x => x && (x.type === 'scroll' || (x.type === 'frame' && x.direction));
    let run = null;
    if (isS(prev) && (isS(next) || (next?.t_ms ?? Infinity) - prevT < 600)) {
      let a = ev.indexOf(prev), b = a; while (a > 0 && isS(ev[a - 1]) && ev[a].t_ms - ev[a - 1].t_ms < 1500) a--; while (b < ev.length - 1 && isS(ev[b + 1]) && ev[b + 1].t_ms - ev[b].t_ms < 1500) b++;
      const part = ev.slice(a, b + 1), n = part.filter(x => x.type === 'scroll').length || 1, dir = part.findLast(x => x.direction)?.direction || 'down';
      run = { n, dir, secs: (part.at(-1).t_ms - part[0].t_ms) / 1000 };
    }
    const ff = run && $('ffs').checked;
    now += dt * +$('speed').value * (ff ? 4 : 1);
    const sb = $('scrollb'); sb.hidden = !run;
    if (run) sb.textContent = `${ff ? '⏩ ' : ''}${run.dir === 'down' ? '↓ Scrolling down' : '↑ Scrolling up'} · ${run.n} scroll${run.n > 1 ? 's' : ''} · ${run.secs.toFixed(1)}s${ff ? ' · x4' : ''}`;
    const gapAhead = (next?.t_ms ?? R.to) - now, gap = (next?.t_ms ?? R.to) - prevT;
    const idl = ev.filter(x => x.type === 'idle' && x.t_ms <= now && now < x.t_ms + x.duration_ms).pop();
    if (idl) {
      const left = idl.t_ms + idl.duration_ms - now;
      if ($('skip').checked && left > 600) { skipping = { until: ts + 1300, to: idl.t_ms + idl.duration_ms - 300, gap: idl.duration_ms }; $('idle').hidden = false; }
      else { $('idle').textContent = `⏸ Idle ${sec(idl.duration_ms)} · ${sec(now - idl.t_ms)} passed`; $('idle').hidden = false; }
    } else if (gap > IDLE + DWELL && now - prevT > DWELL && gapAhead > 500) {
      if ($('skip').checked) { skipping = { until: ts + 1300, to: Math.max(now, (next?.t_ms ?? R.to) - 400), gap }; $('idle').hidden = false; }
      else { $('idle').textContent = `⏸ Idle ${sec(now - prevT)} of ${sec(gap)}`; $('idle').hidden = false; }
    } else if (!$('skip').checked) $('idle').hidden = true;
  }
  if (now >= R.to) { now = R.to; render(); pause(); $('cap').innerHTML = '<b>End</b>'; return; }
  render(); requestAnimationFrame(loop);
}
let lastSent = null;
const onScreen = () => { const e = E.filter(x => x.t_ms <= now).pop(); return A.filter(x => x.t_ms <= now && x.scr === e?.scr && (x.type === 'frame' && x.screenshot || x.type === 'print' && genShot(x.print))).pop() || null; };
// Marks stay on top while the pictures change under them: each one is kept (by id) and only moved; it fades in, and fades out 2.5 s later.
const KEEP = 2500;
function syncMk(box, items) {
  const keep = new Set();
  for (const it of items) { let d = box.querySelector(`:scope>[data-k="${it.k}"]`);
    if (!d) { d = it.make(); d.dataset.k = it.k; d.classList.add('in'); box.append(d); }
    d.classList.remove('gone'); d.classList.toggle('old', !it.fresh); d.classList.toggle('now', it.fresh && d.classList.contains('now'));
    if (it.x != null) { d.style.left = it.x; d.style.top = it.y; } keep.add(it.k); }
  for (const d of [...box.children]) if (!keep.has(d.dataset.k) && !d.classList.contains('gone')) { d.classList.add('gone'); setTimeout(() => d.classList.contains('gone') && d.remove(), 450); }
}
function mkDot(c, fresh) { const d = el('div', 'mk' + (fresh ? ' now' : '')); if (fresh) { for (let q = 0; q < 8; q++) { const r = el('i'); r.style.setProperty('--a', q * 45 + 'deg'); d.append(r); } d.append(el('b', null, `${xy(c)} · ${real(c)}`)); } return d; }
function sendFrame() { if (!EMBED) return; const f = pin || onScreen(); if (f?.id !== lastSent) { lastSent = f?.id; parent.postMessage({ markcast: 'onscreen', id: f?.id || null }, '*'); } }
function render() {
  const ev = inR(), i = ev.findLastIndex(e => e.t_ms <= now), e = ev[i] || ev[0], span = Math.max(1, R.to - R.from);
  $('fill').style.width = (now - R.from) / span * 100 + '%';
  const w = e ? Date.parse(e.at) + (now - e.t_ms) : null;
  $('ptime').textContent = `${fmt(now - R.from)} / ${fmt(span)}${w ? ' · ' + new Date(w).toLocaleTimeString() : ''}`;
  drawStrip(e); sendFrame(); drawMarks(e);
  if (i === curIdx) return; curIdx = i; if (!e) return;
  const cf = !stripOf && !(e.type === 'print' && !genShot(e.print)) ? curFrame() : null;
  const u = url(pin ? pin.screenshot : cf && cf.t_ms >= (E.filter(x => x.pic === e.pic && x.t_ms <= now)[0]?.t_ms ?? 0) ? cf.screenshot : e.pic); $('img').hidden = !u; $('noimg').hidden = !!u; if (u && $('img').getAttribute('src') !== u) { const im = $('img'), old = $('imgold'), prev = im.getAttribute('src'); if (prev) { old.src = prev; old.hidden = false; old.style.animation = 'none'; old.offsetHeight; old.style.animation = 'xfade .2s linear forwards'; } im.src = u; }
  const dh = $('dirhint'); dh.hidden = !(e.type === 'frame' && e.direction); dh.textContent = e.direction === 'down' ? '↓' : '↑';
  const cap = $('cap'); cap.replaceChildren(el('b', null, (e.step != null ? e.step + '. ' : '') + what(e)), el('small', null, [xy(e), e.selected_text && `"${e.selected_text}"`, e.href && '→ ' + e.href, real(e) + ' · rec ' + fmt(e.t_ms)].filter(Boolean).join(' · ')));
  // marks: every click on this screen so far; the newest one pulses
  const g = $('gauge'), lastS = ev.slice(0, i + 1).filter(x => x.type === 'scroll' && x.scr === e.scr).pop();
  g.hidden = true; if (false) { const th = $('gthumb'), vh = Math.max(8, Math.min(100, lastS.view_h / lastS.page_h * 100));
    th.style.height = vh + '%'; th.style.transition = 'none'; th.style.top = lastS.from_pct * (100 - vh) / 100 + '%'; th.offsetHeight;
    th.style.transition = e === lastS ? 'top .9s ease-in-out' : 'none'; th.style.top = lastS.to_pct * (100 - vh) / 100 + '%';
    $('garrow').textContent = e === lastS ? (lastS.direction === 'down' ? '↓' : '↑') : ''; }
}
function drawMarks(e) {
  const m = $('marks'), live = e && !$('img').hidden ? E.filter(c => c.type === 'click' && c.position && c.scr === e.scr && c.t_ms <= now && now - c.t_ms < KEEP) : [], items = [];
  for (const c of live) { const fresh = now - c.t_ms < 900;
    items.push({ k: 'c' + c.id, fresh, x: c.position.relative.x * 100 + '%', y: c.position.relative.y * 100 + '%', make: () => mkDot(c, fresh) });
    if (c.drag_from) items.push({ k: 'd' + c.id, fresh, make: () => { const w = el('div', 'mkl'), NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), l = document.createElementNS(NS, 'line'); s.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;overflow:visible');
      [['x1', c.drag_from.relative.x * 100 + '%'], ['y1', c.drag_from.relative.y * 100 + '%'], ['x2', c.position.relative.x * 100 + '%'], ['y2', c.position.relative.y * 100 + '%'], ['stroke', '#38bdf8'], ['stroke-width', 3], ['stroke-dasharray', '6 4']].forEach(([k, v]) => l.setAttribute(k, v)); s.append(l); w.append(s); return w; } }); }
  syncMk(m, items);
}
// ---- scroll strip: one tall picture of what was seen, panned to where the page was; mouse trail and clicks on top ----
const MOUSE = A.filter(e => e.type === 'mouse').flatMap(e => e.pts.map(([d, x, y]) => [e.t_ms + d, x, y, e.viewport?.w || 0]));
const SCROLLS = A.filter(e => e.type === 'scroll' && e.from_y != null);
for (const p of pages) if (p.strip) {
  const smp = [[p.t_ms, p.strip.start_y]];
  for (const e of A) if (e.t_ms >= p.t_ms && e.t_ms < p.to) {
    if (e.type === 'scroll' && e.from_y != null) smp.push([e.t_ms, e.from_y], [e.t_ms + (e.duration_ms || 400), e.to_y]);
    if (e.type === 'frame' && e.sy != null) smp.push([e.t_ms, e.sy]);
  }
  p.ys = smp.sort((a, b) => a[0] - b[0]);
}
const yAt = (p, t) => { const s = p.ys; let a = s[0]; for (const b of s) { if (b[0] > t) return a[0] === b[0] ? b[1] : a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]); a = b; } return a[1]; };
let stripOf = null;
$('stripl').hidden = !pages.some(p => p.strip); $('stripopt').onchange = () => { stripOf = null; curIdx = -2; render(); };
// ---- the browser window: one fixed frame; the page moves behind it ----
// Aspect of the frame: the first strip's visible area, else the first picture.
let FR = null; const firstStrip = pages.find(p => p.strip)?.strip; let aspect = firstStrip ? firstStrip.width_css / firstStrip.view_h : null;
function frameBox() {
  if (!aspect) return; const st = $('stage').getBoundingClientRect(), top = 46, bottom = 76, side = 90;
  const w = Math.max(200, Math.min(st.width - side * 2, (st.height - top - bottom) * aspect)), h = w / aspect;
  FR = { l: (st.width - w) / 2, t: top + Math.max(0, (st.height - top - bottom - h) / 2), w, h };
  Object.assign($('bwin').style, { left: FR.l + 'px', top: FR.t + 'px', width: w + 'px', height: h + 'px' });
  Object.assign($('bbar').style, { left: FR.l + 'px', top: FR.t - 34 + 'px', width: w + 'px' });
  stripOf = null;
}
$('img').addEventListener('load', () => { if (!aspect) { aspect = $('img').naturalWidth / $('img').naturalHeight; frameBox(); curIdx = -2; render(); } });
addEventListener('resize', () => { frameBox(); curIdx = -2; render(); });
let lastUrl = null, pin = null; // pin: the frame chosen in the editor, shown exactly until play
// Where the page was scrolled at time t on screen p (strip timeline, else the last known scroll).
const syAt = (p, t, pic) => p.ys ? yAt(p, t) : (pic?.sy ?? SCROLLS.filter(s => s.t_ms <= t && s.t_ms >= p.t_ms).pop()?.to_y ?? 0);
function drawTrail(p, k, sy, pic) {
  const cv = $('trail'), W = Math.round(FR.w), H = Math.round(FR.h); if (cv.width !== W) cv.width = W; if (cv.height !== H) cv.height = H; cv.hidden = false;
  const x = cv.getContext('2d'); x.clearRect(0, 0, W, H); if (!p) return;
  const all = MOUSE.filter(m => m[0] <= now && m[0] >= p.t_ms && m[0] < p.to); if (!all.length) return;
  const kk = m => m[3] ? FR.w / m[3] : k, P = m => [m[1] * kk(m), (m[2] - sy) * kk(m)];
  x.lineCap = x.lineJoin = 'round';
  x.lineWidth = 1.5; x.strokeStyle = 'rgba(56,189,248,.22)'; x.beginPath(); all.forEach((m, i) => { const [a, b] = P(m); i ? x.lineTo(a, b) : x.moveTo(a, b); }); x.stroke();
  const TR = 2500; x.lineWidth = 3;
  for (let i = 1; i < all.length; i++) { const b = all[i]; if (now - b[0] > TR) continue; const a = all[i - 1], [ax, ay] = P(a), [bx, by] = P(b);
    x.strokeStyle = `rgba(56,189,248,${(1 - (now - b[0]) / TR) * .95})`; x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke(); }
  const nx = MOUSE.find(m => m[0] > now && m[0] < p.to), c0 = all.at(-1), f = nx && nx[0] - c0[0] < 400 ? (now - c0[0]) / (nx[0] - c0[0]) : 0;
  const c = f ? [now, c0[1] + (nx[1] - c0[1]) * f, c0[2] + (nx[2] - c0[2]) * f, c0[3]] : c0, [cx, cy] = P(c); x.fillStyle = '#38bdf8'; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, 6, 0, 7); x.fill(); x.stroke();
}
function drawStrip(e) {
  if (!FR) frameBox(); if (!FR) return;
  const p = e?.scr, own = e && ((e.type === 'frame' && !e.in_strip && e.t_ms > (p?.ys?.at(-1)?.[0] ?? 0)) || (e.type === 'print' && !genShot(e.print)));
  const u = p ? (p.url || p.title || '') : ''; if (u !== lastUrl) { lastUrl = u; const b = $('url'); b.textContent = u || 'about:blank'; b.classList.remove('chg'); b.offsetWidth; b.classList.add('chg'); }
  let on = !!(p?.strip && !own && !pin && $('stripopt').checked);
  if (on) { const S0 = p.strip, y0 = yAt(p, now), cov = Math.max(0, Math.min(y0 + S0.view_h, S0.top + S0.height_css) - Math.max(y0, S0.top)) / S0.view_h; if (cov < .6) on = false; }
  $('sv').hidden = !on; $('wrap').hidden = on; $('mini').hidden = !on; $('bwin').classList.toggle('strip', on); $('gauge').hidden = true;
  $('sclicks').hidden = $('smarks').hidden = !on;
  if (!on) { stripOf = null; const k0 = aspect && p ? FR.w / (MOUSE.find(m => m[3])?.[3] || FR.w) : 1; drawTrail(p, k0, syAt(p, now, e?.type === 'frame' ? e : null), e); return; }
  const S = p.strip, k = FR.w / S.width_css;
  if (stripOf !== p) { stripOf = p; const im = $('simg'); im.src = url(S.file); im.style.animation = 'none'; im.offsetHeight; im.style.animation = 'fadein .45s ease-out';
    // side markers: where each scroll started, on the page edge and on the small map
    const mk = $('smarks'), mm = $('mmarks'); mk.replaceChildren(); mm.replaceChildren();
    for (const s of SCROLLS.filter(s => s.t_ms >= p.t_ms && s.t_ms < p.to)) { const y = s.from_y + S.view_h / 2 - S.top, d = s.direction === 'down';
      const a = el('i', 'sarr ' + (d ? 'dn' : 'up'), d ? '↓' : '↑'); a.dataset.y = y; a.title = `Scrolled ${s.direction} ${Math.abs(s.delta_px)}px at ${real(s)}`; mk.append(a);
      const b = el('i', 'sarr ' + (d ? 'dn' : 'up'), d ? '↓' : '↑'); b.style.top = y / S.height_css * 100 + '%'; mm.append(b); }
    $('mimg').src = url(S.file);
    // is there page above or below that was never on screen in this session?
    const ph = Math.max(0, ...SCROLLS.filter(s => s.t_ms >= p.t_ms && s.t_ms < p.to).map(s => s.page_h || 0));
    $('nsup').hidden = !(S.top > 0); $('nsdown').hidden = !(ph && S.top + S.height_css < ph - 4); }
  const sy = yAt(p, now), off = (sy - S.top) * k;
  // the page slides behind the fixed window; what is outside the window is dimmed (seen at some point, just not now)
  Object.assign($('simg').style, { left: FR.l + 'px', top: FR.t - off + 'px', width: FR.w + 'px' });
  const sTop = FR.t - off, sBot = sTop + S.height_css * k;
  Object.assign($('nsup').style, { left: FR.l + 'px', width: FR.w + 'px', top: Math.max(0, sTop - 60) + 'px' });
  Object.assign($('nsdown').style, { left: FR.l + 'px', width: FR.w + 'px', top: sBot + 8 + 'px' });
  for (const a of $('smarks').children) a.style.top = (+a.dataset.y * k - off) + 'px';
  $('mwin').style.top = (sy - S.top) / S.height_css * 100 + '%'; $('mwin').style.height = S.view_h / S.height_css * 100 + '%';
  drawTrail(p, k, sy);
  // clicks: ripple when they happen, a faint dot after; they move with the page
  syncMk($('sclicks'), E.filter(c => c.type === 'click' && c.position && c.scr === p && c.t_ms <= now && now - c.t_ms < KEEP).map(c => { const fresh = now - c.t_ms < 900;
    return { k: 'c' + c.id, fresh, x: c.position.page_px.x * k + 'px', y: (c.position.page_px.y - sy) * k + 'px', make: () => mkDot(c, fresh) }; }));
}
const seek = t => { now = Math.max(R.from, Math.min(R.to, t)); skipping = null; $('idle').hidden = true; render(); };
const step = d => { const ev = inR(), i = ev.findLastIndex(e => e.t_ms <= now + 1), j = Math.max(0, Math.min(ev.length - 1, i + d)); if (ev[j]) seek(ev[j].t_ms); };
$('pp').onclick = () => playing ? pause() : play();
// Click in the middle of the screen: pause (and select that frame), click again: play.
$('stage').addEventListener('click', e => { if (e.target.closest('button,a,input,select,label,#mini')) return; playing ? pause() : play(); });
$('editf').onclick = () => { const f = curFrame(); if (f) parent.postMessage({ markcast: 'edit', id: f.id }, '*'); }; $('prev').onclick = () => step(-1); $('next').onclick = () => step(1); $('close').onclick = close;
$('bar').onclick = e => { const r = $('bar').getBoundingClientRect(); seek(R.from + (e.clientX - r.left) / r.width * (R.to - R.from)); };
addEventListener('keydown', e => { if ($('player').hidden) return; if (e.key === ' ') { e.preventDefault(); $('pp').click(); } else if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'Escape') close(); });
// The editor asks the open player to go somewhere: a frame (paused), one screen, or everything.
addEventListener('message', e => { if (e.source !== parent || e.data?.markcast !== 'seek') return; const g = e.data.range || {};
  const at = g.at && A.find(x => x.id === g.at), p = g.page && pages.find(x => x.id === g.page);
  if (at) { openPlayer(0, end, at.t_ms); pin = at.type === 'frame' && at.screenshot ? at : null; curIdx = -2; render(); pause(); } else if (p) openPlayer(p.t_ms, p.to); else openPlayer(0, end); });
// Started from the editor's flow: one screen ({ page }) or everything ({}).
const RG = window.__range;
if (RG) { const p = RG.page && pages.find(x => x.id === RG.page), at = RG.at && A.find(x => x.id === RG.at);
  if (at) { openPlayer(0, end, at.t_ms); pin = at.type === 'frame' && at.screenshot ? at : null; curIdx = -2; render(); pause(); } else p ? openPlayer(p.t_ms, p.to) : openPlayer(0, end); }
})();
