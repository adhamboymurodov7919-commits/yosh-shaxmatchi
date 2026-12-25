// Telefonning o'zi o'lchaydigan rejim. Kadr ma'lumoti ikki yo'ldan keladi:
// brauzerda WebXR'dan, Android ilovada ARCore'dan (window.UlchamNative). O'lchash qoidasi bitta: tracker().
// Pol nuqtasi hit-test bilan topiladi. Bosh tepasi hit-test'siz, nishon nuri bilan
// mijoz turgan tik tekislikning kesishuvidan hisoblanadi, shuning uchun chuqurlik sensori kerak emas.
import { centerRay, facingPlane, onPlane } from './core.js';

const native = window.UlchamNative;
export async function arSupported() {
  if (native) return native.arSupported();
  try { return !!(await navigator.xr?.isSessionSupported('immersive-ar')); } catch { return false; }
}

const median = a => [...a].sort((x, y) => x - y)[a.length >> 1];
const cm = m => Math.round(m * 100);

// Ikki belgi: pol va bosh tepasi. finish(sm) bo'y topilganda chaqiriladi.
// frame({m, p, floors}): m kamera matritsasi (null: joyini yo'qotdi), p proyeksiya, floors nishondagi yotiq yuzalar.
// Chiziladigan narsani qaytaradi: {ring: [x,y,z]|null, tape: metr, plane}
function tracker(ui, signal, finish) {
  let step = 0, foot = null, plane = null, now = null, recent = [];
  const on = (el, fn) => el.addEventListener('click', fn, { signal });
  on(ui.back, () => { recent = []; now = null; if (step > 0) step--; if (step === 0) foot = plane = null; });
  on(ui.mark, () => {
    if (!now) return;
    if (step === 0) { foot = now.floor; plane = facingPlane(foot, now.eye); step = 1; }
    else return finish(median(recent.map(q => q.y)) * 100);
    recent = []; now = null;
  });
  return ({ m, p, floors }) => {
    let hint, number = '', ready = false, ring = null, tape = 0;
    if (!m) { hint = 'Telefon joyini yo\'qotdi. Sekin qimirlatib, atrofni ko\'rsating.'; recent = []; now = null; }
    else {
      const ray = centerRay(m, p);
      if (step === 0) {
        now = null;
        for (const floor of floors) {
          const drop = m[13] - floor[1], dist = Math.hypot(floor[0] - m[12], floor[2] - m[14]);
          if (drop > 0.6 && dist > 0.8 && dist < 6) { now = { floor, eye: ray.o }; break; }
        }
        ready = !!now;
        hint = now ? 'Halqani mijozning ikki oyog\'i orasiga, polga qo\'ying va "Belgilash"ni bosing' : 'Telefonni mijoz oldidagi polga qarating va sekin qimirlating';
        if (now) ring = now.floor;
      } else {
        // Kamera biroz siljisa ham, tekislik mijoz ustida qoladi
        const q = onPlane(plane, ray);
        if (q) { recent.push(q); if (recent.length > 12) recent.shift(); }
        now = q;
        const mid = q && recent.length ? { x: median(recent.map(r => r.x)), y: median(recent.map(r => r.y)) } : null;
        const still = !!mid && recent.length >= 8 && Math.max(...recent.map(r => Math.hypot(r.x - mid.x, r.y - mid.y))) < 0.03;
        ring = foot;
        hint = 'Nishonni boshining eng tepasiga qo\'ying va "Belgilash"ni bosing';
        if (mid && mid.y > 0.05) { number = cm(mid.y) + ' sm'; tape = mid.y; }
        ready = still && mid.y > 0.4 && mid.y < 2.3;
      }
    }
    if (ui.hint.textContent !== hint) ui.hint.textContent = hint;
    ui.num.textContent = number; ui.cross.hidden = step === 0; ui.mark.disabled = !ready; ui.back.disabled = step === 0;
    return { ring, tape, plane };
  };
}

// Bo'yni (sm) qaytaradi, yopilsa null
export const startAR = ui => native ? startNative(ui) : startWebXR(ui);

// Android ilova: kamera tasviri va chizmani ilova ko'rsatadi, sahifa uning ustida shaffof turadi
function startNative(ui) {
  const off = new AbortController();
  let result = null;
  return new Promise((resolve, reject) => {
    const frame = tracker(ui, off.signal, h => { result = h; native.stopAR(); });
    ui.close.addEventListener('click', () => native.stopAR(), { signal: off.signal });
    ui.mark.disabled = ui.back.disabled = true; ui.hint.textContent = 'Kamera ochilmoqda'; ui.num.textContent = ''; ui.cross.hidden = true;
    window.ulchamAR = {
      frame(f) { const { ring, tape, plane } = frame(f); native.draw(JSON.stringify({ ring, tape, u: plane?.u })); },
      ended: () => resolve(result),
      failed: e => reject(new Error(e)),
    };
    document.documentElement.classList.add('see-through');
    native.startAR();
  }).finally(() => { off.abort(); delete window.ulchamAR; document.documentElement.classList.remove('see-through'); });
}

async function startWebXR(ui) {
  const session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay'], domOverlay: { root: ui.root } });
  let result = null;
  const ended = new Promise(r => session.addEventListener('end', r, { once: true }));
  const off = new AbortController();
  try {
    if ('domOverlayState' in session && !session.domOverlayState) throw new Error('dom-overlay yo\'q');
    const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl', { xrCompatible: true, alpha: true });
    await gl.makeXRCompatible?.();
    await session.updateRenderState({ baseLayer: new XRWebGLLayer(session, gl) });
    const [space, viewer] = await Promise.all([session.requestReferenceSpace('local'), session.requestReferenceSpace('viewer')]);
    const hits = await session.requestHitTestSource({ space: viewer });
    const paint = painter(gl), track = tracker(ui, off.signal, h => { result = h; session.end(); });
    ui.close.addEventListener('click', () => session.end(), { signal: off.signal });

    session.requestAnimationFrame(function frame(_, f) {
      session.requestAnimationFrame(frame);
      const layer = session.renderState.baseLayer, pose = f.getViewerPose(space);
      gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!pose || pose.emulatedPosition) return void track({ m: null });
      const view = pose.views[0];
      const floors = f.getHitTestResults(hits).map(h => h.getPose(space)?.transform.matrix).filter(p => p && p[5] >= 0.9).map(p => [p[12], p[13], p[14]]); // faqat yotiq yuza
      const { ring, tape, plane } = track({ m: view.transform.matrix, p: view.projectionMatrix, floors });
      const shapes = [...(ring ? [['ring', ring]] : []), ...(tape ? [['line', tape]] : [])];
      for (const v of pose.views) { const r = layer.getViewport(v); gl.viewport(r.x, r.y, r.width, r.height); paint(shapes, plane, v.projectionMatrix, v.transform.inverse.matrix); }
    });
    await ended;
    return result;
  } finally {
    off.abort();
    session.end().catch(() => {}); // allaqachon yopilgan bo'lishi mumkin
  }
}

// Halqa va lentani chizish: oddiy uchburchaklar
function painter(gl) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec3 p;uniform mat4 P,V;void main(){gl_Position=P*V*vec4(p,1.);}'));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, 'precision mediump float;uniform vec4 c;void main(){gl_FragColor=c;}'));
  gl.linkProgram(prog);
  const buf = gl.createBuffer(), at = gl.getAttribLocation(prog, 'p'), [uP, uV, uC] = ['P', 'V', 'c'].map(n => gl.getUniformLocation(prog, n));
  const YELLOW = [0.976, 0.812, 0.11, 1], DARK = [0.1, 0.09, 0.06, 1];
  return (shapes, plane, P, V) => {
    gl.useProgram(prog); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(uP, false, P); gl.uniformMatrix4fv(uV, false, V);
    const tri = (pts, color) => { gl.uniform4fv(uC, color); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW); gl.drawArrays(gl.TRIANGLES, 0, pts.length / 3); };
    const world = (x, y) => [plane.foot[0] + plane.u[0] * x, plane.foot[1] + y, plane.foot[2] + plane.u[2] * x];
    const rect = (x0, y0, x1, y1) => { const a = world(x0, y0), b = world(x1, y0), c = world(x1, y1), d = world(x0, y1); return [...a, ...b, ...c, ...a, ...c, ...d]; };
    for (const [kind, a] of shapes) {
      if (kind === 'ring') {
        const pts = [], N = 40;
        for (let i = 0; i < N; i++) {
          const q = (k, r) => [a[0] + Math.cos(k / N * 2 * Math.PI) * r, a[1] + 0.003, a[2] + Math.sin(k / N * 2 * Math.PI) * r];
          pts.push(...q(i, .13), ...q(i + 1, .13), ...q(i, .16), ...q(i, .16), ...q(i + 1, .13), ...q(i + 1, .16));
        }
        tri(pts, YELLOW);
      } else {
        const W = .018, ticks = [];
        tri(rect(-W, 0, W, a), YELLOW);
        for (let t = 0; t <= a; t += .1) ticks.push(...rect(-W, t, 0, t + .004));
        if (ticks.length) tri(ticks, DARK);
      }
    }
  };
}
