// Markcast session viewer: the flow of screens, and a player that plays them like a video.
(async () => {
const $ = i => document.getElementById(i);
// ---- load ----
let D = window.MARKCAST, BASE = '', FILES = null;
// Inside the extension's editor: the session comes from the editor page.
if (!D && location.hash === '#embed') { const m = await new Promise(ok => addEventListener('message', e => { if (e.source === parent && e.data?.markcast) ok(e.data); })); D = m.doc; FILES = m.files; window.__range = m.range || null; }
if (!D) {
  const [rawSrc, hq] = location.hash.slice(1).split('&h='), src = decodeURIComponent(rawSrc); window.__expect = hq || null;
  if (!/^https:\/\//.test(src)) { document.body.innerHTML = '<div id="msg">Open this page from a Markcast share link.</div>'; return; }
  BASE = src.replace(/\/?$/, '/');
  try { D = await (await fetch(BASE + 'session.json')).json(); } catch { document.body.innerHTML = '<div id="msg">Could not load this session. The link may be wrong or expired.</div>'; return; }
}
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
// Edit and continue: only with the Markcast extension installed (it marks the page). The extension makes a copy; this link never changes.
if (BASE && document.documentElement.dataset.markcastExt && D.raw) {
  $('edit').hidden = false;
  $('edit').onclick = () => { $('edit').disabled = true; $('edit').textContent = 'Opening in Markcast...'; postMessage({ markcastImport: 1, base: BASE }, location.origin); };
  addEventListener('message', e => { if (e.source !== window || !e.data?.markcastImported) return; const b = $('edit'); b.disabled = false;
    b.textContent = e.data.ok ? 'Opened in Markcast' : e.data.busy ? 'Stop your recording first' : 'Could not open: ' + (e.data.error || 'error'); setTimeout(() => b.textContent = 'Edit and continue', 6000); });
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
      const a = document.createElement('a'); a.href = URL.createObjectURL(makeZip(files)); a.download = 'session-' + (D.project || 'markcast').replace(/[^\p{L}\d_-]+/gu, '-') + '.zip'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      b.textContent = 'Download .zip';
    } catch (e) { console.error(e); b.textContent = 'Download failed, try again'; }
    b.disabled = false;
  };
}

const url = p => p && (FILES ? FILES[p] : BASE ? BASE + p.split('/').map(encodeURIComponent).join('/') : p);
// ---- session data ----
const A = D.events, E = A.filter(e => ['page', 'click', 'print', 'pause', 'scroll', 'frame'].includes(e.type)), end = Math.max(1, ...A.map(e => e.t_ms));
const fmt = ms => { const s = Math.floor(ms / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
const sec = ms => ms < 60000 ? (ms / 1000).toFixed(ms < 10000 ? 1 : 0) + 's' : fmt(ms);
const real = e => new Date(e.at).toLocaleTimeString();
const HOW = { double: 'double click', drag: 'drag', select: 'text selection', middle: 'new tab', ctrl: 'new tab', shift: 'new window', key: 'Enter key' };
const KIND = { link: 'link', button: 'button', field: 'field', area: 'page area' };
const genShot = n => D.raw?.shots?.find(s => s.name === n)?.auto;
const what = e => e.type === 'click' ? `${e.how && HOW[e.how] ? HOW[e.how][0].toUpperCase() + HOW[e.how].slice(1) : 'Click'} on ${KIND[e.kind] || 'page area'} "${e.label || '-'}"` : e.type === 'page' ? `Opened ${e.title || e.url}` : e.type === 'frame' ? `Screen changing${e.direction ? ' · scrolling ' + e.direction : ''}` : e.type === 'scroll' ? `Scrolled ${e.direction} ${Math.abs(e.delta_px)}px · ${e.from_pct}% → ${e.to_pct}% of the page` : e.type === 'print' ? `Print @${e.print}${genShot(e.print) ? ' (generated)' : ''}` : 'Paused';
const xy = e => e.position ? `x ${e.position.page_px.x}, y ${e.position.page_px.y}` : '';
// Screens: every page starts one; events before the first page go to a screen of their own.
const pages = E.filter(e => e.type === 'page'); if (!pages.length || E[0] !== pages[0]) pages.unshift({ type: 'page', t_ms: 0, at: A[0]?.at, title: 'Start', url: '', step: null, how: 'first', synthetic: true });
let scr = pages[0], pic = null;
for (const e of E) {
  if (e.type === 'page') { scr = e; pic = e.screenshot || pic; }
  else pic = e.screenshot || (e.type === 'print' && D.prints.find(p => p.name === e.print)?.file) || pic;
  e.scr = scr; e.pic = pic;
}
pages.forEach((p, i) => { p.n = i + 1; p.to = pages[i + 1]?.t_ms ?? end; p.items = E.filter(e => e.scr === p && e !== p); if (!p.pic) p.pic = p.screenshot || p.items.find(e => e.pic)?.pic || null; });
const opener = new Map(pages.filter(p => p.opened_by_step != null).map(p => [p.opened_by_step, p]));
$('h').textContent = `${D.project || 'Session'} · ${pages.length} screen${pages.length > 1 ? 's' : ''} · ${fmt(end)}`; document.title = (D.project || 'Session') + ' · Markcast';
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
$('flow').append(...cards);
// Arrows: from the click that opened a screen; dashed from the card before when no click did.
function links() {
  const g = $('flow'), svg = $('links'), o = g.getBoundingClientRect(), NS = 'http://www.w3.org/2000/svg';
  svg.setAttribute('width', g.scrollWidth); svg.setAttribute('height', g.scrollHeight); svg.replaceChildren();
  const box = n => { const r = n.getBoundingClientRect(); return { l: r.left - o.left + g.scrollLeft, r: r.right - o.left + g.scrollLeft, m: r.top - o.top + g.scrollTop + r.height / 2 }; };
  pages.forEach((p, i) => {
    if (!i) return; const by = p.opened_by_step != null && pages[i - 1].card.querySelector(`li[data-step="${p.opened_by_step}"]`) || [...g.querySelectorAll(`li[data-step="${p.opened_by_step}"]`)][0];
    const a = box(by || pages[i - 1].card.querySelector('header')), b = box(p.card.querySelector('header')), mid = (a.r + b.l) / 2, cls = by ? '' : 'dash';
    for (const d of [`M${a.r},${a.m} C${mid},${a.m} ${mid},${b.m} ${b.l - 6},${b.m}`, `M${b.l - 12},${b.m - 6} L${b.l},${b.m} L${b.l - 12},${b.m + 6}`]) { const path = document.createElementNS(NS, 'path'); path.setAttribute('d', d); if (cls) path.setAttribute('class', cls); svg.append(path); }
  });
}
requestAnimationFrame(links); addEventListener('resize', links);
$('playall').onclick = () => openPlayer(0, end);
// ---- player: plays the screens like a video; long waits are skipped and named ----
const IDLE = 2000, DWELL = 1200; let R = { from: 0, to: end }, now = 0, playing = false, last = 0, skipping = null, curIdx = -2;
const inR = () => E.filter(e => e.t_ms >= R.from && e.t_ms <= R.to);
function openPlayer(from, to, at) {
  R = { from, to }; $('player').hidden = false; $('ptitle').textContent = from === 0 && to === end ? 'Whole session' : `Screen ${pages.find(p => p.t_ms === from)?.n ?? ''}: ${pages.find(p => p.t_ms === from)?.title || ''}`;
  const bar = $('bar'); bar.querySelectorAll('.k').forEach(k => k.remove());
  for (const e of inR().filter(e => e.type !== 'frame')) { const k = el('div', 'k ' + e.type); k.style.left = (e.t_ms - R.from) / Math.max(1, R.to - R.from) * 100 + '%'; k.title = what(e); bar.append(k); }
  now = at ?? from; skipping = null; curIdx = -2; render(); play();
}
function close() { pause(); $('player').hidden = true; }
const play = () => { if (now >= R.to) now = R.from; playing = true; $('pp').textContent = '⏸'; last = performance.now(); requestAnimationFrame(loop); };
const pause = () => { playing = false; $('pp').textContent = '▶'; skipping = null; $('idle').hidden = true; $('scrollb').hidden = true; };
function loop(ts) {
  if (!playing) return; const dt = ts - last; last = ts;
  const ev = inR(), prev = ev.filter(e => e.t_ms <= now).pop(), next = ev.find(e => e.t_ms > now), prevT = prev?.t_ms ?? R.from;
  if (skipping) { $('idle').textContent = `⏸ Idle for ${sec(skipping.gap)} · skipping in ${Math.max(0, (skipping.until - ts) / 1000).toFixed(1)}s`; if (ts >= skipping.until) { now = skipping.to; skipping = null; $('idle').hidden = true; } }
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
    if (gap > IDLE + DWELL && now - prevT > DWELL && gapAhead > 500) {
      if ($('skip').checked) { skipping = { until: ts + 1300, to: Math.max(now, (next?.t_ms ?? R.to) - 400), gap }; $('idle').hidden = false; }
      else { $('idle').textContent = `⏸ Idle ${sec(now - prevT)} of ${sec(gap)}`; $('idle').hidden = false; }
    } else if (!$('skip').checked) $('idle').hidden = true;
  }
  if (now >= R.to) { now = R.to; render(); pause(); $('cap').innerHTML = '<b>End</b>'; return; }
  render(); requestAnimationFrame(loop);
}
function render() {
  const ev = inR(), i = ev.findLastIndex(e => e.t_ms <= now), e = ev[i] || ev[0], span = Math.max(1, R.to - R.from);
  $('fill').style.width = (now - R.from) / span * 100 + '%';
  const w = e ? Date.parse(e.at) + (now - e.t_ms) : null;
  $('ptime').textContent = `${fmt(now - R.from)} / ${fmt(span)}${w ? ' · ' + new Date(w).toLocaleTimeString() : ''}`;
  if (i === curIdx) return; curIdx = i; if (!e) return;
  const u = url(e.pic); $('img').hidden = !u; $('noimg').hidden = !!u; if (u && $('img').getAttribute('src') !== u) { const im = $('img'); im.src = u; im.style.animation = 'none'; im.offsetHeight; im.style.animation = 'fadein .35s ease-out'; }
  const dh = $('dirhint'); dh.hidden = !(e.type === 'frame' && e.direction); dh.textContent = e.direction === 'down' ? '↓' : '↑';
  const cap = $('cap'); cap.replaceChildren(el('b', null, (e.step != null ? e.step + '. ' : '') + what(e)), el('small', null, [xy(e), e.selected_text && `"${e.selected_text}"`, e.href && '→ ' + e.href, real(e) + ' · rec ' + fmt(e.t_ms)].filter(Boolean).join(' · ')));
  // marks: every click on this screen so far; the newest one pulses
  const g = $('gauge'), lastS = ev.slice(0, i + 1).filter(x => x.type === 'scroll' && x.scr === e.scr).pop();
  g.hidden = !lastS; if (lastS) { const th = $('gthumb'), vh = Math.max(8, Math.min(100, lastS.view_h / lastS.page_h * 100));
    th.style.height = vh + '%'; th.style.transition = 'none'; th.style.top = lastS.from_pct * (100 - vh) / 100 + '%'; th.offsetHeight;
    th.style.transition = e === lastS ? 'top .9s ease-in-out' : 'none'; th.style.top = lastS.to_pct * (100 - vh) / 100 + '%';
    $('garrow').textContent = e === lastS ? (lastS.direction === 'down' ? '↓' : '↑') : ''; }
  const m = $('marks'); m.replaceChildren(); if (!u) return;
  for (const c of E.filter(c => c.type === 'click' && c.position && c.scr === e.scr && c.t_ms <= e.t_ms && c.pic === e.pic)) {
    const d = el('div', 'mk' + (c === e ? ' now' : ' old')); if (c === e) for (let k = 0; k < 8; k++) { const r = el('i'); r.style.setProperty('--a', k * 45 + 'deg'); d.append(r); } d.style.left = c.position.relative.x * 100 + '%'; d.style.top = c.position.relative.y * 100 + '%';
    if (c === e) d.append(el('b', null, `${xy(c)} · ${real(c)}`)); m.append(d);
    if (c.drag_from) { const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), l = document.createElementNS(NS, 'line'); s.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;overflow:visible');
      [['x1', c.drag_from.relative.x * 100 + '%'], ['y1', c.drag_from.relative.y * 100 + '%'], ['x2', c.position.relative.x * 100 + '%'], ['y2', c.position.relative.y * 100 + '%'], ['stroke', '#38bdf8'], ['stroke-width', 3], ['stroke-dasharray', '6 4']].forEach(([k, v]) => l.setAttribute(k, v)); s.append(l); m.append(s); }
  }
}
const seek = t => { now = Math.max(R.from, Math.min(R.to, t)); skipping = null; $('idle').hidden = true; render(); };
const step = d => { const ev = inR(), i = ev.findLastIndex(e => e.t_ms <= now + 1), j = Math.max(0, Math.min(ev.length - 1, i + d)); if (ev[j]) seek(ev[j].t_ms); };
$('pp').onclick = () => playing ? pause() : play(); $('prev').onclick = () => step(-1); $('next').onclick = () => step(1); $('close').onclick = close;
$('bar').onclick = e => { const r = $('bar').getBoundingClientRect(); seek(R.from + (e.clientX - r.left) / r.width * (R.to - R.from)); };
addEventListener('keydown', e => { if ($('player').hidden) return; if (e.key === ' ') { e.preventDefault(); $('pp').click(); } else if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'Escape') close(); });
// Started from the editor's flow: one screen ({ page }) or everything ({}).
const RG = window.__range;
if (RG) { const p = RG.page && pages.find(x => x.id === RG.page); p ? openPlayer(p.t_ms, p.to) : openPlayer(0, end); }
})();
