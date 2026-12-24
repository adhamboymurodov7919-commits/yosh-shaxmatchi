import { ADULT_MIN_CM, DEFAULT_CHART, SHOE_CM, childIndex, chestFrom, findMarks, measure, sizeIndex } from './core.js';
import { arSupported, startAR } from './ar.js';

const $ = id => document.getElementById(id);
const video = document.querySelector('#live video'), overlay = document.querySelector('#live canvas');
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* xotira yopiq bo'lishi mumkin */ } },
};
const num = id => parseFloat(String($(id).value).replace(',', '.'));
const radio = n => document.querySelector(`input[name=${n}]:checked`).value;
const framed = self !== top; // claude.ai yoki boshqa ilova ichida
const fmt = (x, d = 0) => x.toFixed(d).replace('.', ',');

// ---------- Sozlamalar ----------
const FIELDS = ['refCm', 'distance']; // bo'y saqlanmaydi: oldingi mijozning soni yangisiga o'tib qolmasin
let chart = { ...structuredClone(DEFAULT_CHART), ...store.get('ulcham.chart', {}) };
{
  const s = store.get('ulcham.setup2', {});
  for (const f of FIELDS) if (s[f]) $(f).value = s[f];
  for (const n of ['sex', 'mode']) { const e = document.querySelector(`input[name=${n}][value="${s[n]}"]`); if (e) e.checked = true; }
  if ('shoes' in s) $('shoes').checked = s.shoes;
}
let arState = null; // null: tekshirilmoqda, true/false
function layout() {
  const mode = radio('mode'), direct = mode === 'known' && radio('sex') === 'bola';
  for (const m of ['ar', 'known', 'wall']) $(m).hidden = mode !== m;
  $('files').hidden = mode === 'ar' || direct; $('arTips').hidden = mode !== 'ar'; $('camTips').hidden = mode === 'ar';
  $('open').hidden = mode === 'ar' && arState === false;
  $('open').textContent = mode === 'ar' ? 'O\'lchashni boshlash' : direct ? 'Razmerni ko\'rsatish' : 'Kamerani ochish';
  $('arLink').hidden = !(framed && arState === false);
  $('arNote').textContent = arState !== false ? 'Telefon polni va masofani o\'zi sezadi. Siz oyoq va bosh tepasini belgilaysiz, kattalarda yelkaning ikki chetini ham.'
    : framed ? 'Bu sahifa ichida telefonning o\'lchash imkoniyati yopiq. Alohida sahifada oching.'
    : 'Bu telefon yoki brauzerda o\'lchash ishlamaydi. Android telefonda Chrome va "Google Play Services for AR" kerak. Hozircha boshqa usulni tanlang.';
}
function saveSetup() {
  layout();
  store.set('ulcham.setup2', { sex: radio('sex'), mode: radio('mode'), shoes: $('shoes').checked, ...Object.fromEntries(FIELDS.map(f => [f, $(f).value])) });
}
$('setup').addEventListener('input', e => { if (e.target.type !== 'file') saveSetup(); });
layout();
arSupported().then(ok => {
  arState = ok;
  if (ok && !store.get('ulcham.setup2', null)) document.querySelector('input[value=ar]').checked = true;
  layout();
});
const options = () => ({ sex: radio('sex'), mode: radio('mode'), shoes: $('shoes').checked, height: num('height'), refCm: num('refCm'), distance: num('distance') });

// Xato matni va, kerak bo'lsa, mijozga emas, sotuvchiga bajariladigan qadamlar
function fail(text, steps = [], withLink = false) {
  $('err').textContent = text; $('errBox').hidden = !text;
  $('steps').replaceChildren(...steps.map(t => Object.assign(document.createElement('li'), { textContent: t }))); $('steps').hidden = !steps.length;
  $('copy').hidden = !withLink; $('link').hidden = true; $('copy').textContent = 'Havolani nusxalash';
  if (text) $('errBox').scrollIntoView({ block: 'center' });
}
const pageLink = framed ? 'https://claude.ai/artifact/KRyY8aMGvzDsTWsvLS2DCu' : location.href;
$('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(pageLink); $('copy').textContent = 'Nusxalandi'; }
  catch { $('link').value = pageLink; $('link').hidden = false; $('link').focus(); $('link').select(); }
});
const PICK = 'Yoki telefonning oddiy kamerasida suratga oling, keyin shu yerda "Rasm tanlash"ni bosing. Natija bir xil.';
function validate() {
  const o = options();
  const child = o.sex === 'bola';
  if (o.mode === 'known' && !o.height) return 'Avval mijozning bo\'yini yozing.';
  if (o.mode === 'known' && child && !(o.height >= 50 && o.height <= 175)) return 'Bolaning bo\'yini 50 dan 175 sm gacha yozing.';
  if (o.mode === 'known' && !child && o.height < ADULT_MIN_CM) return 'Bo\'yi 150 sm dan past. Yuqorida "Bola"ni tanlang.';
  if (o.mode === 'known' && !child && o.height > 215) return 'Bo\'yni 215 sm gacha yozing.';
  if (o.mode === 'wall' && !(o.refCm >= 20 && o.refCm <= 220)) return 'Belgi uzunligini 20 dan 220 sm gacha yozing.';
  if (o.mode === 'wall' && !(o.distance >= 1.5 && o.distance <= 8)) return 'Masofani 1,5 dan 8 metrgacha yozing.';
  return '';
}
function show(id) { for (const s of ['setup', 'live', 'arView', 'result']) $(s).hidden = s !== id; scrollTo(0, 0); }
function busy(text, part) {
  $('busy').hidden = !text; $('busyText').textContent = text || '';
  if (part == null) $('bar').removeAttribute('value'); else $('bar').value = part;
}

// ---------- Model (shu qurilmada ishlaydi) ----------
let loading;
function loadModel() {
  return loading ??= (async () => {
    busy('Ilova tayyorlanmoqda. Birinchi marta 21 MB yuklanadi.', 0);
    const [{ PoseLandmarker }, model] = await Promise.all([import('./mp/vision_bundle.js'), fetchBytes('mp/pose_landmarker_full.task', 9398198)]);
    busy('Deyarli tayyor');
    const url = f => new URL(f, document.baseURI).href;
    const make = gpu => PoseLandmarker.createFromOptions(
      { wasmLoaderPath: url('mp/vision_wasm_internal.js'), wasmBinaryPath: url('mp/vision_wasm_internal.wasm') },
      { baseOptions: { modelAssetBuffer: model.slice(), delegate: gpu ? 'GPU' : 'CPU' }, runningMode: 'IMAGE', numPoses: 1, outputSegmentationMasks: gpu });
    // Bu kutubxonada tana niqobi CPU rejimida ishlamaydi (dastur to'xtab qoladi).
    // GPU ishlamagan telefonda niqobsiz davom etamiz: yelka cheti bo'g'imlardan taxmin qilinadi.
    const probe = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
    probe.getContext('2d').fillRect(0, 0, 64, 64);
    if (!store.get('ulcham.noGpu', false)) {
      try { const m = await make(true); m.detect(probe).close(); return m; }
      catch (e) { console.warn('GPU ishlamadi', e); store.set('ulcham.noGpu', true); }
    }
    return make(false);
  })().catch(e => { loading = null; throw e; }).finally(() => busy(''));
}
async function fetchBytes(url, total) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('Model yuklanmadi: ' + r.status);
  const reader = r.body.getReader(), out = new Uint8Array(total);
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    out.set(value, n); n += value.length;
    busy('Ilova tayyorlanmoqda. Birinchi marta 21 MB yuklanadi.', n / total);
  }
  return out;
}

function analyze(model, canvas) {
  const res = model.detect(canvas);
  try {
    const lm = res.landmarks[0], m = res.segmentationMasks?.[0];
    if (!lm) return null;
    return findMarks(lm, m?.getAsFloat32Array(), m?.width, m?.height, canvas.width, canvas.height);
  } finally { res.close(); }
}
function draw(src, w, h, max, canvas = document.createElement('canvas')) {
  const k = Math.min(1, max / Math.max(w, h));
  canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
  canvas.getContext('2d').drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// ---------- Belgilarni chizish ----------
function tapeLine(g, x1, y1, x2, y2, u) {
  const len = Math.hypot(x2 - x1, y2 - y1), n = Math.max(1, Math.floor(len / (u * 6)));
  g.save(); g.translate(x1, y1); g.rotate(Math.atan2(y2 - y1, x2 - x1));
  g.fillStyle = '#f9cf1c'; g.fillRect(0, -u * 2.5, len, u * 5);
  g.fillStyle = '#1a1710';
  for (let i = 0; i <= n; i++) g.fillRect(i * len / n - u * .3, -u * 2.5, u * .6, i % 5 ? u * 2 : u * 3.6);
  g.restore();
}
function label(g, text, x, y, u, W) {
  g.font = `700 ${u * 13}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  const w = g.measureText(text).width + u * 8;
  x = Math.min(W - w - u * 2, Math.max(u * 2, x));
  g.fillStyle = '#1a1710'; g.fillRect(x, y - u * 9, w, u * 18);
  g.fillStyle = '#f9cf1c'; g.textBaseline = 'middle'; g.fillText(text, x + u * 4, y + u);
}
const heightX = (m, W) => Math.max(W * .05, m.left - (m.heel - m.top) * .14);
function drawMarks(g, m, u, W, text) {
  const hx = heightX(m, W);
  g.strokeStyle = '#f9cf1c'; g.lineWidth = u; g.setLineDash([u * 4, u * 3]);
  g.beginPath(); for (const y of [m.top, m.heel]) { g.moveTo(hx, y); g.lineTo(m.cx, y); } g.stroke(); g.setLineDash([]);
  tapeLine(g, hx, m.top, hx, m.heel, u); tapeLine(g, m.left, m.rowY, m.right, m.rowY, u);
  if (text) { label(g, text.h, hx - u * 10, (m.top + m.heel) / 2, u, W); if (text.s) label(g, text.s, m.right + u * 10, m.rowY, u, W); }
}

// ---------- Telefonning o'lchash imkoniyati (ARCore, WebXR orqali) ----------
async function measureAR(o) {
  try {
    show('arView');
    const r = await startAR({ root: $('arView'), hint: $('arHint'), num: $('arNum'), cross: $('cross'), mark: $('arMark'), back: $('arBack'), close: $('arClose') }, o.sex !== 'bola');
    if (!r) return show('setup');
    shot = { height: r.height - (o.shoes ? SHOE_CM : 0), shoulder: r.shoulder, how: 'o\'lchangan' };
    $('tape').value = ''; show('result'); render();
  } catch (e) {
    console.error(e); show('setup');
    fail('O\'lchash rejimi ochilmadi.', ['Play Market\'dan "Google Play Services for AR"ni o\'rnating yoki yangilang.', 'Chrome so\'rasa, kamera va AR uchun ruxsat bering.', 'Bo\'lmasa, "O\'zim yozaman"ni tanlab, bo\'yini lenta bilan o\'lchab yozing.']);
  }
}

// ---------- Jonli kamera ----------
let stream = null, timer = 0;
async function openCamera() {
  const bad = validate(); if (bad) return fail(bad);
  fail('');
  const o = options();
  if (o.mode === 'ar') return measureAR(o);
  if (o.mode === 'known' && o.sex === 'bola') { shot = { height: o.height, how: 'yozilgan' }; show('result'); return render(); }
  if (!navigator.mediaDevices?.getUserMedia) return noCamera();
  try {
    store.set('ulcham.asked', Date.now());
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
  } catch (e) { return noCamera(e); }
  store.set('ulcham.asked', 0);
  try {
    const model = await loadModel();
    if (!stream) return;
    video.srcObject = stream; show('live'); hint('Mijozni boshdan oyoqgacha kadrga oling'); await video.play();
    tick(model);
  } catch (e) { closeCamera(); console.error(e); fail('Ilova yuklanmadi. Internetni tekshirib, qayta bosing.'); }
}
const policyBlocks = () => document.featurePolicy?.allowsFeature?.('camera') === false;
function noCamera(e) {
  console.warn('camera', e?.name, e?.message);
  store.set('ulcham.asked', 0);
  if (!navigator.mediaDevices?.getUserMedia || policyBlocks())
    return fail('Bu yerda kamera yopiq. Sahifa boshqa ilova ichida ochilgan bo\'lishi mumkin.', ['Havolani nusxalang.', 'Chrome yoki Safari\'ni oching va havolani manzil qatoriga qo\'ying.', PICK], true);
  if (e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError') return fail('Bu qurilmada kamera topilmadi.', [PICK]);
  if (e?.name === 'NotReadableError' || e?.name === 'AbortError') return fail('Kamera band. Uni boshqa ilova ishlatayotgan bo\'lishi mumkin.', ['Kamera ishlatayotgan ilovani yoping.', '"Kamerani ochish"ni qayta bosing.', PICK]);
  fail('Kameraga ruxsat berilmadi.', [
    'Ruxsat so\'ralsa, "Ruxsat berish"ni (Allow) bosing.',
    'So\'ralmasa: Android\'da Sozlamalar, Ilovalar, Chrome, Ruxsatlar, Kamera. iPhone\'da Sozlamalar, Safari, Kamera.',
    'Sahifa Claude ilovasi ichida ochilgan bo\'lsa, havolani nusxalab Chrome yoki Safari\'da oching.', PICK], true);
}
function closeCamera() { clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; }
function hint(t) { if ($('hint').textContent !== t) $('hint').textContent = t; }
const liveCanvas = document.createElement('canvas');
function tick(model) {
  if (!stream) return;
  const w = video.videoWidth, h = video.videoHeight;
  if (w && h) {
    try {
      const r = analyze(model, draw(video, w, h, 640, liveCanvas));
      overlay.width = w; overlay.height = h;
      if (!r) hint('Mijozni boshdan oyoqgacha kadrga oling');
      else {
        const k = w / liveCanvas.width, m = Object.fromEntries(Object.entries(r.marks).map(([a, v]) => [a, v * k])), o = options();
        const v = o.mode === 'known' && !r.problem ? measure(m, o) : null;
        drawMarks(overlay.getContext('2d'), m, Math.max(w, h) / 500, w, v && { h: fmt(v.height) + ' sm (yozilgan)', s: fmt(v.shoulder) + ' sm' });
        hint(r.problem || 'Tayyor. Sariq tugmani bosing');
      }
    } catch (e) { console.error(e); }
  }
  timer = setTimeout(() => tick(model), 90);
}
$('open').addEventListener('click', openCamera);
$('close').addEventListener('click', () => { closeCamera(); show('setup'); });
$('snap').addEventListener('click', async () => {
  if (!video.videoWidth) return;
  const c = draw(video, video.videoWidth, video.videoHeight, 1600);
  closeCamera(); await finish(c);
});
document.addEventListener('visibilitychange', () => { if (document.hidden && stream) { closeCamera(); show('setup'); } });

// ---------- Rasm fayli ----------
// Ba'zi ilovalar ichida "Suratga olish" bosilganda hech narsa ochilmaydi va xato ham kelmaydi
let camTimer = 0;
const camOpened = () => clearTimeout(camTimer);
$('cam').addEventListener('click', () => {
  clearTimeout(camTimer);
  camTimer = setTimeout(() => fail('Telefon kamerasi ochilmadi.', ['Havolani nusxalang va Chrome yoki Safari\'da oching.', PICK], true), 3000);
});
$('cam').addEventListener('change', camOpened);
$('cam').addEventListener('cancel', () => { camOpened(); fail('Surat olinmadi.', ['"Suratga olish"ni qayta bosing.', PICK]); });
addEventListener('blur', camOpened);
document.addEventListener('visibilitychange', camOpened);
for (const id of ['cam', 'pick']) $(id).addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  const bad = validate(); if (bad) return fail(bad);
  fail('');
  const url = URL.createObjectURL(f), img = new Image();
  try { img.src = url; await img.decode(); await finish(draw(img, img.naturalWidth, img.naturalHeight, 1600)); }
  catch (x) { console.error(x); fail('Rasm ochilmadi. Boshqa rasm tanlang.'); }
  finally { URL.revokeObjectURL(url); }
});

// ---------- Natija ----------
let shot = null; // {canvas, marks, problem}
async function finish(canvas) {
  let r;
  try {
    const model = await loadModel();
    busy('O\'lchanmoqda'); await new Promise(f => setTimeout(f, 30));
    r = analyze(model, canvas);
  } catch (e) { console.error(e); show('setup'); return fail('O\'lchab bo\'lmadi. Internetni tekshirib, qayta urinib ko\'ring.'); } finally { busy(''); }
  if (!r) { show('setup'); return fail('Suratda odam topilmadi. Boshdan oyoqgacha to\'liq ko\'rinadigan qilib qayta oling.'); }
  const m = r.marks, H = m.heel - m.top;
  m.refX = Math.min(canvas.width * .95, m.right + H * .16); m.refA = m.top + H * .25; m.refB = m.top + H * .75;
  shot = { canvas, marks: m, problem: r.problem, refSet: options().mode === 'known' };
  $('tape').value = ''; show('result'); render();
}
function render() {
  if (!shot) return;
  const o = options(), rows = chart[o.sex], child = o.sex === 'bola', tape = num('tape');
  const v = shot.marks ? measure(shot.marks, { ...o, sex: child ? 'erkak' : o.sex }) : { height: shot.height, shoulder: shot.shoulder, chest: child ? NaN : chestFrom(o.sex, shot.height, shot.shoulder) };
  const waiting = !!shot.marks && !shot.refSet, how = shot.how || (o.mode === 'known' ? 'yozilgan' : 'o\'lchangan');
  $('photoBox').hidden = !shot.marks; $('lH').textContent = `Bo'y (${how})`;
  $('boxS').hidden = child; $('boxC').hidden = child; $('tapeBox').hidden = child; $('toChild').hidden = true;
  if (child || (!waiting && v.height < ADULT_MIN_CM)) return renderChild(v, waiting, child, rows);
  const hasTape = tape >= 60 && tape <= 170;
  const chest = hasTape ? tape : v.chest, i = waiting && !hasTape ? null : sizeIndex(rows, chest);
  const odd = !waiting && !hasTape && (v.height > 215 || v.shoulder < 34 || v.shoulder > 68);
  const ok = i !== null && !odd;
  $('size').textContent = ok ? rows[i][1] : '?'; $('letter').textContent = ok ? rows[i][2] : '';
  const near = ok ? [rows[i - 1], rows[i + 1]].filter(Boolean).map(r => `${r[1]} (${r[2]})`).join(' yoki ') : '';
  $('near').textContent = waiting && !hasTape ? 'O\'ngdagi ikki qizil nuqtani devordagi belgining ikki uchiga suring.'
    : odd ? 'O\'lchov ishonarli emas. Belgilarni to\'g\'rilang yoki qayta suratga oling.'
    : !ok ? 'Ko\'krak o\'lchovi jadvaldan tashqarida. Lenta bilan o\'lchang.'
    : hasTape ? 'Lenta bilan o\'lchangan ko\'krak bo\'yicha.' : `Taxminiy razmer. ${near} ham mos kelishi mumkin.`;
  $('rH').textContent = waiting ? '?' : fmt(v.height) + ' sm'; $('rS').textContent = waiting ? '?' : fmt(v.shoulder, 1) + ' sm';
  $('rC').textContent = hasTape ? fmt(tape) + ' sm' : waiting ? '?' : '≈' + fmt(v.chest) + ' sm';
  $('diff').textContent = hasTape && !waiting ? `Ilova taxmini ${fmt(v.chest)} sm edi, farqi ${fmt(Math.abs(v.chest - tape))} sm.` : 'Lenta bilan o\'lchangan son aniqroq razmer beradi.';
  $('problem').textContent = shot.problem || ''; $('problem').hidden = !shot.problem;
  drawPhoto(waiting ? null : { h: `${fmt(v.height)} sm (${how})`, s: fmt(v.shoulder) + ' sm' });
  drawChart(rows, ok ? i : -1);
}
function renderChild(v, waiting, chosen, rows) {
  const i = chosen && !waiting ? childIndex(rows, v.height) : null, next = i !== null && rows[i + 1];
  $('size').textContent = i !== null ? rows[i][1] : '?'; $('letter').textContent = i !== null ? rows[i][2] : '';
  $('near').textContent = waiting ? 'O\'ngdagi ikki qizil nuqtani devordagi belgining ikki uchiga suring.'
    : !chosen ? `Bo'yi ${fmt(v.height)} sm chiqdi. Bu bola bo'lsa, razmeri bo'yiga qarab tanlanadi.`
    : i === null ? 'Bu bo\'y bolalar jadvalida yo\'q. Kattalar uchun "Erkak" yoki "Ayol"ni tanlang.'
    : `Bolalar razmeri bo'yga qarab.${next ? ` O'sishga: ${next[1]} (${next[2]}).` : ''} Yosh taxminiy.`;
  $('toChild').hidden = chosen || waiting;
  $('rH').textContent = waiting ? '?' : fmt(v.height) + ' sm';
  if (!chosen) { $('boxS').hidden = $('boxC').hidden = $('tapeBox').hidden = true; }
  $('problem').textContent = shot.problem || ''; $('problem').hidden = !shot.problem;
  drawPhoto(waiting ? null : { h: `${fmt(v.height)} sm`, s: '' });
  drawChart(rows, i ?? -1);
}
$('toChild').addEventListener('click', () => { document.querySelector('input[value=bola]').checked = true; saveSetup(); render(); });
const photo = $('photo');
let drag = null;
function handles() {
  const m = shot.marks, W = shot.canvas.width, hx = heightX(m, W);
  const a = [['top', hx, m.top], ['heel', hx, m.heel], ['left', m.left, m.rowY], ['right', m.right, m.rowY]];
  if (options().mode === 'wall') a.push(['refA', m.refX, m.refA], ['refB', m.refX, m.refB]);
  return a;
}
const unit = () => shot.canvas.width / (photo.clientWidth || 360) * 1.15; // ekranda bir xil qalinlik
function drawPhoto(text) {
  if (!shot.marks) return;
  const c = shot.canvas, m = shot.marks, u = unit(), g = photo.getContext('2d');
  photo.width = c.width; photo.height = c.height;
  g.drawImage(c, 0, 0); drawMarks(g, m, u, c.width, text);
  if (options().mode === 'wall') { g.strokeStyle = '#c4261d'; g.lineWidth = u * 2; g.beginPath(); g.moveTo(m.refX, m.refA); g.lineTo(m.refX, m.refB); g.stroke(); label(g, 'belgi', m.refX - u * 16, (m.refA + m.refB) / 2, u, c.width); }
  for (const [, x, y] of handles()) { g.beginPath(); g.arc(x, y, u * 7, 0, 7); g.fillStyle = '#c4261d'; g.fill(); g.lineWidth = u * 2; g.strokeStyle = '#fff'; g.stroke(); }
  if (drag) { // lupa: barmoq ostidagi joyni kattalashtirib ko'rsatadi
    const [, x, y] = handles().find(h => h[0] === drag.id), R = u * 55, vertical = drag.id === 'left' || drag.id === 'right';
    const lx = x < c.width / 2 ? c.width - R - u * 8 : R + u * 8, ly = R + u * 8;
    const cxp = drag.id === 'top' || drag.id === 'heel' ? m.cx : x;
    g.save(); g.beginPath(); g.arc(lx, ly, R, 0, 7); g.clip(); g.fillStyle = '#0b0a07'; g.fillRect(lx - R, ly - R, 2 * R, 2 * R);
    g.drawImage(c, cxp - R / 3, y - R / 3, R * 2 / 3, R * 2 / 3, lx - R, ly - R, 2 * R, 2 * R);
    g.fillStyle = '#c4261d'; vertical ? g.fillRect(lx - u * .7, ly - R, u * 1.4, 2 * R) : g.fillRect(lx - R, ly - u * .7, 2 * R, u * 1.4);
    g.restore(); g.beginPath(); g.arc(lx, ly, R, 0, 7); g.lineWidth = u * 3; g.strokeStyle = '#f9cf1c'; g.stroke();
  }
}
const toImage = e => { const r = photo.getBoundingClientRect(), k = photo.width / r.width; return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k, k }; };
function nearest(p) {
  const best = handles().map(h => ({ id: h[0], dx: h[1] - p.x, dy: h[2] - p.y, d: Math.hypot(h[1] - p.x, h[2] - p.y) })).sort((a, b) => a.d - b.d)[0];
  return best.d < 34 * p.k ? best : null;
}
// Sahifa surilishini faqat barmoq belgi ustida bo'lganda to'xtatamiz
photo.addEventListener('touchstart', e => { if (shot && nearest(toImage(e.touches[0]))) e.preventDefault(); }, { passive: false });
photo.addEventListener('pointerdown', e => { if (!shot) return; drag = nearest(toImage(e)); if (drag) { photo.setPointerCapture(e.pointerId); render(); } });
photo.addEventListener('pointermove', e => {
  if (!drag) return;
  const p = toImage(e), m = shot.marks, x = Math.min(photo.width, Math.max(0, p.x + drag.dx)), y = Math.min(photo.height, Math.max(0, p.y + drag.dy)), gap = photo.height * .02;
  if (drag.id === 'top') m.top = Math.min(y, m.heel - gap);
  if (drag.id === 'heel') m.heel = Math.max(y, m.top + gap);
  if (drag.id === 'left') m.left = Math.min(x, m.right - gap);
  if (drag.id === 'right') m.right = Math.max(x, m.left + gap);
  if (drag.id === 'refA' || drag.id === 'refB') { m[drag.id] = y; m.refX = x; drag[drag.id] = 1; (shot.moved ??= new Set()).add(drag.id); if (shot.moved.size === 2 && Math.abs(m.refB - m.refA) > gap) shot.refSet = true; }
  render();
});
for (const t of ['pointerup', 'pointercancel']) photo.addEventListener(t, () => { if (drag) { drag = null; render(); } });
$('tape').addEventListener('input', render);
$('again').addEventListener('click', () => { shot = null; $('height').value = ''; photo.width = photo.height = 1; show('setup'); });
addEventListener('resize', () => { if (shot) render(); });

// ---------- Razmer jadvali ----------
function drawChart(rows, on) {
  const body = $('chart'), child = radio('sex') === 'bola';
  $('c0').textContent = child ? 'Bo\'yi, sm gacha' : 'Ko\'krak, sm'; $('c2').textContent = child ? 'Yosh' : 'Harf';
  if (body.childElementCount !== rows.length || body.dataset.sex !== radio('sex')) {
    body.dataset.sex = radio('sex');
    body.replaceChildren(...rows.map((r, i) => {
      const tr = document.createElement('tr');
      r.forEach((v, j) => {
        const inp = Object.assign(document.createElement('input'), { value: v, inputMode: j < 2 ? 'decimal' : 'text', maxLength: 9 });
        inp.setAttribute('aria-label', ['Ko\'krak', 'Raqam', 'Harf'][j] + ' ' + (i + 1));
        inp.addEventListener('change', () => {
          const n = parseFloat(inp.value.replace(',', '.'));
          if (j < 2 && !(n > 0)) { inp.value = chart[radio('sex')][i][j]; return; }
          chart[radio('sex')][i][j] = j < 2 ? n : inp.value.trim(); store.set('ulcham.chart', chart); render();
        });
        tr.insertCell().append(inp);
      });
      return tr;
    }));
  }
  [...body.rows].forEach((r, i) => r.classList.toggle('on', i === on));
}
$('reset').addEventListener('click', () => { chart = structuredClone(DEFAULT_CHART); store.set('ulcham.chart', chart); $('chart').replaceChildren(); render(); });

// Kameraga ruxsat berilganda sahifa qayta yuklanadi: davom etishni eslatamiz
if (Date.now() - store.get('ulcham.asked', 0) < 60000) { store.set('ulcham.asked', 0); if (!policyBlocks()) fail('Ruxsat bergan bo\'lsangiz, "Kamerani ochish" tugmasini yana bir marta bosing.'); }
