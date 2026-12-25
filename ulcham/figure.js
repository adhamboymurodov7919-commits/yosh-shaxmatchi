// Kameradagi shaffof odam qolipi. Birlik: bo'y = 1, x markazdan, y bosh tepasidan pastga.
const TORSO = [[.1,.03],[.15,.031],[.168,.045],[.183,.09],[.2,.122],[.245,.094],[.3,.084],[.36,.08],[.4,.082],[.45,.092],[.495,.1],[.54,.097]];
const LEG_OUT = [[.6,.092],[.72,.074],[.8,.072],[.9,.056],[.955,.05],[.985,.07],[1,.07]], LEG_IN = [[1,.018],[.955,.018],[.8,.022],[.72,.02],[.6,.01],[.535,0]];
const SIDE_FRONT = [[.1,.024],[.145,.026],[.18,.04],[.225,.066],[.265,.078],[.33,.07],[.4,.068],[.46,.064],[.52,.06],[.6,.056],[.72,.044],[.8,.034],[.92,.026],[.955,.05],[.98,.1],[1,.102]];
const SIDE_BACK = [[1,-.05],[.97,-.052],[.93,-.036],[.8,-.052],[.72,-.034],[.6,-.052],[.5,-.082],[.45,-.074],[.4,-.056],[.33,-.062],[.265,-.072],[.21,-.066],[.17,-.044],[.14,-.034],[.1,-.034]];

// Bolaning boshi kattaroq, yelkasi pastroq
const mapY = (y, child) => !child ? y : y <= .13 ? y * 1.32 : .1716 + (y - .13) * (1 - .1716) / .87;

function smooth(p, pts) {
  const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = pts.length;
  p.moveTo(...m(pts[n - 1], pts[0]));
  for (let i = 0; i < n; i++) p.quadraticCurveTo(...pts[i], ...m(pts[i], pts[(i + 1) % n]));
  p.closePath();
}
function shape(g, view, child) {
  const Y = y => mapY(y, child), k = child ? 1.06 : 1, hs = child ? 1.32 : 1, body = new Path2D();
  g.lineCap = g.lineJoin = 'round';
  if (view === 'front') {
    const right = [...TORSO, ...LEG_OUT, ...LEG_IN].map(([y, x]) => [x * k, Y(y)]);
    smooth(body, [...right, ...right.slice(0, -1).reverse().map(([x, y]) => [-x, y])]);
    g.fill(body);
    for (const s of [-1, 1]) for (const [w, ...pts] of [[.052, [.104, .212], [.12, .235]], [.046, [.12, .235], [.172, .36]], [.041, [.172, .36], [.214, .48]], [.038, [.214, .48], [.23, .53]]]) {
      g.lineWidth = w * k; g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](s * x * k, Y(y))); g.stroke();
    }
    g.beginPath(); g.ellipse(0, .066 * hs, .046 * hs, .066 * hs, 0, 0, 7); g.fill();
  } else {
    g.lineWidth = .044 * k; g.beginPath(); g.moveTo(-.005, Y(.215)); g.lineTo(.17, Y(.222)); g.stroke(); g.lineWidth = .036 * k; g.beginPath(); g.moveTo(.17, Y(.222)); g.lineTo(.335, Y(.222)); g.stroke(); // oldinga ko'tarilgan qo'l
    smooth(body, [...SIDE_FRONT, ...SIDE_BACK].map(([y, x]) => [x * k, Y(y)]));
    g.fill(body);
    g.beginPath(); g.ellipse(.008, .066 * hs, .058 * hs, .066 * hs, 0, 0, 7); g.fill();
    g.beginPath(); g.moveTo(.06 * hs, .07 * hs); g.lineTo(.074 * hs, .083 * hs); g.lineTo(.055 * hs, .092 * hs); g.fill();
  }
}

const cache = {};
// Qolipni tayyor rasm qilib qaytaradi: ichi shaffof, cheti aniq
export function figure(view, child, H, color) {
  const key = [view, child, Math.round(H), color].join();
  if (cache.key === key) return cache.img;
  const W = H * .72, pad = H * .02, line = H * .007;
  const make = () => Object.assign(document.createElement('canvas'), { width: Math.ceil(W), height: Math.ceil(H + 2 * pad) });
  const solid = make(), s = solid.getContext('2d');
  s.translate(W / 2, pad); s.scale(H, H); s.fillStyle = s.strokeStyle = color; shape(s, view, child);
  const img = make(), g = img.getContext('2d');
  for (let a = 0; a < 24; a++) g.drawImage(solid, Math.cos(a / 24 * 2 * Math.PI) * line, Math.sin(a / 24 * 2 * Math.PI) * line);
  g.globalCompositeOperation = 'destination-out'; g.drawImage(solid, 0, 0);
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = .28; g.drawImage(solid, 0, 0);
  cache.key = key; cache.img = Object.assign(img, { pad });
  return img;
}
