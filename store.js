// Your books on this phone or tablet. They come from your PC in .library files that only this device can open.
const subtle = crypto.subtle;
const EC = { name: 'ECDH', namedCurve: 'P-256' };
const enc = s => new TextEncoder().encode(s), dec = b => new TextDecoder().decode(b);
const b64 = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const letters = (bytes, n) => [...new Uint8Array(bytes)].slice(0, n).map(b => '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[b % 32]).join('');
const sha = s => subtle.digest('SHA-256', typeof s === 'string' ? enc(s) : s);

// ---------- storage ----------
let dbp;
const db = () => dbp ??= new Promise((ok, no) => {
  const r = indexedDB.open('ebook-library', 1);
  r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('kv'); d.createObjectStore('books', { keyPath: 'id' }); d.createObjectStore('pages'); d.createObjectStore('texts'); d.createObjectStore('places'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(new Error('Questo browser non permette di salvare i libri. Non usare la navigazione privata.'));
});
async function tx(stores, mode, fn) {
  const t = (await db()).transaction(stores, mode), r = fn(...[stores].flat().map(s => t.objectStore(s)));
  return new Promise((ok, no) => { t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error?.name === 'QuotaExceededError' ? new Error('Non c\'è abbastanza spazio su questo dispositivo.') : t.error); });
}
const get = (s, k) => tx(s, 'readonly', o => o.get(k));
const put = (s, v, k) => tx(s, 'readwrite', o => k === undefined ? o.put(v) : o.put(v, k));
export const keep = () => navigator.storage?.persist?.().catch(() => false);

// ---------- this device ----------
export function label() {
  const ua = navigator.userAgent;
  return /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Telefono Android' : 'Tablet Android') : /Windows/.test(ua) ? 'PC Windows' : /Macintosh/.test(ua) ? 'Mac' : 'Dispositivo';
}
async function device() {
  let d = await get('kv', 'device');
  if (d) return d;
  const pair = await subtle.generateKey(EC, false, ['deriveBits']), pub = await subtle.exportKey('raw', pair.publicKey);
  d = { id: letters(await sha(pub), 10), pub: b64(pub), priv: pair.privateKey, label: label() };
  await put('kv', d, 'device');
  return d;
}
// What the PC needs to send books to this device: its name and its public key, with a check against typos.
export async function code() {
  const d = await device(), body = `${b64(enc(d.label))}.${d.pub}`;
  return `EBL1.${body}.${letters(await sha(body), 4)}`;
}

// ---------- .library files ----------
async function unlockFor(box) {
  const d = await device(), mine = box[d.id];
  if (!mine) throw new Error('Questo libro non è per questo dispositivo. Sul PC collega questo dispositivo (Il mio codice) e manda di nuovo il libro.');
  const bits = await subtle.deriveBits({ name: 'ECDH', public: await subtle.importKey('raw', un64(mine.epk), EC, false, []) }, d.priv, 256);
  const k = await subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  const key = await subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc('ebook-library device') }, k, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const raw = await subtle.decrypt({ name: 'AES-GCM', iv: un64(mine.iv) }, key, un64(mine.ct)).catch(() => { throw new Error('Il file è rovinato. Mandalo di nuovo dal PC.'); });
  return subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
}
const open = (key, iv, data) => subtle.decrypt({ name: 'AES-GCM', iv: typeof iv === 'string' ? un64(iv) : iv }, key, data);

export async function add(file, progress = () => { }) {
  const a = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (a.length < 16 || dec(a.subarray(0, 12)) !== 'EBOOKLIBRARY') throw new Error('Questo non è un libro di Ebook Library (.library).');
  const n = new DataView(a.buffer).getUint32(12); let at = 16 + n, head;
  try { head = JSON.parse(await file.slice(16, at).text()); } catch { throw new Error('Il file è incompleto. Mandalo di nuovo dal PC.'); }
  const key = await unlockFor(head.boxes);
  const meta = JSON.parse(dec(await open(key, head.meta.iv, un64(head.meta.ct))));
  const need = head.pages.reduce((s, p) => s + p[0], 0) + (head.text?.[0] || 0);
  if (at + need > file.size) throw new Error('Il file è incompleto. Mandalo di nuovo dal PC.');
  const room = await navigator.storage?.estimate?.().catch(() => null);
  if (room?.quota && room.quota - room.usage < need * 1.1) throw new Error(`Servono ${Math.ceil(need / 1048576)} MB liberi su questo dispositivo.`);
  await remove(meta.id, true);
  for (let i = 0; i < head.pages.length; i += 20) {                   // a few pages at a time: big books stay light on memory
    const batch = [];
    for (let j = i; j < Math.min(head.pages.length, i + 20); j++) { const [len, iv] = head.pages[j]; batch.push([j + 1, { iv, data: await file.slice(at, at + len).arrayBuffer() }]); at += len; }
    await tx('pages', 'readwrite', s => { for (const [p, v] of batch) s.put(v, [meta.id, p]); });
    progress(Math.min(head.pages.length, i + 20), head.pages.length);
  }
  if (head.text) await put('texts', { iv: head.text[1], data: await file.slice(at, at + head.text[0]).arrayBuffer() }, meta.id);
  await put('books', { ...meta, key, hasText: !!head.text, added: Date.now() });
  if (!await get('places', meta.id)) await put('places', { page: meta.page || 1, marks: meta.marks || [], at: Date.now() }, meta.id);
  return meta;
}
export async function remove(id, keepPlace) {
  await tx(['pages', 'texts', 'books'], 'readwrite', (p, t, b) => { p.delete(IDBKeyRange.bound([id, 0], [id, Infinity])); t.delete(id); b.delete(id); });
  if (!keepPlace) await tx('places', 'readwrite', s => s.delete(id));
  covers.delete(id);
}

// ---------- reading ----------
export const books = async () => (await tx('books', 'readonly', s => s.getAll())).map(b => b);
export const book = id => get('books', id);
export const place = async id => await get('places', id) || { page: 1, marks: [] };
export const savePlace = (id, page, marks) => put('places', { page, marks, at: Date.now() }, id);
export async function page(b, n) {                                     // a page as a picture, ready for <img>
  const p = await get('pages', [b.id, n]);
  if (!p) throw new Error(`Manca la pagina ${n}. Manda di nuovo il libro dal PC.`);
  return URL.createObjectURL(new Blob([await open(b.key, p.iv, p.data)], { type: 'image/jpeg' }));
}
const covers = new Map();
export async function cover(b) { if (!covers.has(b.id)) covers.set(b.id, await page(b, 1).catch(() => null)); return covers.get(b.id); }
export async function texts(b) {
  const t = b.hasText && await get('texts', b.id); if (!t) return {};
  const parts = dec(await open(b.key, t.iv, t.data)).split(/^===== page_(\d+)\.png =====\r?$/m), out = {};
  for (let i = 1; i < parts.length - 1; i += 2) out[+parts[i]] = parts[i + 1].trim();
  return out;
}
