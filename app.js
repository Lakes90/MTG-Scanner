/* MTG Kartenscanner – v1.2.0
   Kamera -> Texterkennung (Tesseract.js) -> Scryfall-Suche -> lokale Sammlung */
{
const API = 'https://api.scryfall.com';
const STORE = 'mtg-collection-v1';
const $ = s => document.querySelector(s);
const eur = n => (n == null || isNaN(n)) ? '–' : Number(n).toLocaleString('de-DE', {style: 'currency', currency: 'EUR'});
const CONDS = ['NM – Near Mint', 'EX – Excellent', 'GD – Good', 'LP – Light Played', 'PL – Played', 'PO – Poor'];

// Element-Baukasten: h('div', {class:'x', onclick:fn}, 'Text', kindElement …) – Texte werden nie als HTML interpretiert
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

/* ---------- Speicher ---------- */
let coll = [];
try { coll = JSON.parse(localStorage.getItem(STORE) || '[]'); } catch { coll = []; }
const save = () => {
  try { localStorage.setItem(STORE, JSON.stringify(coll)); } catch { toast('Speichern fehlgeschlagen – Speicher voll?'); }
  renderColl();
};
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});

/* ---------- UI-Helfer ---------- */
let toastT;
function toast(msg, ms = 2600) {
  const t = $('#toast'); t.replaceChildren(...[].concat(msg)); t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}
const status = msg => { $('#status').textContent = msg; };

document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x.id === 'tab-' + b.dataset.tab));
  if (b.dataset.tab === 'scan') startCam(); else stopCam();
}));

/* ---------- Scryfall (max. ~10 Anfragen/s) ---------- */
let lastCall = 0;
async function sf(path, body) {
  const wait = 110 - (Date.now() - lastCall);
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  lastCall = Date.now();
  const opt = body ? {method: 'POST', headers: {Accept: 'application/json', 'Content-Type': 'application/json'}, body: JSON.stringify(body)}
                   : {headers: {Accept: 'application/json'}};
  let r;
  try { r = await fetch(path.startsWith('http') ? path : API + path, opt); }
  catch { await new Promise(res => setTimeout(res, 900)); r = await fetch(path.startsWith('http') ? path : API + path, opt).catch(() => null); }
  if (r?.status === 429) { await new Promise(res => setTimeout(res, 1200)); r = await fetch(path.startsWith('http') ? path : API + path, opt).catch(() => null); }
  if (!r) { const e = new Error('Scryfall nicht erreichbar'); e.status = 0; throw e; }
  const j = await r.json().catch(() => null);
  if (!r.ok) { const e = new Error(j?.details || ('HTTP ' + r.status)); e.status = r.status; throw e; }
  return j;
}
async function lookup(text) {
  const q = text.replace(/[^\p{L}\p{N}' ,\-]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (q.length < 3) return null;
  // Kurze Störwörter am Rand (Reste von Rahmen/Manasymbolen) als zweite Variante weglassen
  const w = q.split(' '); let a = 0, b = w.length;
  while (a < b && w[a].length < 3) a++;
  while (b > a && w[b - 1].length < 3) b--;
  const qs = [...new Set([q, w.slice(a, b).join(' ')])].filter(x => x.length >= 3);
  for (const x of qs) { try { return await sf('/cards/named?fuzzy=' + encodeURIComponent(x)); } catch {} }
  // Fallback: auch nicht-englische Kartennamen (z. B. deutsche Drucke) durchsuchen
  for (const x of qs.reverse()) {
    try { const r = await sf('/cards/search?include_multilingual=true&q=' + encodeURIComponent(`${x} (lang:de or lang:en)`)); if (r.data?.[0]) return r.data[0]; } catch {}
  }
  return null;
}
async function printingsOf(card) {
  const q = `oracleid:${card.oracle_id} (lang:en or lang:de)`;
  let url = '/cards/search?unique=prints&order=released&include_multilingual=true&q=' + encodeURIComponent(q);
  const out = [];
  try {
    while (url && out.length < 300) { const r = await sf(url); out.push(...r.data); url = r.has_more ? r.next_page : null; }
  } catch {}
  return out.length ? out : [card];
}
const img = (c, size = 'normal') => c.image_uris?.[size] || c.card_faces?.[0]?.image_uris?.[size] || '';
const priceOf = (c, foil) => {
  const p = c.prices || {};
  const v = foil ? (p.eur_foil ?? p.eur) : (p.eur ?? p.eur_foil);
  return v != null ? parseFloat(v) : null;
};
const slim = c => ({
  id: c.id, oracle_id: c.oracle_id, name: c.name, printed_name: c.printed_name || '',
  set: c.set, set_name: c.set_name, cn: c.collector_number, lang: c.lang, rarity: c.rarity,
  img: img(c, 'normal'), thumb: img(c, 'small'), uri: c.scryfall_uri, prices: c.prices || {}
});

/* ---------- Kartennamen-Katalog: lokaler, fehlertoleranter Abgleich ----------
   Alle ~35 000 englischen Kartennamen werden einmal geladen (ca. 0,7 MB, 7 Tage gecacht).
   Ein erkannter Text wie „Llanowar Elvcs ®@“ wird dann gegen die Liste verglichen –
   Lesefehler und Müll von Manasymbolen fallen so kaum noch ins Gewicht. */
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/ß/g, 'ss').replace(/['’`´]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
let cat = null, catP = null;
function loadCatalog() {
  if (cat) return Promise.resolve(cat);
  if (!catP) catP = (async () => {
    const url = API + '/catalog/card-names';
    const cache = 'caches' in self ? await caches.open('mtg-data').catch(() => null) : null;
    const hit = cache ? await cache.match(url).catch(() => null) : null;
    const age = Date.now() - Number(localStorage.getItem('mtg-names-ts') || 0);
    let names = null;
    if (hit && age < 7 * 864e5) names = (await hit.clone().json().catch(() => null))?.data;
    if (!names) {
      try {
        const r = await fetch(url, {headers: {Accept: 'application/json'}});
        if (!r.ok) throw new Error('HTTP ' + r.status);
        if (cache) await cache.put(url, r.clone()).catch(() => {});
        names = (await r.json()).data;
        localStorage.setItem('mtg-names-ts', String(Date.now()));
      } catch { if (hit) names = (await hit.json().catch(() => null))?.data; }
    }
    if (!names?.length) throw new Error('Kartenliste nicht verfügbar');
    const keys = [], full = [], byLen = [];
    const add = (k, n) => { if (k.length < 3) return; (byLen[k.length] ||= []).push(keys.length); keys.push(k); full.push(n); };
    for (const n of names) add(fold(n), n);
    const known = new Set(keys); // Rückseiten nur, wenn es keine eigene Karte gleichen Namens gibt
    for (const n of names) if (n.includes(' // ')) for (const f of n.split(' // ')) if (!known.has(fold(f))) add(fold(f), n);
    return (cat = {keys, full, byLen});
  })().catch(e => { catP = null; throw e; });
  return catP;
}
// Levenshtein-Abstand mit Abbruch, sobald er größer als max wird
const levA = new Int32Array(256), levB = new Int32Array(256);
function lev(a, b, max) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > max || n > 250) return max + 1;
  let prev = levA, curr = levB;
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i; let rowMin = i; const ai = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      let v = prev[j - 1] + (ai === b.charCodeAt(j - 1) ? 0 : 1);
      if (prev[j] + 1 < v) v = prev[j] + 1;
      if (curr[j - 1] + 1 < v) v = curr[j - 1] + 1;
      curr[j] = v; if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    const t = prev; prev = curr; curr = t;
  }
  return prev[n];
}
// Bester Kartenname zum erkannten Text. Prüft auch Teilstücke (Müll vorne/hinten wird ignoriert).
function matchName(text) {
  if (!cat) return null;
  const toks = fold(text).split(' ').filter(Boolean);
  const total = toks.join(' ').length;
  if (total < 3) return null;
  const content = (from, to) => toks.filter((t, x) => x >= from && x < to || t.length >= 3).join(' ').length;
  let best = null;
  for (let i = 0; i < Math.min(3, toks.length); i++) for (let j = toks.length; j > i; j--) {
    const q = toks.slice(i, j).join(' ');
    if (q.length < 3) continue;
    const max = Math.max(1, Math.floor(q.length * 0.34));
    for (let L = q.length - max; L <= q.length + max; L++) for (const k of cat.byLen[L] || []) {
      const d = lev(q, cat.keys[k], max);
      if (d > max) continue;
      const score = 1 - d / Math.max(q.length, L);
      const rank = score * (0.8 + 0.2 * q.length / total);
      if (!best || rank > best.rank) best = {name: cat.full[k], score, rank, q, len: q.length, cov: q.length / content(i, j)};
    }
  }
  return best;
}
// Wie sicher ist ein Treffer? (kurze Namen brauchen exakte Übereinstimmung)
const strong = m => m && m.cov >= 0.72 && (m.len >= 6 ? m.score >= 0.86 : m.score === 1 && m.len >= 3);
const weak = m => m && m.cov >= 0.6 && (m.len >= 6 ? m.score >= 0.78 : m.len >= 4 && m.score >= 0.75);
// Taugt ein gelesener Text für die Scryfall-Suche? (sonst liefert die unscharfe Suche Zufallstreffer)
const plausible = x => x.conf >= 45 && /[a-z]{4}/.test(fold(x.text));

/* ---------- Kamera ---------- */
const video = $('#video');
let stream = null, track = null, torchOn = false;
async function startCam() {
  if (!navigator.mediaDevices?.getUserMedia) { $('#camHint').textContent = 'Live-Kamera nicht verfügbar – nutze „Foto wählen“.'; return; }
  if (stream) return;
  try {
    stream = await navigator.mediaDevices.getUserMedia({audio: false, video: {facingMode: {ideal: 'environment'}, width: {ideal: 1920}, height: {ideal: 1440}}});
    video.srcObject = stream; await video.play().catch(() => {});
    track = stream.getVideoTracks()[0];
    try { await track.applyConstraints({advanced: [{focusMode: 'continuous'}]}); } catch {}
    const caps = track.getCapabilities?.() || {};
    $('#btnTorch').hidden = !caps.torch;
    // Zoom: Karte etwas weiter weg halten → Handy kann scharf stellen
    if (caps.zoom && caps.zoom.max > caps.zoom.min) {
      const z = $('#zoomIn'), saved = parseFloat(localStorage.getItem('mtg-zoom'));
      Object.assign(z, {min: caps.zoom.min, max: Math.min(caps.zoom.max, 5), step: caps.zoom.step || 0.1});
      z.value = isNaN(saved) ? Math.min(Math.max(1.5, caps.zoom.min), caps.zoom.max) : saved;
      $('#zoomBox').hidden = false;
      setZoom(+z.value);
    }
    $('#camHint').textContent = '';
    runAuto();
  } catch {
    stream = null;
    $('#camHint').textContent = 'Kein Kamerazugriff – Berechtigung erlauben oder „Foto wählen“ nutzen.';
  }
}
function stopCam() { stream?.getTracks().forEach(t => t.stop()); stream = null; track = null; torchOn = false; }
const setZoom = z => track?.applyConstraints({advanced: [{zoom: z}]}).catch(() => {});
$('#zoomIn').addEventListener('input', e => { setZoom(+e.target.value); localStorage.setItem('mtg-zoom', e.target.value); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopCam(); else if ($('#tab-scan').classList.contains('on')) startCam();
});
$('#btnTorch').addEventListener('click', async () => {
  torchOn = !torchOn;
  try { await track.applyConstraints({advanced: [{torch: torchOn}]}); } catch { toast('Licht nicht steuerbar'); }
});
// Tippen aufs Bild: Fokus neu auslösen (wo unterstützt)
$('#cam').addEventListener('click', async () => {
  if (!track) return;
  try { await track.applyConstraints({advanced: [{focusMode: 'single-shot'}]}); await track.applyConstraints({advanced: [{focusMode: 'continuous'}]}); } catch {}
});

/* ---------- Bildaufbereitung ---------- */
// Lage des Namensbalkens im Videobild (object-fit: cover beachten). off verschiebt senkrecht (in Balkenhöhen).
function barRect(off = 0) {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw) return null;
  const vr = video.getBoundingClientRect(), br = $('.namebar').getBoundingClientRect();
  const s = Math.max(vr.width / vw, vr.height / vh);
  const ox = (vr.width - vw * s) / 2, oy = (vr.height - vh * s) / 2;
  const padY = br.height * 0.6, padX = br.width * 0.02;
  return {
    x: (br.left - vr.left - ox - padX) / s, y: (br.top - vr.top - oy - padY + off * br.height) / s,
    w: (br.width + 2 * padX) / s, h: (br.height + 2 * padY) / s
  };
}
// Zusammenhängende Flächen einer Maske finden und die Schriftzeile heraussuchen
function lineInfo(mask, w, hh) {
  const lab = new Int32Array(w * hh), comps = [], stack = new Int32Array(w * hh);
  for (let s = 0; s < w * hh; s++) {
    if (!mask[s] || lab[s]) continue;
    const id = comps.length + 1; let sp = 0, x0 = w, x1 = 0, y0 = hh, y1 = 0, area = 0;
    stack[sp++] = s; lab[s] = id;
    while (sp) {
      const i = stack[--sp], x = i % w, y = (i - x) / w; area++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= hh) continue;
        const j = ny * w + nx;
        if (mask[j] && !lab[j]) { lab[j] = id; stack[sp++] = j; }
      }
    }
    comps.push({x0, x1, y0, y1, w: x1 - x0 + 1, h: y1 - y0 + 1, area});
  }
  // Buchstabenähnlich: passende Höhe, berührt nicht Ober-/Unterkante, nicht extrem breit
  let let_ = comps.filter(c => c.h >= 0.07 * hh && c.h <= 0.5 * hh && c.y0 > 0 && c.y1 < hh - 1 && c.w <= 8 * c.h && c.area >= c.h);
  if (!let_.length) return {score: 0};
  const med = a => a.slice().sort((p, q) => p - q)[a.length >> 1];
  const mh = med(let_.map(c => c.h)), mc = med(let_.map(c => (c.y0 + c.y1) / 2));
  let_ = let_.filter(c => Math.abs((c.y0 + c.y1) / 2 - mc) < 0.5 * mh && c.h >= 0.5 * mh && c.h <= 1.7 * mh);
  if (!let_.length) return {score: 0};
  const y0 = Math.max(0, Math.round(Math.min(...let_.map(c => c.y0)) - 0.35 * mh));
  const y1 = Math.min(hh - 1, Math.round(Math.max(...let_.map(c => c.y1)) + 0.35 * mh));
  const x0 = Math.max(0, Math.round(Math.min(...let_.map(c => c.x0)) - mh));
  const x1 = Math.min(w - 1, Math.round(Math.max(...let_.map(c => c.x1)) + mh));
  const keep = new Uint8Array(comps.length + 1);
  comps.forEach((c, i) => { if (c.y0 >= y0 && c.y1 <= y1 && c.x0 >= x0 && c.x1 <= x1 && c.h <= 1.7 * mh && c.area >= 3) keep[i + 1] = 1; });
  return {score: let_.length, lab, keep, x0, x1, y0, y1, mh};
}
// Ausschnitt des Namensbalkens → saubere Schriftzeile (schwarz auf weiß), oder null wenn keine Schrift zu sehen ist.
// Gleicht Lichtverlauf aus, erkennt helle Schrift auf dunklem Grund selbst und entfernt Rahmenlinien/Kanten.
function prepLine(src, r, mode = 'gray', targetH = 200) {
  const scale = Math.min(6, Math.max(0.25, targetH / r.h));
  const w = Math.max(16, Math.round(r.w * scale)), hh = Math.max(16, Math.round(r.h * scale)), n = w * hh;
  const c = document.createElement('canvas'); c.width = w; c.height = hh;
  const g = c.getContext('2d', {willReadFrequently: true});
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, w, hh);
  const p = g.getImageData(0, 0, w, hh).data, gray = new Float32Array(n);
  for (let i = 0; i < n; i++) gray[i] = 0.299 * p[4 * i] + 0.587 * p[4 * i + 1] + 0.114 * p[4 * i + 2];
  const W1 = w + 1, I = new Float64Array(W1 * (hh + 1));
  for (let y = 0; y < hh; y++) { let row = 0; for (let x = 0; x < w; x++) { row += gray[y * w + x]; I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + row; } }
  const rad = Math.max(6, Math.round(hh * 0.25)), T = 0.15;
  const mean = new Float32Array(n), dk = new Uint8Array(n), bt = new Uint8Array(n);
  for (let y = 0; y < hh; y++) {
    const y0 = Math.max(0, y - rad), y1 = Math.min(hh, y + rad + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - rad), x1 = Math.min(w, x + rad + 1), i = y * w + x;
      const m = (I[y1 * W1 + x1] - I[y0 * W1 + x1] - I[y1 * W1 + x0] + I[y0 * W1 + x0]) / ((x1 - x0) * (y1 - y0));
      mean[i] = m; dk[i] = gray[i] < m * (1 - T) ? 1 : 0; bt[i] = 255 - gray[i] < (255 - m) * (1 - T) ? 1 : 0;
    }
  }
  const A = lineInfo(dk, w, hh), B = lineInfo(bt, w, hh);
  const inv = B.score > A.score, L = inv ? B : A;
  if (L.score < 2) return null;
  const P = Math.round(L.mh * 0.8), ow = L.x1 - L.x0 + 1, oh = L.y1 - L.y0 + 1;
  const o = document.createElement('canvas'); o.width = ow + 2 * P; o.height = oh + 2 * P;
  const og = o.getContext('2d', {willReadFrequently: true});
  og.fillStyle = '#fff'; og.fillRect(0, 0, o.width, o.height);
  const od = og.getImageData(P, P, ow, oh), q = od.data;
  const near = (x, y) => { // Pixel gehört zu (oder liegt direkt neben) einem behaltenen Zeichen
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < hh && L.keep[L.lab[ny * w + nx]]) return true;
    }
    return false;
  };
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    const sx = x + L.x0, sy = y + L.y0, i = sy * w + sx;
    let v = 255;
    if (mode === 'bin') v = L.keep[L.lab[i]] ? 0 : 255;
    else if (near(sx, sy)) {
      const gg = inv ? 255 - gray[i] : gray[i], mm = inv ? 255 - mean[i] : mean[i];
      v = Math.max(0, Math.min(255, ((gg / Math.max(1, mm)) - 0.5) / 0.45 * 255));
    }
    const k = 4 * (y * ow + x); q[k] = q[k + 1] = q[k + 2] = v; q[k + 3] = 255;
  }
  og.putImageData(od, P, P);
  return o;
}
// Kleine Vorschau: „das sieht die Erkennung“
function peek(c) {
  const pc = $('#peek'), g = pc.getContext('2d');
  pc.width = c.width; pc.height = c.height; g.drawImage(c, 0, 0); pc.hidden = false;
}

/* ---------- Texterkennung ---------- */
const WHITELIST = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzÄÖÜäöüßéèêáàâíóöúûç',- ";
let worker = null, workerP = null, psm = null;
function getWorker() {
  if (worker) return Promise.resolve(worker);
  if (!workerP) workerP = (async () => {
    status('Texterkennung wird geladen (nur beim ersten Mal, ca. 10 MB) …');
    const w = await Tesseract.createWorker('eng+deu', 1, {
      logger: m => { if (m.status === 'loading language traineddata' && m.progress) status(`Sprachdaten laden … ${Math.round(m.progress * 100)} %`); }
    });
    await w.setParameters({tessedit_char_whitelist: WHITELIST, preserve_interword_spaces: '1', user_defined_dpi: '300'});
    worker = w; return w;
  })().catch(e => { workerP = null; throw e; });
  return workerP;
}
async function ocr(canvas, mode = '7') {
  const w = await getWorker();
  if (psm !== mode) { await w.setParameters({tessedit_pageseg_mode: mode}); psm = mode; }
  const {data} = await w.recognize(canvas);
  return data;
}
const cleanLine = s => String(s || '').replace(/[|_~{}\[\]<>@#$%^*=+\\"“”]/g, ' ').replace(/\s+/g, ' ').trim();

// Einen Ausschnitt lesen und mit der Kartenliste abgleichen
async function readRect(src, r, mode = 'gray', targetH = 200) {
  const c = prepLine(src, r, mode, targetH);
  if (!c) return {text: '', conf: 0, match: null};
  peek(c);
  const d = await ocr(c, '7');
  const text = cleanLine(d.text);
  return {text, conf: d.confidence, match: matchName(text)};
}
// Standbild des Videos (damit alle Versuche dasselbe Bild nutzen)
function snapshot() {
  const c = document.createElement('canvas');
  c.width = video.videoWidth; c.height = video.videoHeight;
  c.getContext('2d').drawImage(video, 0, 0); return c;
}
const cardOf = async m => sf('/cards/named?exact=' + encodeURIComponent(m.name)).catch(() => lookup(m.name));

/* ---------- Automatischer Scan ---------- */
let busy = false, autoRun = false, autoOn = localStorage.getItem('mtg-auto') !== '0';
let recent = [], blockName = null, blockUntil = 0, lastLookup = 0;
const setBusy = v => { busy = v; $('#btnScan').disabled = v; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const scanVisible = () => $('#tab-scan').classList.contains('on') && !document.hidden;
$('#autoIn').checked = autoOn;
$('#autoIn').addEventListener('change', e => {
  autoOn = e.target.checked; localStorage.setItem('mtg-auto', autoOn ? '1' : '0');
  if (autoOn) runAuto(); else status('Automatik aus – Karte ausrichten und „Karte scannen“ tippen.');
});
async function runAuto() {
  if (autoRun) return;
  autoRun = true;
  const offs = [0, -0.3, 0.3];
  let k = 0;
  try {
    await Promise.all([getWorker(), loadCatalog().catch(() => {})]);
    if (autoOn && stream && !cur) status('Automatik an: Kartennamen in den gelben Balken halten …');
    while (autoOn && stream && scanVisible() && !cur) {
      if (busy || !video.videoWidth) { await sleep(300); continue; }
      const t0 = performance.now();
      const r = barRect(offs[k++ % offs.length]);
      const res = await readRect(video, r);
      if (cur || busy || !autoOn) break;
      await autoDecide(res);
      await sleep(Math.max(120, 450 - (performance.now() - t0)));
    }
  } catch (e) { status('Texterkennung nicht verfügbar – Internet prüfen.'); }
  autoRun = false;
}
async function autoDecide({text, conf, match}) {
  const name = strong(match) ? match.name : null;
  recent = [...recent.slice(-3), {name, text: fold(text), conf}];
  // Gerade bearbeitete Karte erst wieder erkennen, wenn der Balken kurz leer war,
  // eine andere Karte auftaucht oder 12 s vergangen sind
  if (blockName) {
    const empty = recent.slice(-2).length === 2 && recent.slice(-2).every(x => x.text.length < 3);
    if (empty || (name && name !== blockName) || Date.now() > blockUntil) blockName = null;
    else { status(`Nächste Karte bitte … (zuletzt: ${blockName})`); return; }
  }
  if (name) {
    const votes = recent.filter(x => x.name === name).length;
    // Steckt der Name in einem anderen gerade erkannten Namen („Apocalypse“ ⊂ „Sheoldred, the Apocalypse“)? → abwarten
    const longer = recent.some(x => x.name && x.name !== name && fold(x.name).includes(fold(name)));
    if (!longer && (votes >= 2 || (match.score >= 0.95 && match.len >= 8 && match.cov >= 0.9))) return accept(match);
    status(`Erkenne … „${text}“`);
    return;
  }
  status(text.length >= 3 ? `Lese: „${text}“` : 'Kartennamen in den gelben Balken halten …');
  // Kein englischer Name? Vielleicht deutsch: gleichen Text zweimal sauber gelesen → Scryfall fragen
  const prev = recent[recent.length - 2];
  if (conf >= 50 && fold(text).length >= 5 && prev && lev(prev.text, fold(text), 2) <= 2 && Date.now() - lastLookup > 2500) {
    lastLookup = Date.now();
    const c = await lookup(text);
    if (c && !cur && autoOn) found(c, text);
  }
}
async function accept(match) {
  setBusy(true);
  try {
    const c = await cardOf(match);
    if (c && !cur) found(c, match.q);
  } finally { setBusy(false); }
}
function found(card, hint) {
  recent = [];
  if (navigator.vibrate) navigator.vibrate(40);
  showResult(card, hint);
}

/* ---------- Manueller Scan (Knopf) ---------- */
$('#btnScan').addEventListener('click', async () => {
  if (busy) return;
  if (!stream) { $('#photoIn').click(); return; }
  setBusy(true);
  try {
    await Promise.all([getWorker(), loadCatalog().catch(() => {})]);
    status('Lese Kartennamen …');
    const snap = snapshot();
    const s = snap.width / video.videoWidth;
    let best = null; const reads = [];
    for (const off of [0, -0.3, 0.3, -0.6, 0.6]) {
      const r = barRect(off); if (!r) throw new Error('Kein Kamerabild');
      const res = await readRect(snap, {x: r.x * s, y: r.y * s, w: r.w * s, h: r.h * s});
      if (res.text) reads.push(res);
      if (res.match && (!best || res.match.rank > best.rank)) best = res.match;
      if (strong(best) && best.score >= 0.9) break;
    }
    const texts = reads.filter(plausible).sort((a, b) => b.conf - a.conf).slice(0, 3).map(x => x.text);
    let card = strong(best) ? await cardOf(best) : null;
    if (!card && !strong(best)) card = await identify(texts);
    if (!card && weak(best)) card = await cardOf(best);
    const shown = texts[0] || reads[0]?.text;
    if (card) found(card, shown);
    else if (strong(best)) status(`Erkannt: „${best.name}“ – Scryfall gerade nicht erreichbar. Bitte gleich nochmal versuchen.`);
    else status(`Nicht gefunden${shown ? ` („${shown}“)` : ''}. Name in den Balken, ruhig halten, mehr Licht – oder Namen eintippen.`);
  } catch (e) { status('Fehler: ' + e.message); }
  setBusy(false);
});
// Rückfall über Scryfall (auch für deutsche Namen)
async function identify(texts) {
  for (const t of texts) {
    if (!t || t.length < 3) continue;
    status(`Erkannt: „${t}“ – suche Karte …`);
    const card = await lookup(t);
    if (card) return card;
  }
  return null;
}

// Foto aus Galerie/Kamera-App
$('#photoIn').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f || busy) return;
  setBusy(true);
  try {
    const bmp = await createImageBitmap(f, {imageOrientation: 'from-image'}).catch(async () => {
      const im = new Image(); im.src = URL.createObjectURL(f); await im.decode(); return im;
    });
    await Promise.all([getWorker(), loadCatalog().catch(() => {})]);
    status('Lese Foto …');
    const W = bmp.width, H = bmp.height;
    // Obere 45 % in überlappenden Streifen absuchen – der Namensbalken liegt bei einer
    // (halbwegs) formatfüllenden Karte dort. Streifen ohne Schriftzeile werden übersprungen.
    let best = null; const lines = [];
    for (let y = 0; y <= 0.45; y += 0.03) {
      const res = await readRect(bmp, {x: 0, y: H * y, w: W, h: H * 0.08}, 'gray', 120);
      if (res.text && plausible(res)) lines.push(res.text);
      if (res.match && (!best || res.match.rank > best.rank)) best = res.match;
      if (strong(best) && best.score >= 0.95) break;
    }
    let card = strong(best) ? await cardOf(best) : null;
    if (!card) card = await identify(lines.slice(0, 4));
    if (!card && weak(best)) card = await cardOf(best);
    if (card) found(card, lines.join(' '));
    else status('Keine Karte erkannt. Foto möglichst formatfüllend und gerade aufnehmen – oder Namen eintippen.');
  } catch (err) { status('Fehler: ' + err.message); }
  setBusy(false);
});

/* ---------- Manuelle Suche mit Vorschlägen ---------- */
let sugT;
$('#manualIn').addEventListener('input', e => {
  clearTimeout(sugT);
  const q = e.target.value.trim();
  if (q.length < 2) { $('#suggest').replaceChildren(); return; }
  sugT = setTimeout(async () => {
    try {
      const r = await sf('/cards/autocomplete?q=' + encodeURIComponent(q));
      $('#suggest').replaceChildren(...r.data.slice(0, 8).map(n => h('li', {onclick: () => {
        $('#manualIn').value = ''; $('#suggest').replaceChildren(); manual(n);
      }}, n)));
    } catch {}
  }, 250);
});
$('#manualForm').addEventListener('submit', e => {
  e.preventDefault(); const v = $('#manualIn').value.trim();
  $('#suggest').replaceChildren(); if (v) manual(v);
});
async function manual(name) {
  status('Suche …');
  const c = await lookup(name);
  if (c) showResult(c); else status('Keine Karte mit diesem Namen gefunden.');
}

/* ---------- Ergebnis ---------- */
let cur = null;
async function showResult(card, hint) {
  cur = {card, prints: [card], foil: false, qty: 1, cond: CONDS[0]};
  renderResult();
  status(`Gefunden: ${card.printed_name || card.name}`);
  $('#result').scrollIntoView({behavior: 'smooth', block: 'start'});
  const prints = await printingsOf(card);
  if (cur?.card === card) {
    cur.prints = prints;
    // Gelesener Text passt zu einem deutschen Kartennamen? → deutschen Druck vorauswählen
    let de = null;
    if (hint && card.lang === 'en') {
      const dEn = nameDist(card.name.split(' // ')[0], hint);
      de = prints.find(p => p.lang !== 'en' && p.printed_name && nameDist(p.printed_name, hint) < dEn) || null;
    }
    if (de) cur.card = de;
    else if (!prints.some(p => p.id === card.id)) cur.card = prints[0];
    renderResult();
    if (de) status(`Gefunden: ${de.printed_name} (deutscher Druck vorausgewählt)`);
  }
}
// Wie gut steht ein Name im gelesenen Text? (0 = genau, größer = mehr Lesefehler, 99 = gar nicht)
function nameDist(name, text) {
  const k = fold(name), t = fold(text);
  if (t.includes(k)) return 0;
  const max = Math.floor(k.length * 0.3); let best = 99;
  for (let i = 0; i + k.length - max <= t.length; i++) {
    const d = lev(k, t.slice(i, i + k.length), max);
    if (d <= max && d < best) best = d;
  }
  return best;
}
function renderResult() {
  const r = $('#result');
  if (!cur) { r.hidden = true; r.replaceChildren(); return; }
  const c = cur.card;
  const owned = coll.filter(x => x.oracle_id === c.oracle_id).reduce((s, x) => s + x.qty, 0);
  const qtyOut = h('output', null, cur.qty);
  r.hidden = false;
  r.replaceChildren(
    h('div', {class: 'rtop'},
      h('img', {src: img(c), alt: c.name}),
      h('div', null,
        h('p', {class: 'rname'}, c.printed_name || c.name),
        h('p', {class: 'rsub'}, (c.printed_name ? c.name + ' · ' : '') + (c.type_line || c.card_faces?.[0]?.type_line || '')),
        h('div', {class: 'price'}, eur(priceOf(c, cur.foil))),
        h('p', {class: 'rsub'}, owned ? `Schon ${owned}× in der Sammlung` : 'Noch nicht in der Sammlung'),
        h('a', {class: 'rsub', href: c.scryfall_uri, target: '_blank', rel: 'noopener'}, 'Auf Scryfall ansehen'))),
    h('label', {class: 'field'}, `Edition / Druck (${cur.prints.length})`,
      h('select', {onchange: e => { cur.card = cur.prints.find(p => p.id === e.target.value) || cur.card; renderResult(); }},
        cur.prints.map(p => h('option', {value: p.id, selected: p.id === c.id},
          `${p.set_name} (${p.set.toUpperCase()} #${p.collector_number})${p.lang !== 'en' ? ' · ' + p.lang.toUpperCase() : ''}`)))),
    h('label', {class: 'check'},
      h('input', {type: 'checkbox', checked: cur.foil, onchange: e => { cur.foil = e.target.checked; renderResult(); }}), 'Foil'),
    h('label', {class: 'field'}, 'Zustand',
      h('select', {onchange: e => { cur.cond = e.target.value; }}, CONDS.map(x => h('option', {selected: x === cur.cond}, x)))),
    h('div', {class: 'field'}, 'Anzahl',
      h('div', {class: 'qty'},
        h('button', {type: 'button', 'aria-label': 'weniger', onclick: () => { cur.qty = Math.max(1, cur.qty - 1); qtyOut.textContent = cur.qty; }}, '−'),
        qtyOut,
        h('button', {type: 'button', 'aria-label': 'mehr', onclick: () => { cur.qty++; qtyOut.textContent = cur.qty; }}, '+'))),
    h('div', {class: 'row'},
      h('button', {class: 'primary big', onclick: () => {
        addCard(cur.card, cur.qty, cur.foil, cur.cond);
        toast(`${cur.qty}× ${cur.card.printed_name || cur.card.name} hinzugefügt`);
        closeResult();
        window.scrollTo({top: 0, behavior: 'smooth'});
      }}, 'Zur Sammlung hinzufügen'),
      h('button', {class: 'btn', onclick: closeResult}, 'Verwerfen'))
  );
}
// Ergebnis schließen; dieselbe Karte erst wieder erkennen, wenn sie kurz aus dem Bild war
function closeResult() {
  if (cur) { blockName = cur.card.name; blockUntil = Date.now() + 12000; }
  cur = null; renderResult(); status('Bereit für die nächste Karte.');
  runAuto();
}
function addCard(c, qty, foil, cond) {
  const key = `${c.id}|${foil ? 1 : 0}|${cond}`;
  const ex = coll.find(x => x.key === key);
  if (ex) ex.qty += qty;
  else coll.push({...slim(c), key, qty, foil, cond, added: Date.now()});
  save();
}

/* ---------- Sammlung ---------- */
const val = x => (priceOf(x, x.foil) || 0) * x.qty;
function stat(v, label) { return h('div', null, h('b', null, v), h('small', null, label)); }
function changeQty(x, d) {
  x.qty += d;
  if (x.qty > 0) { save(); return; }
  coll = coll.filter(y => y !== x); save();
  toast([`${x.name} entfernt · `, h('u', {style: 'cursor:pointer', onclick: () => {
    x.qty = 1; coll.push(x); save(); $('#toast').classList.remove('show');
  }}, 'Rückgängig')], 5000);
}
function renderColl() {
  const total = coll.reduce((s, x) => s + x.qty, 0);
  $('#collCount').textContent = total;
  $('#stats').replaceChildren(
    stat(total, 'Karten'),
    stat(new Set(coll.map(x => x.oracle_id)).size, 'verschiedene'),
    stat(eur(coll.reduce((s, x) => s + val(x), 0)), 'Gesamtwert'));
  const f = $('#filterIn').value.trim().toLowerCase();
  const cmp = {
    added: (a, b) => b.added - a.added,
    name: (a, b) => a.name.localeCompare(b.name, 'de'),
    value: (a, b) => val(b) - val(a),
    set: (a, b) => a.set_name.localeCompare(b.set_name, 'de') || String(a.cn).localeCompare(String(b.cn), 'de', {numeric: true})
  }[$('#sortSel').value];
  const list = coll.filter(x => !f || `${x.name} ${x.printed_name} ${x.set_name} ${x.set}`.toLowerCase().includes(f)).sort(cmp);
  $('#collList').replaceChildren(...(list.length ? list.map(x => h('li', null,
    h('img', {src: x.thumb, alt: '', loading: 'lazy'}),
    h('div', null,
      h('div', {class: 'n'}, x.printed_name || x.name, x.foil && h('span', {class: 'tag'}, 'Foil')),
      h('div', {class: 'm'}, `${x.set_name} · #${x.cn} · ${String(x.lang).toUpperCase()} · ${x.cond.split(' ')[0]}`)),
    h('div', {class: 'v'}, eur(priceOf(x, x.foil)),
      h('div', {class: 'q'},
        h('button', {'aria-label': 'weniger', onclick: () => changeQty(x, -1)}, '−'),
        h('button', {disabled: true}, x.qty),
        h('button', {'aria-label': 'mehr', onclick: () => changeQty(x, 1)}, '+')))
  )) : [h('li', {class: 'empty', style: 'display:block'}, coll.length ? 'Nichts gefunden.' : 'Noch keine Karten – scanne deine erste!')]));
}
$('#filterIn').addEventListener('input', renderColl);
$('#sortSel').addEventListener('change', renderColl);

/* ---------- Export / Import ---------- */
function download(name, text, type) {
  const a = h('a', {href: URL.createObjectURL(new Blob([text], {type})), download: name});
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
$('#btnCsv').addEventListener('click', () => {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Anzahl', 'Name', 'Gedruckter Name', 'Edition', 'Set-Code', 'Nummer', 'Sprache', 'Foil', 'Zustand', 'Preis EUR', 'Scryfall-ID']]
    .concat(coll.map(x => [x.qty, x.name, x.printed_name, x.set_name, x.set.toUpperCase(), x.cn, x.lang, x.foil ? 'ja' : 'nein', x.cond.split(' ')[0], String(priceOf(x, x.foil) ?? '').replace('.', ','), x.id]));
  download(`mtg-sammlung-${today()}.csv`, '﻿' + rows.map(r => r.map(q).join(';')).join('\r\n'), 'text/csv');
});
$('#btnJson').addEventListener('click', () => download(`mtg-backup-${today()}.json`, JSON.stringify({version: 1, cards: coll}, null, 1), 'application/json'));
$('#importIn').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    const cards = Array.isArray(j) ? j : j.cards;
    if (!Array.isArray(cards) || cards.some(c => !c.key || !c.id)) throw new Error('Unbekanntes Format');
    let n = 0;
    for (const c of cards) { const ex = coll.find(x => x.key === c.key); if (ex) ex.qty = Math.max(ex.qty, c.qty); else { coll.push(c); n++; } }
    save(); toast(`Backup geladen: ${n} neue Einträge`);
  } catch (err) { toast('Import fehlgeschlagen: ' + err.message); }
});
$('#btnPrices').addEventListener('click', async e => {
  const b = e.currentTarget; if (!coll.length) return;
  b.disabled = true;
  const ids = [...new Set(coll.map(x => x.id))];
  try {
    for (let i = 0; i < ids.length; i += 75) {
      b.textContent = `Preise … ${Math.min(i + 75, ids.length)}/${ids.length}`;
      const r = await fetch(API + '/cards/collection', {method: 'POST', headers: {'Content-Type': 'application/json', Accept: 'application/json'},
        body: JSON.stringify({identifiers: ids.slice(i, i + 75).map(id => ({id}))})}).then(r => r.json());
      for (const c of r.data || []) coll.filter(x => x.id === c.id).forEach(x => { x.prices = c.prices || {}; });
      await new Promise(r => setTimeout(r, 150));
    }
    save(); toast('Preise aktualisiert');
  } catch { toast('Aktualisierung fehlgeschlagen – online?'); }
  b.disabled = false; b.textContent = 'Preise aktualisieren';
});

/* ---------- Excel (ExcelJS, wird erst bei Bedarf geladen) ---------- */
let excelP = null;
function loadExcel() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  if (!excelP) excelP = new Promise((res, rej) => document.head.append(h('script', {
    src: 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js',
    onload: () => res(window.ExcelJS),
    onerror: () => { excelP = null; rej(new Error('Excel-Funktion konnte nicht geladen werden – online?')); }
  })));
  return excelP;
}
const RAR = {common: 'Common', uncommon: 'Uncommon', rare: 'Rare', mythic: 'Mythic', special: 'Special', bonus: 'Bonus'};
const C = {dark: 'FF14110F', gold: 'FFE0B84F', goldPale: 'FFFBF3DC', zebra: 'FFF6F3EE', line: 'FFD9D2C7', mute: 'FF8A8073'};
const fill = argb => ({type: 'pattern', pattern: 'solid', fgColor: {argb}});
const EURFMT = '#,##0.00 "€";-#,##0.00 "€";"–"';

$('#btnXlsx').addEventListener('click', async e => {
  const b = e.currentTarget;
  if (!coll.length) { toast('Die Sammlung ist noch leer.'); return; }
  b.disabled = true; b.textContent = 'Erstelle Excel …';
  try { await exportXlsx(); toast('Excel-Datei erstellt'); }
  catch (err) { toast('Export fehlgeschlagen: ' + err.message); }
  b.disabled = false; b.textContent = 'Excel exportieren';
});

async function exportXlsx() {
  const EX = await loadExcel();
  const wb = new EX.Workbook();
  wb.creator = 'MTG Kartenscanner'; wb.created = new Date();
  const now = new Date(), dateStr = now.toLocaleDateString('de-DE');
  const rows = [...coll].sort((a, b) => a.set_name.localeCompare(b.set_name, 'de') || String(a.cn).localeCompare(String(b.cn), 'de', {numeric: true}));
  const first = 5, last = first + rows.length - 1;

  /* Übersicht */
  const ov = wb.addWorksheet('Übersicht', {views: [{showGridLines: false}], properties: {tabColor: {argb: C.gold}}});
  /* Sammlung */
  const ws = wb.addWorksheet('Sammlung', {views: [{state: 'frozen', ySplit: 4, xSplit: 2, showGridLines: false}], properties: {tabColor: {argb: C.dark}}});
  const cols = [
    ['Anzahl', 8], ['Name', 34], ['Gedruckter Name', 24], ['Edition', 30], ['Set', 7], ['Nr.', 7], ['Sprache', 8],
    ['Seltenheit', 11], ['Foil', 6], ['Zustand', 9], ['Einzelpreis', 13], ['Gesamt', 13], ['Hinzugefügt', 13], ['Scryfall-ID', 38]];
  ws.columns = cols.map(([, width]) => ({width}));

  ws.mergeCells('A1:F1');
  Object.assign(ws.getCell('A1'), {value: 'Meine Magic-Sammlung'});
  ws.getCell('A1').font = {name: 'Calibri', size: 18, bold: true, color: {argb: C.dark}};
  ws.getRow(1).height = 28;
  ws.mergeCells('A2:F2');
  ws.getCell('A2').value = `Stand ${dateStr} · Preise: Cardmarket-Trend über Scryfall`;
  ws.getCell('A2').font = {size: 10, italic: true, color: {argb: C.mute}};

  const hr = ws.getRow(4);
  hr.values = cols.map(c => c[0]);
  hr.height = 22;
  hr.eachCell(c => {
    c.font = {bold: true, color: {argb: 'FFFFFFFF'}};
    c.fill = fill(C.dark);
    c.alignment = {vertical: 'middle', horizontal: c.col === 1 || c.col >= 11 && c.col <= 12 ? 'right' : 'left'};
    c.border = {bottom: {style: 'medium', color: {argb: C.gold}}};
  });

  rows.forEach((x, i) => {
    const r = ws.getRow(first + i), p = priceOf(x, x.foil);
    r.values = [
      x.qty,
      x.uri ? {text: x.name, hyperlink: x.uri} : x.name,
      x.printed_name || '', x.set_name, String(x.set).toUpperCase(), String(x.cn), String(x.lang).toUpperCase(),
      RAR[x.rarity] || x.rarity || '', x.foil ? 'Ja' : 'Nein', x.cond.split(' ')[0],
      p ?? null,
      {formula: `A${first + i}*K${first + i}`, result: (p || 0) * x.qty},
      x.added ? new Date(x.added) : null,
      x.id];
    r.getCell(2).font = {color: {argb: 'FF1F4E9A'}, underline: false};
    r.getCell(11).numFmt = r.getCell(12).numFmt = EURFMT;
    r.getCell(12).font = {bold: true};
    r.getCell(13).numFmt = 'dd.mm.yyyy';
    r.getCell(14).font = {size: 8, color: {argb: C.mute}};
    for (const n of [5, 6, 7, 9, 10, 13]) r.getCell(n).alignment = {horizontal: 'center'};
    if (x.foil) r.getCell(9).fill = fill(C.goldPale);
    r.eachCell({includeEmpty: true}, c => {
      if (c.col > cols.length) return;
      if (i % 2 && !(x.foil && c.col === 9)) c.fill = fill(C.zebra);
      c.border = {bottom: {style: 'hair', color: {argb: C.line}}};
    });
  });

  const tr = ws.getRow(last + 1);
  tr.getCell(1).value = {formula: `SUBTOTAL(9,A${first}:A${last})`, result: rows.reduce((s, x) => s + x.qty, 0)};
  tr.getCell(2).value = 'Summe (sichtbare Zeilen)';
  tr.getCell(12).value = {formula: `SUBTOTAL(9,L${first}:L${last})`, result: rows.reduce((s, x) => s + val(x), 0)};
  tr.getCell(12).numFmt = EURFMT;
  tr.height = 22;
  for (let c = 1; c <= cols.length; c++) {
    const cell = tr.getCell(c);
    cell.font = {bold: true, size: 12};
    cell.border = {top: {style: 'medium', color: {argb: C.dark}}};
    cell.fill = fill(C.goldPale);
  }
  ws.autoFilter = {from: {row: 4, column: 1}, to: {row: last, column: cols.length}};
  ws.pageSetup = {orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '4:4', paperSize: 9};

  /* Übersicht befüllen */
  ov.columns = [{width: 3}, {width: 34}, {width: 12}, {width: 16}, {width: 3}, {width: 34}, {width: 16}];
  ov.getCell('B2').value = 'Magic-Sammlung – Übersicht';
  ov.getCell('B2').font = {size: 20, bold: true, color: {argb: C.dark}};
  ov.getRow(2).height = 32;
  ov.getCell('B3').value = `Exportiert am ${dateStr}`;
  ov.getCell('B3').font = {italic: true, size: 10, color: {argb: C.mute}};
  const R = `Sammlung!`;
  const kpis = [
    ['Karten gesamt', {formula: `SUM(${R}A${first}:A${last})`, result: rows.reduce((s, x) => s + x.qty, 0)}, '#,##0'],
    ['Verschiedene Karten', new Set(rows.map(x => x.oracle_id)).size, '#,##0'],
    ['Einträge (Druck/Foil/Zustand)', {formula: `COUNTA(${R}B${first}:B${last})`, result: rows.length}, '#,##0'],
    ['Gesamtwert', {formula: `SUM(${R}L${first}:L${last})`, result: rows.reduce((s, x) => s + val(x), 0)}, EURFMT]];
  kpis.forEach(([label, v, fmt], i) => {
    const r = 5 + i;
    ov.getCell(`B${r}`).value = label;
    ov.mergeCells(`C${r}:D${r}`);
    const c = ov.getCell(`C${r}`); c.value = v; c.numFmt = fmt;
    c.font = {bold: true, size: i === 3 ? 16 : 13, color: {argb: i === 3 ? 'FF9A7212' : C.dark}};
    c.alignment = {horizontal: 'right'};
    for (const col of ['B', 'C', 'D']) ov.getCell(`${col}${r}`).border = {bottom: {style: 'thin', color: {argb: C.line}}};
    ov.getRow(r).height = 22;
  });

  // Wert nach Edition (live per SUMIF)
  const bySet = {};
  rows.forEach(x => { const s = bySet[x.set_name] ||= {n: 0, v: 0}; s.n += x.qty; s.v += val(x); });
  const sets = Object.entries(bySet).sort((a, b) => b[1].v - a[1].v);
  ov.getCell('B11').value = 'Wert nach Edition'; ov.getCell('B11').font = {bold: true, size: 13};
  [['Edition', 'Karten', 'Wert']].forEach(l => l.forEach((t, k) => {
    const c = ov.getRow(12).getCell(2 + k);
    c.value = t; c.font = {bold: true, color: {argb: 'FFFFFFFF'}}; c.fill = fill(C.dark);
    c.border = {bottom: {style: 'medium', color: {argb: C.gold}}}; c.alignment = {horizontal: k ? 'right' : 'left'};
  }));
  sets.forEach(([name, s], i) => {
    const r = ov.getRow(13 + i);
    r.getCell(2).value = name;
    r.getCell(3).value = {formula: `SUMIF(${R}$D$${first}:$D$${last},B${13 + i},${R}$A$${first}:$A$${last})`, result: s.n};
    r.getCell(4).value = {formula: `SUMIF(${R}$D$${first}:$D$${last},B${13 + i},${R}$L$${first}:$L$${last})`, result: s.v};
    r.getCell(4).numFmt = EURFMT;
    for (let c = 2; c <= 4; c++) { if (i % 2) r.getCell(c).fill = fill(C.zebra); r.getCell(c).border = {bottom: {style: 'hair', color: {argb: C.line}}}; }
  });
  // Top 10
  ov.getCell('F11').value = 'Wertvollste Karten'; ov.getCell('F11').font = {bold: true, size: 13};
  ['Karte', 'Wert'].forEach((t, k) => {
    const c = ov.getRow(12).getCell(6 + k);
    c.value = t; c.font = {bold: true, color: {argb: 'FFFFFFFF'}}; c.fill = fill(C.dark);
    c.border = {bottom: {style: 'medium', color: {argb: C.gold}}}; c.alignment = {horizontal: k ? 'right' : 'left'};
  });
  [...rows].sort((a, b) => (priceOf(b, b.foil) || 0) - (priceOf(a, a.foil) || 0)).slice(0, 10).forEach((x, i) => {
    const r = ov.getRow(13 + i);
    r.getCell(6).value = `${x.name}${x.foil ? ' (Foil)' : ''} · ${String(x.set).toUpperCase()}`;
    r.getCell(7).value = priceOf(x, x.foil); r.getCell(7).numFmt = EURFMT;
    for (let c = 6; c <= 7; c++) { if (i % 2) r.getCell(c).fill = fill(C.zebra); r.getCell(c).border = {bottom: {style: 'hair', color: {argb: C.line}}}; }
  });
  ov.pageSetup = {orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9};

  const buf = await wb.xlsx.writeBuffer();
  const a = h('a', {href: URL.createObjectURL(new Blob([buf], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})), download: `mtg-sammlung-${today()}.xlsx`});
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* Import: versteht die eigene Exportdatei und auch selbst erstellte Listen */
const ALIAS = {
  qty: ['anzahl', 'menge', 'qty', 'quantity', 'count', 'stk', 'stück', 'stueck'],
  printed: ['gedrucktername', 'printedname'],
  name: ['name', 'kartenname', 'karte', 'card', 'cardname'],
  set: ['set', 'setcode', 'code', 'editioncode'],
  cn: ['nr', 'nummer', 'number', 'collectornumber', 'sammlernummer', 'cn'],
  lang: ['sprache', 'lang', 'language'],
  foil: ['foil'],
  cond: ['zustand', 'condition', 'cond'],
  id: ['scryfallid', 'id'],
  added: ['hinzugefügt', 'hinzugefuegt', 'added', 'datum']
};
const norm = s => String(s ?? '').toLowerCase().replace(/[^a-zäöüß]/g, '');
const cellText = v => {
  if (v == null) return '';
  if (v instanceof Date) return v;
  if (typeof v === 'object') return v.text ?? v.result ?? (v.richText ? v.richText.map(t => t.text).join('') : '');
  return v;
};
function headerMap(row) {
  const m = {};
  row.eachCell((c, col) => {
    const t = norm(cellText(c.value));
    for (const [k, list] of Object.entries(ALIAS)) if (m[k] == null && list.includes(t)) { m[k] = col; break; }
  });
  return m;
}
const condOf = v => {
  const s = String(v || '').trim().toUpperCase();
  if (!s || s.startsWith('M')) return CONDS[0];
  return CONDS.find(c => c.toUpperCase().startsWith(s.slice(0, 2))) || CONDS.find(c => c.toUpperCase().includes(s)) || CONDS[0];
};
let pendingImport = null;

$('#xlsxIn').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const rep = $('#importReport');
  rep.hidden = false; rep.replaceChildren('Lese Excel-Datei …');
  try {
    const EX = await loadExcel();
    const wb = new EX.Workbook();
    await wb.xlsx.load(await f.arrayBuffer());
    let ws = null, hdr = 0, map = null;
    for (const s of [wb.getWorksheet('Sammlung'), ...wb.worksheets]) {
      if (!s) continue;
      for (let r = 1; r <= Math.min(20, s.rowCount); r++) {
        const m = headerMap(s.getRow(r));
        if (m.name != null || m.id != null || (m.set != null && m.cn != null)) { ws = s; hdr = r; map = m; break; }
      }
      if (ws) break;
    }
    if (!ws) throw new Error('Keine Spalte „Name“ oder „Scryfall-ID“ gefunden.');

    const items = [];
    const get = (row, k) => map[k] != null ? cellText(row.getCell(map[k]).value) : '';
    for (let r = hdr + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const name = String(get(row, 'name')).trim(), id = String(get(row, 'id')).trim();
      const set = String(get(row, 'set')).trim().toLowerCase(), cn = String(get(row, 'cn')).trim();
      if (!name && !id && !(set && cn)) continue;
      if (/^summe/i.test(name)) continue;
      const qty = Math.max(1, parseInt(get(row, 'qty'), 10) || 1);
      const added = get(row, 'added');
      items.push({
        row: r, name, set, cn, qty,
        id: /^[0-9a-f-]{36}$/i.test(id) ? id.toLowerCase() : '',
        lang: String(get(row, 'lang')).trim().toLowerCase(),
        foil: /^(ja|j|yes|y|x|true|1|foil|wahr)$/i.test(String(get(row, 'foil')).trim()),
        cond: condOf(get(row, 'cond')),
        added: added instanceof Date ? added.getTime() : null
      });
    }
    if (!items.length) throw new Error('Keine Kartenzeilen gefunden.');

    // Karten bei Scryfall nachschlagen (75 pro Anfrage)
    const idf = it => it.id ? {id: it.id} : (it.set && it.cn) ? {set: it.set, collector_number: it.cn} : (it.name && it.set) ? {name: it.name, set: it.set} : {name: it.name};
    const lc = s => String(s || '').toLowerCase();
    const match = (it, c) => it.id ? c.id === it.id
      : (it.set && it.cn) ? c.set === it.set && lc(c.collector_number) === lc(it.cn)
      : (lc(c.name) === lc(it.name) || lc(c.name.split(' // ')[0]) === lc(it.name) || lc(c.printed_name) === lc(it.name)) && (!it.set || c.set === it.set);
    for (let i = 0; i < items.length; i += 75) {
      rep.replaceChildren(`Gleiche Karten mit Scryfall ab … ${Math.min(i + 75, items.length)}/${items.length}`);
      const chunk = items.slice(i, i + 75);
      const r = await sf('/cards/collection', {identifiers: chunk.map(idf)});
      for (const it of chunk) it.card = (r.data || []).find(c => match(it, c)) || null;
    }
    // Rückfall: nicht gefundene Namen einzeln suchen (unscharf, auch deutsche Namen)
    const rest = items.filter(it => !it.card && it.name && !it.id);
    for (const [k, it] of rest.entries()) {
      rep.replaceChildren(`Suche einzelne Karten … ${k + 1}/${rest.length}`);
      const c = await lookup(it.name);
      if (!c) continue;
      if (it.set && c.set !== it.set) {
        try { it.card = await sf(`/cards/search?include_multilingual=true&unique=prints&q=${encodeURIComponent(`oracleid:${c.oracle_id} set:${it.set}`)}`).then(r => r.data[0]); } catch {}
      }
      it.card ||= c;
      if (!it.lang && c.lang !== 'en') it.lang = c.lang;
    }
    // Nicht-englische Drucke nachladen, wenn Sprache angegeben und keine ID vorhanden
    for (const it of items) {
      if (!it.card || it.id || !it.lang || it.lang === 'en' || it.card.lang === it.lang) continue;
      try { it.card = await sf(`/cards/${it.card.set}/${encodeURIComponent(it.card.collector_number)}/${it.lang}`); } catch {}
    }
    const ok = items.filter(it => it.card), miss = items.filter(it => !it.card);
    pendingImport = {ok, miss, file: f.name};
    rep.hidden = true;
    $('#impText').textContent = `${f.name}: ${ok.length} Einträge mit ${ok.reduce((s, x) => s + x.qty, 0)} Karten erkannt` +
      (miss.length ? `, ${miss.length} ${miss.length === 1 ? 'Zeile' : 'Zeilen'} nicht gefunden.` : '.');
    $('#impDlg').showModal();
  } catch (err) {
    rep.replaceChildren(`Import fehlgeschlagen: ${err.message}`);
  }
});

$('#impDlg').addEventListener('close', () => {
  const mode = $('#impDlg').returnValue, p = pendingImport; pendingImport = null;
  if (!p || (mode !== 'add' && mode !== 'replace')) return;
  const prev = coll.map(x => ({...x}));
  if (mode === 'replace') coll = [];
  const base = Date.now();
  p.ok.forEach((it, i) => {
    const key = `${it.card.id}|${it.foil ? 1 : 0}|${it.cond}`;
    const ex = coll.find(x => x.key === key);
    if (ex) ex.qty += it.qty;
    else coll.push({...slim(it.card), key, qty: it.qty, foil: it.foil, cond: it.cond, added: it.added || base - i});
  });
  save();
  toast([`Import: ${p.ok.length} Einträge ${mode === 'replace' ? 'übernommen' : 'hinzugefügt'} · `,
    h('u', {style: 'cursor:pointer', onclick: () => { coll = prev; save(); $('#toast').classList.remove('show'); toast('Import rückgängig gemacht'); }}, 'Rückgängig')], 8000);
  const rep = $('#importReport');
  if (p.miss.length) {
    rep.hidden = false;
    rep.replaceChildren(
      h('b', null, `${p.miss.length} ${p.miss.length === 1 ? 'Zeile' : 'Zeilen'} aus „${p.file}“ nicht gefunden:`),
      h('ul', null, p.miss.slice(0, 100).map(it => h('li', null, `Zeile ${it.row}: ${it.name || '(ohne Name)'}${it.set ? ` · ${it.set.toUpperCase()}` : ''}${it.cn ? ` #${it.cn}` : ''}`))),
      h('button', {class: 'btn', style: 'margin-top:8px', onclick: () => { rep.hidden = true; }}, 'Ausblenden'));
  } else rep.hidden = true;
});

/* ---------- Start ---------- */
renderColl();
startCam();
loadCatalog().catch(() => {});
getWorker().then(() => { if (!autoRun) status('Kartennamen in den gelben Balken bringen, dann scannen.'); })
  .catch(() => status('Texterkennung konnte nicht geladen werden – Internet prüfen.'));
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
