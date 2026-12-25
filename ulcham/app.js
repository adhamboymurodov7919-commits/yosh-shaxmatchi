import { ADULT_MIN_CM, COL, COLUMNS, DEFAULT_CHART, SHOE_CM, alignHint, findBody, measure, rowFor } from './core.js';
import { arSupported, startAR } from './ar.js';
import { figure } from './figure.js';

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
let chart = { ...structuredClone(DEFAULT_CHART), ...store.get('ulcham.chart2', {}) };
{
  const s = store.get('ulcham.setup2', {});
  for (const f of FIELDS) if (s[f]) $(f).value = s[f];
  for (const n of ['sex', 'mode']) { const e = document.querySelector(`input[name=${n}][value="${s[n]}"]`); if (e) e.checked = true; }
  if ('shoes' in s) $('shoes').checked = s.shoes;
}
let arState = null; // null: tekshirilmoqda, true/false
function layout() {
  const mode = radio('mode');
  for (const m of ['ar', 'known', 'wall']) $(m).hidden = mode !== m;
  $('open').hidden = mode === 'ar' && arState === false;
  $('open').textContent = mode === 'ar' ? 'O\'lchashni boshlash' : 'Kamerani ochish';
  $('byFile').hidden = mode === 'ar';
  $('byHeight').hidden = !(mode === 'known' && radio('sex') === 'bola');
  $('arLink').hidden = !(framed && arState === false);
  $('arNote').textContent = arState !== false ? 'Avval telefon bo\'yini o\'lchaydi: siz oyoq oldidagi polni va bosh tepasini belgilaysiz. Keyin ikki surat olinadi.'
    : framed ? 'Bu sahifa ichida telefonning o\'lchash imkoniyati yopiq. Alohida sahifada oching.'
    : 'Bu telefon yoki brauzerda o\'lchash ishlamaydi. Android telefonda Chrome va "Google Play Services for AR" kerak. Hozircha boshqa usulni tanlang.';
}
function saveSetup() {
  layout();
  store.set('ulcham.setup2', { sex: radio('sex'), mode: radio('mode'), shoes: $('shoes').checked, ...Object.fromEntries(FIELDS.map(f => [f, $(f).value])) });
}
$('setup').addEventListener('input', saveSetup);
layout();
arSupported().then(ok => {
  arState = ok;
  if (ok && !store.get('ulcham.setup2', null)) document.querySelector('input[value=ar]').checked = true;
  layout();
});
const options = () => ({ sex: radio('sex'), mode: radio('mode'), shoes: $('shoes').checked, height: num('height'), refCm: num('refCm'), distance: num('distance') });

function show(id) {
  for (const s of ['setup', 'live', 'arView', 'files', 'result']) $(s).hidden = s !== id;
  $(id).querySelector('.slot')?.append($('errBox'));
  scrollTo(0, 0);
}
// Xato matni va, kerak bo'lsa, sotuvchi bajaradigan qadamlar
function fail(text, steps = [], withLink = false) {
  $('err').textContent = text; $('errBox').hidden = !text;
  $('steps').replaceChildren(...steps.map(t => Object.assign(document.createElement('li'), { textContent: t }))); $('steps').hidden = !steps.length;
  $('copy').hidden = !withLink; $('link').hidden = true; $('copy').textContent = 'Havolani nusxalash';
  if (text) $('errBox').scrollIntoView({ block: 'center' });
}
const pageLink = framed ? $('arLink').href : location.href;
$('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(pageLink); $('copy').textContent = 'Nusxalandi'; }
  catch { $('link').value = pageLink; $('link').hidden = false; $('link').focus(); $('link').select(); }
});
const PICK = 'Yoki telefonning oddiy kamerasida suratga oling, keyin shu yerda "Rasm tanlash"ni bosing. Natija bir xil.';
function validate() {
  const o = options(), child = o.sex === 'bola';
  if (o.mode === 'known' && !o.height) return 'Avval mijozning bo\'yini yozing.';
  if (o.mode === 'known' && child && !(o.height >= 50 && o.height <= 175)) return 'Bolaning bo\'yini 50 dan 175 sm gacha yozing.';
  if (o.mode === 'known' && !child && o.height < ADULT_MIN_CM) return 'Bo\'yi 150 sm dan past. Yuqorida "Bola"ni tanlang.';
  if (o.mode === 'known' && !child && o.height > 215) return 'Bo\'yni 215 sm gacha yozing.';
  if (o.mode === 'wall' && !(o.refCm >= 20 && o.refCm <= 220)) return 'Belgi uzunligini 20 dan 220 sm gacha yozing.';
  if (o.mode === 'wall' && !(o.distance >= 1.5 && o.distance <= 8)) return 'Masofani 1,5 dan 8 metrgacha yozing.';
  return '';
}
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
    // GPU ishlamagan telefonda niqobsiz davom etamiz: chiziqlarni sotuvchi qo'lda to'g'rilaydi.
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
function analyze(model, canvas, view) {
  const res = model.detect(canvas);
  try {
    const lm = res.landmarks[0], m = res.segmentationMasks?.[0];
    if (!lm) return null;
    return findBody(view, cust.sex, lm, m?.getAsFloat32Array(), m?.width, m?.height, canvas.width, canvas.height, cust.height || undefined);
  } finally { res.close(); }
}
function draw(src, w, h, max, canvas = document.createElement('canvas')) {
  const k = Math.min(1, max / Math.max(w, h));
  canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
  canvas.getContext('2d').drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// ---------- Bosqichlar: bo'y, old surat, yonbosh surat, natija ----------
// front/side: {canvas, marks, problem}
let cust = null;
function begin() {
  const bad = validate();
  if (bad) { fail(bad); return null; }
  fail('');
  const o = options();
  cust = { sex: o.sex, height: o.mode === 'known' ? o.height : null, how: o.mode === 'known' ? 'yozilgan' : 'o\'lchangan', front: null, side: null, refSet: o.mode !== 'wall', moved: new Set() };
  $('tape').value = '';
  return o;
}
$('open').addEventListener('click', async () => {
  const o = begin();
  if (!o) return;
  if (o.mode === 'ar' && !await measureHeight(o)) return;
  openCamera('front');
});
$('byFile').addEventListener('click', () => { if (begin()) askFile('front'); });
$('byHeight').addEventListener('click', () => { if (begin()) finish(); });

// Telefonning o'lchash imkoniyati (ARCore, WebXR orqali)
async function measureHeight(o) {
  try {
    show('arView');
    const h = await startAR({ root: $('arView'), hint: $('arHint'), num: $('arNum'), cross: $('cross'), mark: $('arMark'), back: $('arBack'), close: $('arClose') });
    if (!h) { show('setup'); return false; }
    cust.height = h - (o.shoes ? SHOE_CM : 0);
    if (cust.sex !== 'bola' && cust.height < ADULT_MIN_CM) { cust.sex = 'bola'; document.querySelector('input[value=bola]').checked = true; cust.switched = true; saveSetup(); }
    return true;
  } catch (e) {
    console.error(e); show('setup');
    fail('O\'lchash rejimi ochilmadi.', ['Play Market\'dan "Google Play Services for AR"ni o\'rnating yoki yangilang.', 'Chrome so\'rasa, kamera va AR uchun ruxsat bering.', 'Bo\'lmasa, "O\'zim yozaman"ni tanlab, bo\'yini lenta bilan o\'lchab yozing.']);
    return false;
  }
}
// Surat qabul qilindi: keyingi bosqichga o'tamiz
function accept(view, shot, live) {
  cust[view] = shot;
  if (view === 'front') {
    const m = shot.marks, H = m.heel - m.top;
    m.refX = Math.min(shot.canvas.width * .95, m.lines.shoulder.r + H * .16); m.refA = m.top + H * .25; m.refB = m.top + H * .75;
    return live ? openCamera('side') : askFile('side');
  }
  finish();
}
function finish() {
  closeCamera(); fail('');
  document.querySelector('input[name=shotView][value=front]').checked = true;
  show('result'); render();
}

// ---------- Jonli kamera va shaffof qolip ----------
let stream = null, timer = 0, step = 'front', goodSince = 0, asking = false;
const FIG = .74; // qolip kadr balandligining shuncha qismini egallaydi
async function openCamera(view) {
  if (asking) return;
  step = view; goodSince = 0;
  $('skip').textContent = view === 'side' ? 'Yonboshsiz' : 'Suratsiz'; $('skip').style.visibility = view === 'side' || (cust.sex === 'bola' && cust.height) ? '' : 'hidden';
  if (!navigator.mediaDevices?.getUserMedia) return noCamera();
  if (!stream) {
    asking = true;
    try {
      store.set('ulcham.asked', Date.now());
      const want = { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } };
      try { stream = await navigator.mediaDevices.getUserMedia(want); }
      catch (e) { // bo'y o'lchangandan keyin kamera bir zum band bo'lib turishi mumkin
        if (e.name !== 'NotReadableError' && e.name !== 'AbortError') throw e;
        await new Promise(r => setTimeout(r, 900));
        stream = await navigator.mediaDevices.getUserMedia(want);
      }
    } catch (e) { return noCamera(e); } finally { store.set('ulcham.asked', 0); asking = false; }
  }
  try {
    const model = await loadModel();
    if (!stream) return;
    if (video.srcObject !== stream) video.srcObject = stream;
    show('live'); hint(START[view]); await video.play();
    clearTimeout(timer); timer = setTimeout(() => tick(model), view === 'side' ? 1200 : 0);
  } catch (e) { closeCamera(); console.error(e); show('setup'); fail('Ilova yuklanmadi. Internetni tekshirib, qayta bosing.'); }
}
const START = { front: '1/2. Mijozni qolipga to\'g\'rilang, old tomoni', side: '2/2. Endi yonboshi bilan tursin, qo\'llari oldinga' };
const policyBlocks = () => document.featurePolicy?.allowsFeature?.('camera') === false;
function noCamera(e) {
  console.warn('camera', e?.name, e?.message);
  askFile(step);
  if (!navigator.mediaDevices?.getUserMedia || policyBlocks())
    return fail('Bu yerda jonli kamera yopiq. Sahifa boshqa ilova ichida ochilgan bo\'lishi mumkin.', ['Havolani nusxalang.', 'Chrome yoki Safari\'ni oching va havolani manzil qatoriga qo\'ying.', PICK], true);
  if (e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError') return fail('Bu qurilmada kamera topilmadi.', [PICK]);
  if (e?.name === 'NotReadableError' || e?.name === 'AbortError') return fail('Kamera band. Uni boshqa ilova ishlatayotgan bo\'lishi mumkin.', ['Kamera ishlatayotgan ilovani yoping.', 'Boshiga qaytib, qayta urining.', PICK]);
  fail('Kameraga ruxsat berilmadi.', [
    'Ruxsat so\'ralsa, "Ruxsat berish"ni (Allow) bosing.',
    'So\'ralmasa: Android\'da Sozlamalar, Ilovalar, Chrome, Ruxsatlar, Kamera. iPhone\'da Sozlamalar, Safari, Kamera.',
    'Sahifa Claude ilovasi ichida ochilgan bo\'lsa, havolani nusxalab Chrome yoki Safari\'da oching.', PICK], true);
}
function closeCamera() { clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; }
function hint(t) { if ($('hint').textContent !== t) $('hint').textContent = t; }

const target = (w, h) => ({ top: h * (1 - FIG) / 2, heel: h * (1 + FIG) / 2, cx: w / 2 });
function drawFigure(w, h, good) {
  if (overlay.width !== w || overlay.height !== h) { overlay.width = w; overlay.height = h; }
  const g = overlay.getContext('2d'), img = figure(step, cust.sex === 'bola', h * FIG, good ? '#6dff8b' : '#ffffff');
  g.clearRect(0, 0, w, h); g.drawImage(img, (w - img.width) / 2, h * (1 - FIG) / 2 - img.pad);
}
const HOLD_MS = 1200, liveCanvas = document.createElement('canvas');
function tick(model) {
  if (!stream) return;
  const w = video.videoWidth, h = video.videoHeight;
  if (w && h) {
    try {
      const r = analyze(model, draw(video, w, h, 640, liveCanvas), step), k = h / liveCanvas.height;
      const m = r && { top: r.marks.top * k, heel: r.marks.heel * k, cx: r.marks.cx * k };
      const problem = !r ? START[step] : alignHint(m, target(w, h)) || r.problem;
      drawFigure(w, h, !problem);
      if (problem) { goodSince = 0; hint(problem); }
      else {
        goodSince ||= performance.now(); hint('Yaxshi, qimirlamang');
        if (performance.now() - goodSince >= HOLD_MS && snap(model)) return;
      }
    } catch (e) { console.error(e); }
  }
  timer = setTimeout(() => tick(model), 90);
}
// Suratga oladi. Odam topilmasa false.
function snap(model) {
  const c = draw(video, video.videoWidth, video.videoHeight, 1600), r = analyze(model, c, step);
  if (!r) { goodSince = 0; hint('Mijoz ko\'rinmadi, qayta urinamiz'); return false; }
  clearTimeout(timer);
  navigator.vibrate?.(80);
  accept(step, { canvas: c, ...r }, true);
  return true;
}
$('snap').addEventListener('click', async () => { if (video.videoWidth && stream) { const m = await loadModel(); if (stream) snap(m); } });
$('skip').addEventListener('click', finish);
$('close').addEventListener('click', () => { closeCamera(); show('setup'); });
document.addEventListener('visibilitychange', () => { if (document.hidden && stream) { closeCamera(); show('setup'); } });

// ---------- Tayyor suratlar ----------
function askFile(view) {
  closeCamera(); step = view; fail(''); show('files');
  $('fileTitle').textContent = view === 'front' ? '1/2. Old tomondan surat' : '2/2. Yonboshdan surat';
  $('fileText').textContent = view === 'front' ? 'Mijoz to\'g\'ri qarab, qo\'llarini tanasidan biroz uzoqda tutib tursin. Boshdan oyoqgacha ko\'rinsin.' : 'Mijoz o\'sha joyda yonboshi bilan tursin, qo\'llarini to\'g\'ri oldinga ko\'tarsin.';
  $('fileSkip').hidden = view === 'front';
  const img = figure(view, cust.sex === 'bola', 560, '#ffffff'), c = $('fileFigure');
  c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0);
}
$('fileSkip').addEventListener('click', finish);
$('fileBack').addEventListener('click', () => { fail(''); show('setup'); });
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
  fail('');
  const url = URL.createObjectURL(f), img = new Image();
  let c;
  try { img.src = url; await img.decode(); c = draw(img, img.naturalWidth, img.naturalHeight, 1600); }
  catch (x) { console.error(x); return fail('Rasm ochilmadi. Boshqa rasm tanlang.'); }
  finally { URL.revokeObjectURL(url); }
  try {
    const model = await loadModel();
    busy('O\'lchanmoqda'); await new Promise(r => setTimeout(r, 30));
    const r = analyze(model, c, step);
    if (!r) return fail('Suratda odam topilmadi. Boshdan oyoqgacha to\'liq ko\'rinadigan surat kerak.');
    accept(step, { canvas: c, ...r }, false);
  } catch (x) { console.error(x); fail('O\'lchab bo\'lmadi. Internetni tekshirib, qayta urinib ko\'ring.'); } finally { busy(''); }
});

// ---------- Natija ----------
const names = (rows, sex, i) => sex === 'bola' ? `${rows[i][0]} (${rows[i][1]})` : `${rows[i][0]} (${rows[i][1]})`;
function render() {
  if (!cust) return;
  const o = options(), sex = cust.sex, child = sex === 'bola', rows = chart[sex], col = COL[sex];
  const v = measure(cust.front?.marks, cust.side?.marks, { ...o, sex, height: cust.height });
  const waiting = !cust.refSet, tape = num('tape'), hasTape = !child && tape >= 60 && tape <= 170;
  const chest = hasTape ? tape : v.chest, tooShort = !child && !waiting && v.height < ADULT_MIN_CM;
  let i = -1, near = '', extra = '';
  if (waiting && !hasTape) near = 'Suratda o\'ngdagi ikki qizil nuqtani devordagi belgining ikki uchiga suring.';
  else if (tooShort) near = `Bo'yi ${fmt(v.height)} sm chiqdi. Bu bola bo'lsa, razmeri bo'yiga qarab tanlanadi.`;
  else if (child) {
    i = rowFor(rows, col.height, v.height);
    if (!rows[i]) near = 'Bu bo\'y bolalar jadvalida yo\'q.';
    else {
      near = (cust.switched ? 'Bo\'yi 150 sm dan past, shuning uchun bolalar jadvali olindi. ' : '') + `Bo'yiga qarab. Yosh taxminiy.${rows[i + 1] ? ` O'sishga: ${names(rows, sex, i + 1)}.` : ''}`;
      extra = `RU razmeri ${rows[i][2]}. Jadvalda ko'krak ${rows[i][col.chest]} sm.`;
      // Suratda ko'krak keyingi razmernikidan ham katta bo'lsa, kattaroq razmerni eslatamiz
      if (v.chest && rows[i + 1] && v.chest > rows[i + 1][col.chest] + 3) extra += ' Suratda ko\'kragi bundan katta chiqdi: kattaroq razmerni ham kiydirib ko\'ring.';
    }
  } else {
    i = rowFor(rows, col.chest, chest);
    if (i < 0) near = 'Ko\'krak jadvaldagi eng kichik razmerdan ham kichik chiqdi. Lenta bilan tekshiring.';
    else if (!rows[i]) near = `Ko'krak ${fmt(chest)} sm: jadvaldagi eng katta razmer ${rows.at(-1)[1]} dan ham katta. Lenta bilan tekshiring.`;
    else {
      const nb = [i - 1, i + 1].filter(j => rows[j]).map(j => names(rows, sex, j)).join(' yoki ');
      near = hasTape ? 'Ust kiyim, lenta bilan o\'lchangan ko\'krak bo\'yicha.' : `Ust kiyim uchun taxminiy razmer. ${nb} ham mos kelishi mumkin.`;
      if (sex === 'erkak') extra = `Ko'ylak yoqasi ${rows[i][5]}. `;
      if (v.waist) {
        const w = rowFor(rows, col.waist, v.waist), b = rows[sex === 'ayol' ? Math.max(w, rowFor(rows, col.hip, v.hip)) : w];
        extra += b ? (sex === 'erkak' ? `Shim: jinsi ${b[4]}, RU ${b[0]}.` : `Shim va yubka: RU ${b[0]} (${b[1]}), EU ${b[2]}.`) : 'Bel jadvaldan tashqarida, shimni kiydirib ko\'ring.';
        if (sex === 'ayol') extra = `Ust kiyim EU ${rows[i][2]}. ` + extra;
      } else extra += 'Shim razmeri uchun yonbosh surat kerak.';
    }
  }
  $('size').textContent = rows[i] ? rows[i][0] : '?'; $('letter').textContent = rows[i] ? rows[i][1] : '';
  $('near').textContent = near; $('extra').textContent = extra; $('extra').hidden = !extra;
  $('toChild').hidden = !tooShort;
  const cells = [[`Bo'y (${cust.how})`, waiting ? null : v.height, '']];
  if (!waiting) for (const [k, t] of [['chest', 'Ko\'krak'], ['waist', 'Bel'], ['hip', 'Son (bo\'ksa)']]) if (v[k] || (k === 'chest' && hasTape)) cells.push(k === 'chest' && hasTape ? [t + ' (lenta)', tape, ''] : [t, v[k], '≈']);
  $('nums').replaceChildren(...cells.map(([t, x, pre]) => {
    const d = document.createElement('div'), dd = Object.assign(document.createElement('dd'), { className: 'num', textContent: x == null ? '?' : `${pre}${fmt(x)} sm` });
    d.append(Object.assign(document.createElement('dt'), { textContent: t }), dd); return d;
  }));
  $('tapeBox').hidden = child || tooShort;
  $('diff').textContent = hasTape && v.chest && !waiting ? `Ilova taxmini ${fmt(v.chest)} sm edi, farqi ${fmt(Math.abs(v.chest - tape))} sm.` : 'Lenta bilan o\'lchangan son aniqroq razmer beradi.';
  const notes = [];
  if (cust.front && !cust.side && !child) notes.push('Yonbosh surat yo\'q, shuning uchun razmer ancha taxminiy.');
  for (const [k, t] of [['front', 'Old surat'], ['side', 'Yonbosh surat']]) if (cust[k]?.problem || cust[k]?.missing) notes.push(`${t}: ${(cust[k].problem || 'tana cheti aniq topilmadi, chiziqlarni qo\'lda to\'g\'rilang').toLowerCase()}.`);
  $('problem').textContent = notes.join(' '); $('problem').hidden = !notes.length;
  $('photoBox').hidden = !cust.front; $('tabs').hidden = !cust.side;
  drawPhoto(waiting ? null : v); drawChart(rows, rows[i] ? i : -1);
}
$('toChild').addEventListener('click', () => { cust.sex = 'bola'; document.querySelector('input[value=bola]').checked = true; saveSetup(); render(); });

// ---------- Belgilarni chizish ----------
function tapeLine(g, x1, y1, x2, y2, u) {
  const len = Math.hypot(x2 - x1, y2 - y1), n = Math.max(1, Math.floor(len / (u * 6)));
  g.save(); g.translate(x1, y1); g.rotate(Math.atan2(y2 - y1, x2 - x1));
  g.fillStyle = '#f9cf1c'; g.fillRect(0, -u * 2, len, u * 4);
  g.fillStyle = '#1a1710';
  for (let i = 0; i <= n; i++) g.fillRect(i * len / n - u * .3, -u * 2, u * .6, i % 5 ? u * 1.6 : u * 3);
  g.restore();
}
function label(g, text, x, y, u, W) {
  g.font = `700 ${u * 12}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  const w = g.measureText(text).width + u * 8;
  x = Math.min(W - w - u * 2, Math.max(u * 2, x));
  g.fillStyle = '#1a1710'; g.fillRect(x, y - u * 8, w, u * 16);
  g.fillStyle = '#f9cf1c'; g.textBaseline = 'middle'; g.fillText(text, x + u * 4, y + u);
}
const photo = $('photo'), PART = { chest: 'ko\'krak', waist: 'bel', hip: 'son', shoulder: 'yelka' };
const viewNow = () => cust?.side ? radio('shotView') : 'front', shotNow = () => cust?.[viewNow()];
const heightX = (m, W) => Math.max(W * .05, m.cx - (m.heel - m.top) * .33);
const usesRef = () => options().mode === 'wall' && viewNow() === 'front';
let drag = null;
function parts() { return !cust.side ? ['shoulder'] : viewNow() === 'side' ? ['chest', 'waist', 'hip'] : ['waist', 'hip']; }
function handles() {
  const { marks: m, canvas } = shotNow(), hx = heightX(m, canvas.width), a = [['top', hx, m.top], ['heel', hx, m.heel]];
  for (const p of parts()) a.push([p + '.l', m.lines[p].l, m.lines[p].y], [p + '.r', m.lines[p].r, m.lines[p].y]);
  if (usesRef()) a.push(['refA', m.refX, m.refA], ['refB', m.refX, m.refB]);
  return a;
}
function drawPhoto(v) {
  const s = shotNow();
  if (!s) return;
  const c = s.canvas, m = s.marks, W = c.width, u = W / (photo.clientWidth || 360) * 1.1, g = photo.getContext('2d'), hx = heightX(m, W);
  photo.width = W; photo.height = c.height; g.drawImage(c, 0, 0);
  g.strokeStyle = '#f9cf1c'; g.lineWidth = u; g.setLineDash([u * 4, u * 3]);
  g.beginPath(); for (const y of [m.top, m.heel]) { g.moveTo(hx, y); g.lineTo(m.cx, y); } g.stroke(); g.setLineDash([]);
  tapeLine(g, hx, m.top, hx, m.heel, u);
  for (const p of parts()) { const q = m.lines[p]; tapeLine(g, q.l, q.y, q.r, q.y, u); label(g, PART[p], q.r + u * 9, q.y, u, W); }
  if (v) label(g, `${fmt(v.height)} sm`, hx - u * 16, (m.top + m.heel) / 2, u, W);
  if (usesRef()) { g.strokeStyle = '#c4261d'; g.lineWidth = u * 2; g.beginPath(); g.moveTo(m.refX, m.refA); g.lineTo(m.refX, m.refB); g.stroke(); label(g, 'belgi', m.refX - u * 16, (m.refA + m.refB) / 2, u, W); }
  for (const [, x, y] of handles()) { g.beginPath(); g.arc(x, y, u * 5.5, 0, 7); g.fillStyle = '#c4261d'; g.fill(); g.lineWidth = u * 1.6; g.strokeStyle = '#fff'; g.stroke(); }
  if (drag) { // lupa: barmoq ostidagi joyni kattalashtirib ko'rsatadi
    const [id, x, y] = handles().find(h => h[0] === drag.id), R = u * 55, vertical = id.includes('.');
    const lx = x < W / 2 ? W - R - u * 8 : R + u * 8, ly = R + u * 8, sx = id === 'top' || id === 'heel' ? m.cx : x;
    g.save(); g.beginPath(); g.arc(lx, ly, R, 0, 7); g.clip(); g.fillStyle = '#0b0a07'; g.fillRect(lx - R, ly - R, 2 * R, 2 * R);
    g.drawImage(c, sx - R / 3, y - R / 3, R * 2 / 3, R * 2 / 3, lx - R, ly - R, 2 * R, 2 * R);
    g.fillStyle = '#c4261d'; vertical ? g.fillRect(lx - u * .7, ly - R, u * 1.4, 2 * R) : g.fillRect(lx - R, ly - u * .7, 2 * R, u * 1.4);
    g.restore(); g.beginPath(); g.arc(lx, ly, R, 0, 7); g.lineWidth = u * 3; g.strokeStyle = '#f9cf1c'; g.stroke();
  }
}
const toImage = e => { const r = photo.getBoundingClientRect(), k = photo.width / r.width; return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k, k }; };
function nearest(p) {
  const best = handles().map(h => ({ id: h[0], dx: h[1] - p.x, dy: h[2] - p.y, d: Math.hypot(h[1] - p.x, h[2] - p.y) })).sort((a, b) => a.d - b.d)[0];
  return best.d < 30 * p.k ? best : null;
}
// Sahifa surilishini faqat barmoq belgi ustida bo'lganda to'xtatamiz
photo.addEventListener('touchstart', e => { if (shotNow() && nearest(toImage(e.touches[0]))) e.preventDefault(); }, { passive: false });
photo.addEventListener('pointerdown', e => { if (!shotNow()) return; drag = nearest(toImage(e)); if (drag) { photo.setPointerCapture(e.pointerId); render(); } });
photo.addEventListener('pointermove', e => {
  if (!drag) return;
  const p = toImage(e), m = shotNow().marks, x = Math.min(photo.width, Math.max(0, p.x + drag.dx)), y = Math.min(photo.height, Math.max(0, p.y + drag.dy)), gap = photo.height * .02;
  const [name, side] = drag.id.split('.');
  if (side) { const q = m.lines[name]; q[side] = side === 'l' ? Math.min(x, q.r - gap) : Math.max(x, q.l + gap); }
  else if (name === 'top') m.top = Math.min(y, m.heel - gap);
  else if (name === 'heel') m.heel = Math.max(y, m.top + gap);
  else { m[name] = y; m.refX = x; cust.moved.add(name); if (cust.moved.size === 2 && Math.abs(m.refB - m.refA) > gap) cust.refSet = true; }
  render();
});
for (const t of ['pointerup', 'pointercancel']) photo.addEventListener(t, () => { if (drag) { drag = null; render(); } });
for (const e of document.querySelectorAll('input[name=shotView]')) e.addEventListener('change', render);
$('tape').addEventListener('input', render);
$('again').addEventListener('click', () => { cust = null; $('height').value = ''; photo.width = photo.height = 1; show('setup'); });
addEventListener('resize', () => { if (cust && !$('result').hidden) render(); });

// ---------- Razmer jadvali ----------
function drawChart(rows, on) {
  const body = $('chart'), sex = cust.sex;
  $('chartNote').textContent = (sex === 'bola' ? '' : 'Ko\'krak, bel va son: shu razmerga to\'g\'ri keladigan eng katta sm. ') + 'O\'zgartirsangiz, shu telefonda saqlanadi.';
  if (body.dataset.sex !== sex || !body.childElementCount) {
    body.dataset.sex = sex;
    $('chartHead').replaceChildren(...COLUMNS[sex].map(t => Object.assign(document.createElement('th'), { textContent: t })));
    body.replaceChildren(...rows.map((r, i) => {
      const tr = document.createElement('tr');
      r.forEach((v, j) => {
        const isNum = typeof DEFAULT_CHART[sex][i][j] === 'number';
        const inp = Object.assign(document.createElement('input'), { value: v, inputMode: isNum ? 'decimal' : 'text', maxLength: 10 });
        inp.setAttribute('aria-label', `${COLUMNS[sex][j]} ${i + 1}`);
        inp.addEventListener('change', () => {
          const n = parseFloat(inp.value.replace(',', '.'));
          if (isNum && !(n > 0)) { inp.value = rows[i][j]; return; }
          rows[i][j] = isNum ? n : inp.value.trim(); store.set('ulcham.chart2', chart); render();
        });
        tr.insertCell().append(inp);
      });
      return tr;
    }));
  }
  [...body.rows].forEach((r, i) => r.classList.toggle('on', i === on));
}
$('reset').addEventListener('click', () => { chart = structuredClone(DEFAULT_CHART); store.set('ulcham.chart2', chart); $('chart').replaceChildren(); render(); });

// Kameraga ruxsat berilganda sahifa qayta yuklanishi mumkin: davom etishni eslatamiz
if (Date.now() - store.get('ulcham.asked', 0) < 60000) { store.set('ulcham.asked', 0); if (!policyBlocks()) fail('Ruxsat bergan bo\'lsangiz, tugmani yana bir marta bosing.'); }
