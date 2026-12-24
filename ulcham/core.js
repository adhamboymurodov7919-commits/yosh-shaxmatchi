// Hisob-kitob qismi: DOM'ga bog'liq emas, alohida tekshirsa bo'ladi.

// ANSUR II (4082 erkak, 1986 ayol) bo'yicha chiziqli regressiya:
// ko'krak = a + b*bo'y + c*yelka (hammasi sm; yelka = deltasimon mushaklar orasidagi tashqi kenglik).
export const MODEL = {
  erkak: { a: -9.925, b: -0.043, c: 2.417 },
  ayol: { a: -5.016, b: -0.049, c: 2.393 },
};
export const SHOE_CM = 2.5;
export const BODY_OFFSET_M = 0.12; // devorga suyangan odamning o'rta tekisligi devordan shuncha oldinda

// [ko'krak aylanasi (sm), raqam, harf]
export const DEFAULT_CHART = {
  erkak: [[84,42,'XXS'],[88,44,'XS'],[92,46,'S'],[96,48,'M'],[100,50,'L'],[104,52,'L'],[108,54,'XL'],[112,56,'XXL'],[116,58,'XXL'],[120,60,'3XL'],[124,62,'3XL'],[128,64,'4XL'],[132,66,'5XL']],
  ayol: [[80,40,'XS'],[84,42,'XS'],[88,44,'S'],[92,46,'M'],[96,48,'M'],[100,50,'L'],[104,52,'XL'],[108,54,'XL'],[112,56,'XXL'],[116,58,'3XL'],[120,60,'3XL'],[124,62,'4XL']],
};

// Bolalar razmeri bo'yga teng: [bo'yi shu sm gacha, razmer, taxminiy yosh]
DEFAULT_CHART.bola = [[62,62,'3 oy'],[68,68,'6 oy'],[74,74,'9 oy'],[80,80,'1 yosh'],[86,86,'1,5 yosh'],[92,92,'2 yosh'],[98,98,'3 yosh'],[104,104,'4 yosh'],[110,110,'5 yosh'],[116,116,'6 yosh'],[122,122,'7 yosh'],[128,128,'8 yosh'],[134,134,'9 yosh'],[140,140,'10 yosh'],[146,146,'11 yosh'],[152,152,'12 yosh'],[158,158,'13 yosh'],[164,164,'14 yosh']];
export const ADULT_MIN_CM = 150;

// Bola uchun bo'yidan kichik bo'lmagan birinchi razmer (1 sm gacha farq kechiriladi)
export function childIndex(chart, height) {
  if (height < chart[0][0] - 12) return null;
  const i = chart.findIndex(r => r[0] >= height - 1);
  return i < 0 ? null : i;
}

// ---- AR geometriyasi. O'qlar metrda, y yuqoriga qaragan. ----
// Kadr markazidan chiqqan nur: view.transform.matrix va projectionMatrix'dan
export function centerRay(m, p) {
  const x = p[8] / p[0], y = p[9] / p[5], d = [0, 1, 2].map(i => m[i] * x + m[4 + i] * y - m[8 + i]), l = Math.hypot(...d);
  return { o: [m[12], m[13], m[14]], d: d.map(v => v / l) };
}
// Mijoz turgan joydan o'tgan, kameraga qaragan tik tekislik
export function facingPlane(foot, eye) {
  const x = foot[0] - eye[0], z = foot[2] - eye[2], l = Math.hypot(x, z);
  return { foot, n: [x / l, 0, z / l], u: [-z / l, 0, x / l], dist: l };
}
// Nur tekislikni qayerda kesadi: {x: yon tomonga, y: poldan balandlik}, metrda
export function onPlane(plane, ray) {
  const { foot, n, u } = plane, k = ray.d[0] * n[0] + ray.d[2] * n[2];
  if (k < 0.05) return null;
  const t = ((foot[0] - ray.o[0]) * n[0] + (foot[2] - ray.o[2]) * n[2]) / k, q = ray.o.map((v, i) => v + ray.d[i] * t);
  return { x: (q[0] - foot[0]) * u[0] + (q[2] - foot[2]) * u[2], y: q[1] - foot[1] };
}

export function chestFrom(sex, height, shoulder) {
  const m = MODEL[sex];
  return m.a + m.b * height + m.c * shoulder;
}

// Eng yaqin qator. Jadval chegarasidan 3 sm dan ko'p chiqsa null.
export function sizeIndex(chart, chest) {
  let best = -1, d = Infinity;
  chart.forEach((r, i) => { const x = Math.abs(r[0] - chest); if (x < d) { d = x; best = i; } });
  return d <= 3 || (chest > chart[0][0] && chest < chart.at(-1)[0]) ? best : null;
}

// marks: rasm pikselida {top, heel, left, right, refA, refB}
export function measure(marks, o) {
  const span = marks.heel - marks.top, shoe = o.shoes ? SHOE_CM : 0;
  let scale, height;
  if (o.mode === 'known') {
    height = o.height;
    scale = span / (height + shoe);
  } else {
    const wall = Math.abs(marks.refB - marks.refA) / o.refCm;
    scale = wall * o.distance / (o.distance - BODY_OFFSET_M);
    height = span / scale - shoe;
  }
  const shoulder = (marks.right - marks.left) / scale;
  return { scale, height, shoulder, chest: chestFrom(o.sex, height, shoulder) };
}

// Niqob (0..1) va 33 nuqtadan bosh tepasi, tovon va yelkaning tashqi chetlarini topadi.
export function findMarks(lm, mask, mw, mh, w, h) {
  const px = i => ({ x: lm[i].x * w, y: lm[i].y * h });
  const ls = px(11), rs = px(12), nose = px(0), hl = px(29), hr = px(30);
  const heel = (hl.y + hr.y) / 2, cx = (ls.x + rs.x) / 2, sy = (ls.y + rs.y) / 2;
  const joint = Math.abs(ls.x - rs.x), body = heel - nose.y;
  const at = (x, y) => !mask ? 0 : mask[Math.min(mh - 1, Math.max(0, y)) * mw + Math.min(mw - 1, Math.max(0, x))];
  const kx = mw / w, ky = mh / h, T = 0.5;

  // Bosh tepasi: burun ustidagi tor ustunlarda yuqoriga
  let top = Infinity;
  const half = Math.max(1, Math.round(joint * 0.12 * kx)), nx = Math.round(nose.x * kx);
  for (let x = nx - half; mask && x <= nx + half; x++) {
    let y = Math.round(nose.y * ky);
    while (y > 0 && at(x, y - 1) >= T) y--;
    top = Math.min(top, y);
  }
  // Yelka: bo'g'imdan sal pastgacha bo'lgan qatorlarda eng keng joy
  let left = null, right = null, rowY = sy, bestW = 0;
  const edge = (x, y, s) => {
    while (x > 0 && x < mw - 1 && at(x + s, y) >= T) x += s;
    const a = at(x, y), b = at(x + s, y);
    return x + s * (a > b ? Math.min(1, Math.max(0, (a - T) / (a - b))) : 0);
  };
  for (let y = Math.round(sy * ky); mask && y <= Math.round((sy + body * 0.045) * ky); y++) {
    const c = Math.round(cx * kx);
    if (at(c, y) < T) continue;
    const l = edge(c, y, -1), r = edge(c, y, 1);
    if (r - l > bestW) { bestW = r - l; left = (l + 0.5) / kx; right = (r + 0.5) / kx; rowY = y / ky; }
  }
  // Tovon yerga tekkan joy. Model tovonni balandroq qo'yadi, poyabzal uchi esa kameraga yaqin bo'lgani
  // uchun pastroq ko'rinadi: 3 m dan, ko'krak balandligidan olinganda bu farq bo'yning taxminan 7 foizi.
  let floor = heel;
  if (mask) {
    let low = 0;
    const limit = Math.min(mh - 1, Math.round((Math.max(px(31).y, px(32).y) + body * 0.05) * ky));
    for (const i of [29, 30, 31, 32]) for (let y = limit; y > heel * ky; y--) if (at(Math.round(px(i).x * kx), y) >= T) { low = Math.max(low, y); break; }
    if (low) floor = Math.max(heel, low / ky - body * 1.08 * 0.07);
  }
  const maskOk = left !== null && right - left > joint * 0.95 && right - left < joint * 1.9 && top < nose.y * ky;
  if (!maskOk) { left = cx - joint * 0.62; right = cx + joint * 0.62; rowY = sy; }
  const topPx = Number.isFinite(top) ? top / ky : nose.y - body * 0.085;

  // Turish holati bo'yicha ogohlantirish
  let problem = null;
  const vis = i => lm[i].visibility ?? 1;
  const feet = Math.max(px(31).y, px(32).y, hl.y, hr.y);
  if (topPx <= h * 0.004) problem = 'Bosh kadrga sig\'madi. Biroz orqaga yuring.';
  else if (feet >= h * 0.995 || Math.min(vis(29), vis(30)) < 0.4) problem = 'Oyoqlar ko\'rinmayapti. Biroz orqaga yuring.';
  else if (body < h * 0.4) problem = 'Mijoz juda uzoqda. Yaqinroq keling.';
  else if (joint / (heel - topPx) < 0.15) problem = 'Mijoz kameraga to\'g\'ri qarab tursin.';
  else if (px(13).y < ls.y + body * 0.08 || px(14).y < rs.y + body * 0.08) problem = 'Mijoz qo\'llarini tushirib tursin.';
  else if (Math.min(px(25).y - px(23).y, px(26).y - px(24).y) < body * 0.16) problem = 'Mijoz tik tursin.';
  else if (!maskOk) problem = 'Yelka cheti aniq topilmadi. Belgini qo\'lda suring.';
  return { marks: { top: topPx, heel: floor, left, right, rowY, cx }, problem, maskOk };
}
