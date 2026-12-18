// Ebook Library on a phone or tablet: the shelf, linking this device to the PC, and the page reader.
import * as store from './store.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) if (k in e) e[k] = v; else e.setAttribute(k, v); e.append(...kids.filter(k => k != null && k !== false)); return e; };
const icon = name => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS(s.namespaceURI, 'use'); u.setAttribute('href', '#i-' + name); s.append(u); return s; };
let toastTimer;
const toast = text => { const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 5000); };
const show = name => { for (const s of ['gate', 'home', 'reader']) $(s).hidden = s !== name; };
const dlg = $('dlg'), close = () => dlg.close();
const btn = (cls, text, onclick, type = 'button') => el('button', { type, className: cls, textContent: text, onclick });
const ios = /iPad|iPhone/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const pickFile = () => new Promise(ok => { const i = $('fileIn'); i.value = ''; i.onchange = () => ok(i.files[0] || null); i.click(); });
async function copy(text, b) { try { await navigator.clipboard.writeText(text); b.textContent = 'Copiato'; } catch { navigator.share?.({ text }).catch(() => { }); } }

// ---------- start, shelf ----------
async function start() {
  if (ios && !installed) {
    show('gate');
    return $('gate').replaceChildren(el('form', {}, el('h1', { textContent: 'Prima aggiungila alla schermata Home' }),
      el('p', { textContent: 'In Safari premi Condividi (il quadrato con la freccia), poi "Aggiungi alla schermata Home". Apri Ebook Library da lì: i libri stanno dentro quell\'app e si leggono anche senza internet.' })));
  }
  store.keep();
  const list = await store.books();
  if (!list.length && !localStorage.getItem('linked')) return showCode(true);
  home();
}
async function showCode(first) {
  const c = await store.code(), cp = btn('pill' + (navigator.share ? ' quiet' : ''), 'Copia il codice', () => copy(c, cp));
  // Sharing sends the code to the PC in one tap (WhatsApp, Mail, Phone Link...). It is not a secret: it only says where books may go.
  const send = navigator.share && btn('pill', 'Manda al PC', () => navigator.share({ title: 'Codice di Ebook Library', text: c }).catch(() => { }));
  const kids = [el('h1', { textContent: first ? 'Collega questo dispositivo al tuo PC' : 'Il codice di questo dispositivo' }),
    el('p', { textContent: navigator.share
      ? 'Premi "Manda al PC" e manda il codice a te stesso, per esempio con WhatsApp o Mail. Sul PC copialo e apri Ebook Library, poi il telefono in alto a destra: si collega da solo.'
      : 'Copia il codice e portalo sul PC. Lì apri Ebook Library, poi il telefono in alto a destra: con il codice copiato si collega da solo.' }),
    el('p', { className: 'hint', textContent: 'Poi, sul PC, clic destro su un libro e "Send to my phone or tablet": il file che ottieni si apre solo qui.' }),
    el('div', { className: 'joincode', textContent: c }), el('div', { className: 'codebtns' }, send, cp)];
  if (first) {
    show('gate');
    $('gate').replaceChildren(el('form', { onsubmit: e => e.preventDefault() }, ...kids, el('div', { className: 'start' }, btn('fill', 'Apri il file del libro', addBook), btn('plain', 'Ho già fatto, vai alla libreria', () => { localStorage.setItem('linked', '1'); home(); }))));
  } else {
    dlg.replaceChildren(el('form', { onsubmit: e => { e.preventDefault(); close(); } }, ...kids, el('div', { className: 'acts-end' }, btn('fill', 'Fatto', null, 'submit'))));
    dlg.showModal();
  }
}
async function addBook() {
  const f = await pickFile(); if (!f) return;
  const bar = el('i'), note = el('p', { className: 'hint', textContent: 'Apro il libro...' });
  dlg.replaceChildren(el('form', { onsubmit: e => e.preventDefault() }, el('h2', { textContent: f.name.replace(/\.library$/, '') }), note, el('div', { className: 'bar' }, bar)));
  if (!dlg.open) dlg.showModal();
  try {
    const m = await store.add(f, (n, of) => { bar.style.width = `${n / of * 100}%`; note.textContent = `Pagina ${n} di ${of}`; });
    localStorage.setItem('linked', '1'); close(); await home(); toast(`"${m.name}" è pronto, anche senza internet.`);
  } catch (e) { note.textContent = e.message; note.className = 'error'; dlg.querySelector('form').append(el('div', { className: 'acts-end' }, btn('fill', 'Chiudi', close))); }
}
async function home() {
  show('home'); document.title = 'Ebook Library'; closeBook();
  const list = await store.books(), places = await Promise.all(list.map(b => store.place(b.id)));
  const order = list.map((b, i) => [b, places[i]]).sort((a, b) => b[1].at - a[1].at);
  $('count').textContent = list.length === 1 ? '1 libro' : list.length ? `${list.length} libri` : 'Nessun libro';
  $('empty').hidden = list.length > 0;
  $('shelf').replaceChildren(...order.map(([b, p]) => {
    const img = el('img', { alt: '' }), c = el('div', { className: 'card', tabIndex: 0, role: 'button', title: b.name },
      el('span', { className: 'cover' }, img), el('b', { textContent: b.name }),
      el('small', {}, icon('book'), el('span', { textContent: p.page > 1 ? `Pagina ${b.labels[p.page - 1]}` : `${b.pages} pagine` })),
      el('button', { className: 'ico', ariaLabel: `Togli ${b.name}`, title: 'Togli da questo dispositivo', onclick: e => { e.stopPropagation(); removeBook(b); } }, icon('trash')));
    store.cover(b).then(u => { if (u) img.src = u; });
    c.onclick = () => openBook(b.id); c.onkeydown = e => { if (e.key === 'Enter' && e.target === c) openBook(b.id); };
    return c;
  }));
}
function removeBook(b) {
  dlg.replaceChildren(el('form', { onsubmit: async e => { e.preventDefault(); await store.remove(b.id); close(); home(); } },
    el('h2', { textContent: `Togliere "${b.name}"?` }), el('p', { className: 'hint', textContent: 'Sparisce da questo dispositivo. Sul PC resta, e puoi rimandarlo quando vuoi.' }),
    el('div', { className: 'acts-end' }, btn('plain', 'Annulla', close), btn('fill', 'Togli', null, 'submit'))));
  dlg.showModal();
}
$('addBtn').onclick = addBook; $('codeBtn').onclick = () => showCode(false);

// ---------- reader ----------
const stage = $('stage'), spread = $('spread'), L = $('pageL'), R = $('pageR');
let bk = null, shown = [1], marks = [], one = localStorage.getItem('one') === '1', texts = null, tab = 'index';
let z = 1, tx = 0, ty = 0, w = 0, h = 0, bx = 0, by = 0;               // zoom, shift, size of the pages, where they sit at zoom 1
const urls = new Map();

async function openBook(id) {
  bk = await store.book(id); if (!bk) return home();
  const p = await store.place(id); marks = p.marks || []; texts = null;
  show('reader'); $('reader').classList.remove('bare'); closeSide();
  document.title = bk.name; $('bookTitle').textContent = $('sideTitle').textContent = bk.name;
  $('sidePages').textContent = `${bk.pages} pagine`; $('sideNote').textContent = `Dal PC, ${new Date(bk.added).toLocaleDateString('it', { day: 'numeric', month: 'long' })}`;
  $('sideCover').src = await store.cover(bk) || 'icon.png';
  await go(p.page || 1);
}
function closeBook() { bk = null; for (const u of urls.values()) URL.revokeObjectURL(u); urls.clear(); L.removeAttribute('src'); R.removeAttribute('src'); }
const leave = () => { save(); home(); };
const label = n => { const l = bk.labels[n - 1] || String(n); return l === 'Cover' ? 'Copertina' : l; };
const twoUp = () => !one && !bk.wide && stage.clientWidth >= 820 && stage.clientWidth > stage.clientHeight;
// The cover alone, then even pages left and odd pages right, as in the printed book.
function pagesAt(n) {
  if (!twoUp() || n === 1) return [n];
  if ((n + bk.offset) % 2 === 0) return n < bk.pages ? [n, n + 1] : [n];
  return n > 2 ? [n - 1, n] : [n];
}
async function url(n) { if (!urls.has(n)) urls.set(n, store.page(bk, n)); return urls.get(n); }
function trim() { for (const [n, u] of urls) if (Math.abs(n - shown[0]) > 6) { u.then(x => URL.revokeObjectURL(x)).catch(() => { }); urls.delete(n); } }
let goTicket = 0;
async function go(n, from = 0) {
  n = Math.max(1, Math.min(bk.pages, n));
  const want = pagesAt(n), t = ++goTicket;
  spread.classList.add('wait');
  let srcs; try { srcs = await Promise.all(want.map(url)); } catch (e) { toast(e.message); spread.classList.remove('wait'); return; }
  if (t !== goTicket || !bk) return;
  await Promise.all(srcs.map((s, i) => { const im = i ? R : L; if (im.src === s) return; im.src = s; return im.decode().catch(() => { }); }));
  if (t !== goTicket || !bk) return;
  shown = want; R.hidden = want.length < 2; $('spine').hidden = want.length < 2;
  spread.classList.remove('wait');
  z = 1; fit(); slide(from);
  info(); save(); trim();
  for (const k of [shown.at(-1) + 1, shown.at(-1) + 2, shown[0] - 1]) if (k >= 1 && k <= bk.pages) url(k);   // the next pages are ready before you turn
}
const canGo = d => d > 0 ? shown.at(-1) < bk.pages : shown[0] > 1;
function step(d) {
  if (!bk) return;
  if (!canGo(d)) { spread.classList.add('slide'); move(tx - 24 * d, ty); setTimeout(() => { fit(); }, 120); return; }
  go(d > 0 ? shown.at(-1) + 1 : shown[0] - 1, d);
}
function info() {
  const names = shown.map(label);
  $('whereText').textContent = shown.length === 2 ? `Pagine ${names.join(' - ')}` : names[0] === 'Copertina' ? 'Copertina' : `Pagina ${names[0]}`;
  $('markBtn').classList.toggle('on', shown.some(p => marks.includes(p)));
  $('spreadBtn').hidden = bk.wide; $('spreadBtn').querySelector('use').setAttribute('href', one ? '#i-one' : '#i-two');
  $('zoomOut').disabled = z <= 1.001; $('zoomIn').disabled = z >= 4.99;
  $('sideMarks').textContent = marks.length === 1 ? '1 segnalibro' : `${marks.length} segnalibri`;
}
let saveTimer;
function save() { clearTimeout(saveTimer); if (bk) { const id = bk.id, p = shown[0], m = [...marks]; saveTimer = setTimeout(() => store.savePlace(id, p, m), 300); } }

// ---------- size and zoom ----------
function fit() {                                                       // the pages as large as fits, at zoom 1
  const W = stage.clientWidth, H = stage.clientHeight, m = W < 620 ? 6 : 20;
  const ar = [L, R].filter(i => !i.hidden).map(i => (i.naturalWidth || 939) / (i.naturalHeight || 1350));
  h = Math.max(50, Math.min(H - 2 * m, (W - 2 * m) / ar.reduce((s, a) => s + a, 0))); w = h * ar.reduce((s, a) => s + a, 0);
  L.style.height = R.style.height = h + 'px'; L.style.width = h * ar[0] + 'px'; if (ar[1]) R.style.width = h * ar[1] + 'px';
  bx = (W - w) / 2; by = (H - h) / 2;
  spread.classList.remove('slide'); move(bx, by, 1);
}
function clamp(x, y) {                                                 // a zoomed page never leaves an empty edge
  const W = stage.clientWidth, H = stage.clientHeight, cw = w * z, ch = h * z;
  return [cw <= W ? (W - cw) / 2 : Math.min(0, Math.max(W - cw, x)), ch <= H ? (H - ch) / 2 : Math.min(0, Math.max(H - ch, y))];
}
function move(x, y, scale = z) { z = scale; tx = x; ty = y; spread.style.transform = `translate(${x}px, ${y}px) scale(${z})`; }
function zoomAt(nz, sx, sy, from = { z, tx, ty, sx, sy }) {           // sx, sy: the spot that stays under the fingers or the cursor
  nz = Math.max(1, Math.min(5, nz));
  const px = (from.sx - from.tx) / from.z, py = (from.sy - from.ty) / from.z;
  z = nz; const [x, y] = clamp(sx - px * nz, sy - py * nz); move(x, y); info();
}
function slide(from) {                                                 // the new page comes in from the side it was turned to
  if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  spread.classList.remove('slide'); spread.style.transform = `translate(${tx + 70 * from}px, ${ty}px) scale(1)`; spread.style.opacity = .4;
  requestAnimationFrame(() => requestAnimationFrame(() => { spread.classList.add('slide'); spread.style.opacity = 1; move(tx, ty, 1); }));
}
const zoomStep = d => { const r = stage.getBoundingClientRect(); zoomAt(d > 0 ? z * 1.5 : z / 1.5, r.width / 2, r.height / 2); if (z < 1.02) fit(); info(); };
$('zoomIn').onclick = () => zoomStep(1); $('zoomOut').onclick = () => zoomStep(-1);

// ---------- fingers, mouse, touchpad ----------
const pts = new Map(); let g = null, glide = 0, tapTimer = null, lastTap = null;
const local = e => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const mid = () => { const p = [...pts.values()]; return [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2, Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1])]; };
stage.addEventListener('pointerdown', e => {
  if (e.target.closest('#zoom') || (e.pointerType === 'mouse' && e.button !== 0)) return;
  try { stage.setPointerCapture(e.pointerId); } catch { }
  pts.set(e.pointerId, local(e)); cancelAnimationFrame(glide); spread.classList.remove('slide');
  if (pts.size === 1) g = { at: local(e), last: local(e), t: e.timeStamp, lt: e.timeStamp, vx: 0, vy: 0, kind: '', tx, ty };
  else if (pts.size === 2 && g) { const [x, y, d] = mid(); g.kind = 'pinch'; g.pinch = { z, tx, ty, sx: x, sy: y, d: Math.max(20, d) }; }
});
stage.addEventListener('pointermove', e => {
  if (!pts.has(e.pointerId) || !g) return;
  const p = local(e); pts.set(e.pointerId, p);
  if (g.kind === 'pinch') { if (pts.size > 1) { const [x, y, d] = mid(); zoomAt(g.pinch.z * d / g.pinch.d, x, y, g.pinch); } return; }
  const dx = p[0] - g.at[0], dy = p[1] - g.at[1];
  if (!g.kind && Math.hypot(dx, dy) > 9) g.kind = z > 1.01 ? 'pan' : Math.abs(dx) > 1.2 * Math.abs(dy) ? 'turn' : 'none';
  const ms = Math.max(1, e.timeStamp - g.lt);
  g.vx = .7 * g.vx + .3 * (p[0] - g.last[0]) / ms; g.vy = .7 * g.vy + .3 * (p[1] - g.last[1]) / ms; g.last = p; g.lt = e.timeStamp;
  if (g.kind === 'pan') { const [x, y] = clamp(g.tx + dx, g.ty + dy); move(x, y); }
  else if (g.kind === 'turn') move(g.tx + (canGo(dx < 0 ? 1 : -1) ? dx : dx * .22), g.ty);
});
function lift(e) {
  if (!pts.delete(e.pointerId) || !g) return;
  if (pts.size) { if (g.kind === 'pinch') { const [p] = pts.values(); g = { ...g, kind: 'pan', at: p, last: p, tx, ty }; } return; }
  const d = g, ms = e.timeStamp - d.t, dx = d.last[0] - d.at[0]; g = null;
  if (e.type === 'pointercancel') return fit();
  if (d.kind === 'pinch' || d.kind === 'pan') {
    if (z < 1.04) { spread.classList.add('slide'); fit(); info(); return; }
    let vx = d.vx * 16, vy = d.vy * 16;                                 // a zoomed page glides on a little
    const run = () => { if (Math.hypot(vx, vy) < .4) return; const [x, y] = clamp(tx + vx, ty + vy); move(x, y); vx *= .93; vy *= .93; glide = requestAnimationFrame(run); };
    if (e.timeStamp - d.lt < 80) run();
  } else if (d.kind === 'turn') {
    const dir = dx < 0 ? 1 : -1;
    if ((Math.abs(dx) > stage.clientWidth * .16 || (ms < 300 && Math.abs(dx) > 20)) && canGo(dir)) step(dir); else { spread.classList.add('slide'); move(d.tx, d.ty); }
  } else if (!d.kind && ms < 500) tap(...d.at, e.timeStamp);
}
stage.addEventListener('pointerup', lift); stage.addEventListener('pointercancel', lift);

// Sides turn the page. In the middle: one tap hides or shows the bars, two zoom in there or back out.
function tap(x, y, t) {
  const W = stage.clientWidth;
  if (x < W * .27) return step(-1);
  if (x > W * .73) return step(1);
  if (tapTimer && lastTap && Math.hypot(x - lastTap[0], y - lastTap[1]) < 45) {
    clearTimeout(tapTimer); tapTimer = null; spread.classList.add('slide');
    if (z > 1.01) fit(); else zoomAt(2.5, x, y);
    info(); return;
  }
  lastTap = [x, y]; clearTimeout(tapTimer);
  tapTimer = setTimeout(() => { tapTimer = null; $('reader').classList.toggle('bare'); requestAnimationFrame(() => { fit(); info(); }); }, 270);
}
let wheelAt = 0, wheelSum = 0, wheelDone = false;
stage.addEventListener('wheel', e => {
  e.preventDefault();
  const [x, y] = local(e);
  if (e.ctrlKey) { zoomAt(z * Math.pow(1.0025, -e.deltaY), x, y); if (z < 1.01) fit(); return; }   // also a pinch on the touchpad
  if (z > 1.01) { const [nx, ny] = clamp(tx - e.deltaX, ty - e.deltaY); move(nx, ny); return; }
  const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY, notch = Math.abs(d) >= 90 && d % 1 === 0 && !e.deltaX;
  if (e.timeStamp - wheelAt > 170) { wheelSum = 0; wheelDone = false; }
  wheelAt = e.timeStamp; if (wheelDone && !notch) return;              // one touchpad swipe turns one page, however long it glides
  wheelSum += d; if (Math.abs(wheelSum) < 40) return;
  step(wheelSum > 0 ? 1 : -1); wheelSum = 0; wheelDone = !notch;
}, { passive: false });
for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, e => e.preventDefault());
new ResizeObserver(() => { if (bk) { fit(); if (pagesAt(shown[0]).length !== shown.length) go(shown[0]); } }).observe(stage);

addEventListener('keydown', e => {
  if (!bk || dlg.open || $('reader').hidden) return;
  const k = e.key, ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && k.toLowerCase() === 'f') { e.preventDefault(); return openSide('search'); }
  if (k === 'Escape') { if (!$('side').hidden) closeSide(); else if ($('reader').classList.contains('bare')) { $('reader').classList.remove('bare'); fit(); } else leave(); return; }
  if (!$('side').hidden || e.altKey) return;
  if (ctrl) { if ('+-0'.includes(k)) { e.preventDefault(); k === '0' ? fit() : zoomStep(k === '+' ? 1 : -1); info(); } return; }
  const pan = (dx, dy) => { const [x, y] = clamp(tx + dx, ty + dy); move(x, y); };
  const keys = { ArrowRight: () => step(1), ArrowLeft: () => step(-1), PageDown: () => step(1), PageUp: () => step(-1), ' ': () => step(e.shiftKey ? -1 : 1),
    ArrowDown: () => z > 1.01 && ty > stage.clientHeight - h * z + 1 ? pan(0, -90) : step(1), ArrowUp: () => z > 1.01 && ty < -1 ? pan(0, 90) : step(-1),
    Home: () => go(1), End: () => go(bk.pages), '+': () => zoomStep(1), '-': () => zoomStep(-1), 0: () => { fit(); info(); },
    i: () => openSide('index'), m: () => openSide('marks'), b: mark, d: toggleSpread, h: () => { $('reader').classList.toggle('bare'); fit(); } };
  const f = keys[k.length === 1 ? k.toLowerCase() : k] || (/^[1-9]$/.test(k) && (() => openSide('index', k)));
  if (f) { e.preventDefault(); f(); }
});

// ---------- bookmarks, spread ----------
function mark() { const on = shown.filter(p => marks.includes(p)); marks = on.length ? marks.filter(p => !on.includes(p)) : [...marks, shown[0]].sort((a, b) => a - b); info(); save(); if (!$('side').hidden) fill(); }
function toggleSpread() { if (bk.wide) return; one = !one; localStorage.setItem('one', one ? '1' : ''); go(shown[0]); }
$('backBtn').onclick = leave; $('indexBtn').onclick = () => openSide('index'); $('findBtn').onclick = () => openSide('search'); $('markBtn').onclick = mark; $('spreadBtn').onclick = toggleSpread;

// ---------- index, bookmarks, search ----------
function openSide(t, text = '') { tab = t; $('side').hidden = $('dim').hidden = false; $('sideInput').value = text; fill(); if (t === 'search' || text) $('sideInput').focus(); }
function closeSide() { $('side').hidden = $('dim').hidden = true; document.activeElement?.blur?.(); }
const row = (title, sub, page, here, subPage) => {
  const s = subPage ? el('u', { textContent: sub, onclick: e => { e.stopPropagation(); closeSide(); go(subPage); } }) : sub ? document.createTextNode(sub) : null;
  return el('button', { className: 'row' + (here ? ' here' : ''), onclick: () => { closeSide(); go(page); } }, el('span', {}, el('b', { textContent: title }), s && el('small', {}, s)), el('i', { textContent: (here ? '• ' : '') + label(page) }));
};
let filling = 0;
async function fill() {
  for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.tab === tab);
  const list = $('sideList'), input = $('sideInput'), mine = ++filling;
  input.placeholder = tab === 'search' ? 'Cerca nel libro' : 'Numero di pagina'; input.inputMode = tab === 'search' ? 'search' : 'text'; $('sideGo').textContent = tab === 'search' ? 'Cerca' : 'Vai';
  $('sideForm').hidden = tab === 'marks'; info();
  if (tab === 'index') {
    const rows = [{ title: 'Copertina', page: 1 }, ...(bk.toc > 1 ? [{ title: 'Indice del libro', page: bk.toc }] : []), ...bk.chapters.map(c => ({ title: c.title, page: c.page, ex: c.ex }))];
    const now = rows.filter(r => r.page <= shown.at(-1)).at(-1);
    list.replaceChildren(...rows.map(r => row(r.title, r.ex ? `Esercizi da pagina ${label(r.ex)}` : '', r.page, r === now, r.ex)),
      ...(bk.chapters.length ? [] : [el('p', { textContent: 'Nel testo di questo libro non ho trovato i capitoli. Usa il numero di pagina o la ricerca.' })]));
    list.querySelector('.here')?.scrollIntoView({ block: 'center' });
  } else if (tab === 'marks') {
    list.replaceChildren(...(marks.length ? marks.map(p => { const c = bk.chapters.filter(c => c.page <= p).at(-1); return row(p === 1 ? 'Copertina' : `Pagina ${label(p)}`, c?.title || '', p, shown.includes(p)); }) : [el('p', { textContent: 'Nessun segnalibro. Aggiungine uno con il nastro in alto a destra o con il tasto B.' })]));
  } else {
    const q = input.value.trim();
    if (q.length < 2) return list.replaceChildren();
    texts ??= await store.texts(bk); if (mine !== filling) return;
    if (!Object.keys(texts).length) return list.replaceChildren(el('p', { textContent: 'Di questo libro non c\'è il testo, quindi non si può cercare.' }));
    const low = q.toLowerCase(), out = [];
    for (let p = 1; p <= bk.pages && out.length < 300; p++) {
      const t = texts[p]; if (!t) continue; const i = t.toLowerCase().indexOf(low); if (i < 0) continue;
      out.push(row(`Pagina ${label(p)}`, (i > 30 ? '...' : '') + t.slice(Math.max(0, i - 30), i + 90).replace(/\s+/g, ' '), p, false));
    }
    list.replaceChildren(...(out.length ? out : [el('p', { textContent: `"${q}" non c'è in nessuna pagina.` })]));
  }
}
for (const b of $('tabs').children) b.onclick = () => { $('sideInput').value = ''; tab = b.dataset.tab; fill(); if (tab === 'search') $('sideInput').focus(); };
let typing; $('sideInput').oninput = () => { if (tab === 'search') { clearTimeout(typing); typing = setTimeout(fill, 250); } };
$('sideForm').onsubmit = e => {
  e.preventDefault();
  if (tab === 'search') return fill();
  const v = $('sideInput').value.trim().toLowerCase(), p = bk.labels.findIndex((l, i) => label(i + 1).toLowerCase() === v || l.toLowerCase() === v) + 1;
  if (p) { closeSide(); go(p); } else toast(`Questo libro non ha una pagina "${v}". Va da ${label(2)} a ${label(bk.pages)}.`);
};
$('closeSide').onclick = $('dim').onclick = closeSide;
addEventListener('pagehide', () => { if (bk) store.savePlace(bk.id, shown[0], marks); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
start().catch(e => { show('gate'); $('gate').replaceChildren(el('p', { textContent: e.message })); });
