// Hisob-kitob qismi: DOM'ga bog'liq emas, alohida tekshirsa bo'ladi. Uzunliklar sm da.

export const SHOE_CM = 2.5;
export const ADULT_MIN_CM = 150;

// ---------- Razmer jadvallari ----------
// Manba: "Kiyim o'lchamlari jadvali (O'zbekiston)". Har qatorda oraliqning yuqori chegarasi turadi,
// pastki chegara oldingi qatordan kelib chiqadi. Ikki qator orasiga tushsa, kattarog'i olinadi.
export const COLUMNS = {
  erkak: ['RU', 'Harf', 'Ko\'krak', 'Bel', 'Jinsi', 'Yoqa'],
  ayol: ['RU', 'Harf', 'EU', 'Ko\'krak', 'Bel', 'Son'],
  bola: ['Bo\'y', 'Yosh', 'RU', 'Ko\'krak'],
};
export const DEFAULT_CHART = {
  erkak: [['44','XXS',89,73,'28','37'],['46','XS',93,77,'30','38'],['48','S',97,83,'32','39'],['50','M',101,89,'33–34','40–41'],['52','L',105,95,'36','42'],['54','XL',109,101,'38','43–44'],['56','XXL',113,107,'40','45'],['58','3XL',117,113,'42','46'],['60','4XL',121,119,'44','47']],
  ayol: [['40','XXS','34',81,63,89],['42','XS','36',85,67,93],['44','S','38',89,71,97],['46','M','40',93,75,101],['48','L','42',97,79,105],['50','XL','44',102,84,110],['52','XXL','46',107,89,115],['54','3XL','48',113,95,121],['56','4XL','50',119,101,127]],
  bola: [[56,'0–2 oy','18',36],[62,'2–4 oy','20',40],[68,'4–6 oy','22',44],[74,'6–9 oy','24',48],[80,'9–12 oy','24–26',52],[86,'12–18 oy','26',52],[92,'1,5–2 yosh','28',54],[98,'2–3 yosh','28–30',55],[104,'3–4 yosh','30',56],[110,'4–5 yosh','30–32',58],[116,'5–6 yosh','32',60],[122,'6–7 yosh','32–34',62],[128,'7–8 yosh','34',64],[134,'8–9 yosh','34–36',67],[140,'9–10 yosh','36',70],[146,'10–11 yosh','38',73],[152,'11–12 yosh','38–40',76],[158,'12–13 yosh','40',80],[164,'13–14 yosh','42',84]],
};
export const COL = { erkak: { chest: 2, waist: 3 }, ayol: { chest: 3, waist: 4, hip: 5 }, bola: { height: 0, chest: 3 } };

// Yuqori chegarasi qiymatdan kichik bo'lmagan birinchi qator. Jadvaldan tashqarida: -1 (kichik), rows.length (katta)
export function rowFor(rows, col, value) {
  const v = Math.round(value);
  if (v < rows[0][col] - 7) return -1;
  const i = rows.findIndex(r => r[col] >= v);
  return i < 0 ? rows.length : i;
}

// ---------- Tana aylanalari ----------
// ANSUR II (4082 erkak, 1986 ayol) bo'yicha chiziqli formulalar.
// Bel, bo'ksa va bitta son (thigh, bo'ksa eni va qalinligidan): a + b*en + c*qalinlik + d*bo'y.
// Ko'krak: a + b*bo'y + c*ko'krak qalinligi + d*bel eni + e*bel qalinligi. Ko'krak eni ataylab olinmagan:
// old suratda qo'l va qo'ltiq uni buzadi, bazadagi eni esa siluetdagidan boshqacha o'lchangan.
const GIRTH = {
  erkak: { chest: [19.122, 0.036, 2.095, 0.689, 0.198], waist: [1.084, 1.664, 1.633, -0.001], hip: [2.354, 1.801, 1.332, 0.026], thigh: [1.058, 0.925, 1.316, -0.016] },
  ayol: { chest: [15.74, 0.033, 2.314, 0.485, 0.084], waist: [3.049, 1.777, 1.402, -0.001], hip: [2.029, 1.816, 1.248, 0.042], thigh: [-2.188, 0.938, 1.235, 0.011] },
};
// Yonbosh surat bo'lmasa, faqat old suratdan (ancha noaniq): a + b*bo'ksa eni + c*bel eni + d*bo'y
const FRONT = {
  erkak: { chest: [26.781, 0.228, 2.024, 0.029], waist: [1.339, 0.14, 3.027, -0.062], hip: [5.163, 2.121, 0.677, 0.008], thigh: [3.782, 1.261, 0.653, -0.035] },
  ayol: { chest: [24.498, 0.304, 1.85, 0.024], waist: [7.55, 0.001, 2.922, -0.056], hip: [5.446, 2.296, 0.378, 0.025], thigh: [1.104, 1.459, 0.327, -0.006] },
};
// Elka kengligi suyakdan suyakkacha (kiyim choki turadigan joy). Model yelka bo'g'imining markazini topadi,
// suyak uchi undan tashqarida: 3D odamlarda va ANSUR II o'rtachasida nisbat 1,13
const ACROMIAL = 1.13;

// d: {chestD, navelW, navelD, waistW, waistD, hipW, hipD}, sm. Bolani 176 sm li kattaga mutanosib kattalashtirib hisoblaymiz.
export function girths(sex, height, d) {
  const k = sex === 'bola' ? 176 / height : 1, g = GIRTH[sex === 'bola' ? 'erkak' : sex], h = height * k, c = g.chest;
  const two = (m, w, t) => (m[0] + m[1] * w * k + m[2] * t * k + m[3] * h) / k;
  return {
    chest: (c[0] + c[1] * h + c[2] * d.chestD * k + c[3] * d.navelW * k + c[4] * d.navelD * k) / k,
    waist: two(g.waist, d.waistW, d.waistD), hip: two(g.hip, d.hipW, d.hipD), thigh: two(g.thigh, d.hipW, d.hipD),
  };
}
export function frontGirths(sex, height, waistW, hipW) {
  const k = sex === 'bola' ? 176 / height : 1, g = FRONT[sex === 'bola' ? 'erkak' : sex];
  return Object.fromEntries(Object.entries(g).map(([p, m]) => [p, (m[0] + (m[1] * hipW + m[2] * waistW + m[3] * height) * k) / k]));
}

// ---------- AR geometriyasi (metr, y yuqoriga) ----------
// Kadr markazidan chiqqan nur: view.transform.matrix va projectionMatrix'dan
export function centerRay(m, p) {
  const x = p[8] / p[0], y = p[9] / p[5], d = [0, 1, 2].map(i => m[i] * x + m[4 + i] * y - m[8 + i]), l = Math.hypot(...d);
  return { o: [m[12], m[13], m[14]], d: d.map(v => v / l) };
}
// Mijoz turgan joydan o'tgan, kameraga qaragan tik tekislik
export function facingPlane(foot, eye) {
  const x = foot[0] - eye[0], z = foot[2] - eye[2], l = Math.hypot(x, z);
  return { foot, n: [x / l, 0, z / l], u: [-z / l, 0, x / l] };
}
// Nur tekislikni qayerda kesadi: {x: yon tomonga, y: poldan balandlik}
export function onPlane({ foot, n, u }, ray) {
  const k = ray.d[0] * n[0] + ray.d[2] * n[2];
  if (k < 0.05) return null;
  const t = ((foot[0] - ray.o[0]) * n[0] + (foot[2] - ray.o[2]) * n[2]) / k, q = ray.o.map((v, i) => v + ray.d[i] * t);
  return { x: (q[0] - foot[0]) * u[0] + (q[2] - foot[2]) * u[2], y: q[1] - foot[1] };
}

// ---------- Suratdan belgilar ----------
// O'lchov joylarining poldan balandligi, bo'yga nisbatan (ANSUR II o'rtachasi)
const LEVEL = { chest: 0.733, waist: 0.601, hip: 0.508 };
const FOCAL = 0.8; // orqa kameraning odatdagi fokusi, kadrning uzun tomoniga nisbatan

// view: 'front' | 'side'. lm: 33 nuqta (0..1), mask: 0..1 qiymatlar, w,h: surat o'lchami, heightCm: taxminiy bo'y
export function findBody(view, sex, lm, mask, mw, mh, w, h, heightCm = 165) {
  const px = i => ({ x: lm[i].x * w, y: lm[i].y * h }), mid = (a, b) => ({ x: (px(a).x + px(b).x) / 2, y: (px(a).y + px(b).y) / 2 });
  const kx = mw / w, ky = mh / h, T = 0.5;
  const at = (x, y) => mask && x >= 0 && y >= 0 && x < mw && y < mh ? mask[y * mw + x] : 0;
  const sh = mid(11, 12), hp = mid(23, 24), an = mid(27, 28), nose = px(0), ear = mid(7, 8);
  const joint = Math.abs(px(11).x - px(12).x), body = Math.max(px(29).y, px(30).y) - nose.y;

  // Bosh tepasi va eng pastki nuqta niqobdan olinadi: nuqtalar bu joylarda yanglishishi mumkin
  let top = ear.y - body * 0.075, low = Math.max(...[29, 30, 31, 32].map(i => px(i).y));
  if (mask) {
    const span = (low - top) * 0.3, x0 = Math.max(0, Math.round((hp.x - span) * kx)), x1 = Math.min(mw - 1, Math.round((hp.x + span) * kx)), min = Math.max(2, body * 0.02 * kx);
    const solid = y => { let n = 0; for (let x = x0; x <= x1; x++) if (at(x, y) >= T && ++n >= min) return true; return false; };
    let a = 0, b = mh - 1;
    while (a < b && !solid(a)) a++;
    while (b > a && !solid(b)) b--;
    if (b - a > mh * 0.2) { top = a / ky; low = (b + 1) / ky; }
  }
  // Poyabzalning kameraga yaqin qismi suratda pastroq tushadi, shuni perspektiva bilan qaytaramiz:
  // telefon tik ushlangan deb, ufq kadr o'rtasida.
  const dist = FOCAL * Math.max(w, h) * heightCm / 100 / (low - top), near = (view === 'front' ? 0.2 : 0.1) * heightCm / 176;
  const floor = low - Math.max(0, low - h / 2) * near / Math.max(1, dist), H = floor - top;

  // Bir qatorda tananing ikki cheti
  const axis = y => y <= sh.y ? sh.x : y >= hp.y ? hp.x : sh.x + (hp.x - sh.x) * (y - sh.y) / (hp.y - sh.y);
  const edge = (x, y, s) => {
    while (at(x + s, y) >= T) x += s;
    const a = at(x, y), b = at(x + s, y);
    return x + 0.5 + s * (a > b ? (a - T) / (a - b) : 0);
  };
  const run = y => {
    const r = Math.round(y * ky), c = Math.round(axis(y) * kx);
    return at(c, r) < T ? null : { l: edge(c, r, -1) / kx, r: edge(c, r, 1) / kx, y };
  };
  let armsClose = false;
  // Qo'l tanaga yopishgan bo'lsa, chetni qo'l chizig'ining ichki tomonida to'xtatamiz
  const cutArms = q => {
    for (const [s, e, wr] of [[11, 13, 15], [12, 14, 16]]) {
      const [a, b] = q.y < px(e).y ? [px(s), px(e)] : [px(e), px(wr)];
      if (q.y > px(wr).y || Math.abs(b.y - a.y) < 1) continue;
      const x = a.x + (b.x - a.x) * (q.y - a.y) / (b.y - a.y), inner = H * 0.026;
      if (x > axis(q.y) && x - inner < q.r) { q.r = x - inner; armsClose = true; }
      if (x < axis(q.y) && x + inner > q.l) { q.l = x + inner; armsClose = true; }
    }
    return q;
  };
  const lines = {}, guess = view === 'front' ? { waist: 0.185, hip: 0.2 } : { chest: 0.147, waist: 0.135, hip: 0.142 };
  let missing = !mask, navel = null;
  const row = f => { const q = run(floor - f * H); return q && view === 'front' ? cutArms(q) : q; };
  for (const part of Object.keys(guess)) {
    const y = floor - LEVEL[part] * H;
    let q = row(LEVEL[part]);
    if (part === 'chest') { // oldinga ko'tarilgan qo'l ko'krakning old chetini yopadi: pastdan yuqoriga yurib, chet sakraguncha olamiz
      const good = { l: null, r: null };
      for (let f = 0.67; f <= LEVEL.chest + 0.001; f += 0.004) {
        const t = row(f);
        if (!t) break;
        for (const e of ['l', 'r']) {
          if (good[e] === null) good[e] = { x: t[e], on: true };
          else if (good[e].on && Math.abs(t[e] - good[e].x) < H * 0.011) good[e].x = t[e];
          else good[e].on = false;
        }
      }
      if (good.l && good.r) q = { l: good.l.x, r: good.r.x, y };
    }
    if (!q || q.r - q.l < H * 0.05 || q.r - q.l > H * 0.42) { q = { l: axis(y) - H * guess[part] / 2, r: axis(y) + H * guess[part] / 2, y }; missing = true; }
    if (part === 'waist') {
      navel = { ...q };
      if (sex === 'ayol') for (let f = 0.61; f < 0.68; f += 0.01) { const t = row(f); if (t && t.r - t.l < q.r - q.l) q = t; } // ayollar jadvalida bel eng ingichka joydan
    }
    lines[part] = q;
  }
  if (view === 'front') {
    const half = joint * ACROMIAL / 2;
    lines.shoulder = { l: sh.x - half, r: sh.x + half, y: sh.y - H * 0.025 };
  }

  let problem = null;
  const vis = i => lm[i].visibility ?? 1, ratio = joint / H;
  if (top <= h * 0.004) problem = 'Bosh kadrga sig\'madi. Orqaroq yuring';
  else if (low >= h * 0.995 || Math.max(vis(29), vis(30)) < 0.4) problem = 'Oyoqlar ko\'rinmayapti. Orqaroq yuring';
  else if (hp.y - sh.y < H * 0.2 || an.y - hp.y < H * 0.33) problem = 'Mijoz tik tursin';
  else if (view === 'front' && ratio < 0.15) problem = 'Mijoz kameraga to\'g\'ri qarab tursin';
  else if (view === 'side' && ratio > 0.12) problem = 'Mijoz yonboshi bilan tursin';
  else if (view === 'front' && armsClose) problem = 'Qo\'llarini tanasidan biroz uzoqlashtirsin';
  else if (view === 'side' && [15, 16].some(i => vis(i) > 0.6 && (Math.abs(px(i).x - sh.x) < H * 0.15 || px(i).y > sh.y + H * 0.14))) problem = 'Qo\'llarini to\'g\'ri oldinga ko\'tarsin';
  return { marks: { top, heel: floor, cx: view === 'front' ? sh.x : hp.x, lines, navel }, problem, missing };
}

// Suratdagi odam qolipga tushdimi? target: {top, heel, cx} piksel
export function alignHint(m, target) {
  const T = target.heel - target.top, H = m.heel - m.top, k = H / T;
  if (k < 0.9) return 'Yaqinroq keling';
  if (k > 1.09) return 'Orqaroq yuring';
  const dx = (m.cx - target.cx) / T, dy = ((m.top + m.heel) - (target.top + target.heel)) / 2 / T;
  if (Math.abs(dx) > 0.07) return dx > 0 ? 'Telefonni o\'ngroqqa buring' : 'Telefonni chaproqqa buring';
  if (Math.abs(dy) > 0.05) return dy > 0 ? 'Telefonni pastroqqa qarating' : 'Telefonni balandroqqa qarating';
  return null;
}

// Yakuniy o'lchovlar. front, side: marks. o: {sex, height, shoes}
export function measure(front, side, o) {
  const shoe = o.shoes ? SHOE_CM : 0, out = { height: o.height };
  if (!front) return out;
  const scale = (front.heel - front.top) / (o.height + shoe);
  const len = (q, s) => (q.r - q.l) / s;
  out.shoulder = len(front.lines.shoulder, scale);
  if (side) {
    const s2 = (side.heel - side.top) / (out.height + shoe);
    // Bel chizig'i qo'lda surilsa, kindik qatoridagi en ham shu nisbatda o'zgaradi
    const ratio = m => { m.auto ??= m.lines.waist.r - m.lines.waist.l; return (m.lines.waist.r - m.lines.waist.l) / m.auto; };
    Object.assign(out, girths(o.sex, out.height, {
      chestD: len(side.lines.chest, s2), navelW: len(front.navel, scale) * ratio(front), navelD: len(side.navel, s2) * ratio(side),
      waistW: len(front.lines.waist, scale), waistD: len(side.lines.waist, s2), hipW: len(front.lines.hip, scale), hipD: len(side.lines.hip, s2),
    }));
  } else Object.assign(out, frontGirths(o.sex, out.height, len(front.lines.waist, scale), len(front.lines.hip, scale)));
  return out;
}
