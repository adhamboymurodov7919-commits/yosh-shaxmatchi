// Telefonning o'zi o'lchaydigan rejim: WebXR (Android Chrome, ARCore).
// Pol nuqtasi hit-test bilan topiladi. Bosh va yelka nuqtalari hit-test'siz, nishon nuri bilan
// mijoz turgan tik tekislikning kesishuvidan hisoblanadi, shuning uchun kiyim va soch xalaqit bermaydi.
import { centerRay, facingPlane, onPlane } from './core.js';

export async function arSupported() {
  try { return !!(await navigator.xr?.isSessionSupported('immersive-ar')); } catch { return false; }
}

const median = a => [...a].sort((x, y) => x - y)[a.length >> 1];
const cm = m => Math.round(m * 100);

// {height, shoulder} (sm) qaytaradi, yopilsa null
export async function startAR(ui, withShoulder) {
  const session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay'], domOverlay: { root: ui.root } });
  let result = null;
  const ended = new Promise(r => session.addEventListener('end', r, { once: true }));
  const off = new AbortController(), on = (el, fn) => el.addEventListener('click', fn, { signal: off.signal });
  try {
    if ('domOverlayState' in session && !session.domOverlayState) throw new Error('dom-overlay yo\'q');
    const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl', { xrCompatible: true, alpha: true });
    await gl.makeXRCompatible?.();
    await session.updateRenderState({ baseLayer: new XRWebGLLayer(session, gl) });
    const [space, viewer] = await Promise.all([session.requestReferenceSpace('local'), session.requestReferenceSpace('viewer')]);
    const hits = await session.requestHitTestSource({ space: viewer });
    const paint = painter(gl);

    let step = 0, foot = null, plane = null, height = 0, left = null, now = null, recent = [];
    const back = () => { recent = []; now = null; if (step > 0) step--; if (step === 0) foot = plane = null; };
    on(ui.close, () => session.end()); on(ui.back, back);
    on(ui.mark, () => {
      if (!now) return;
      if (step === 0) { foot = now.floor; plane = facingPlane(foot, now.eye); step = 1; }
      else {
        const x = median(recent.map(q => q.x)), y = median(recent.map(q => q.y));
        if (step === 1) { height = y; if (!withShoulder) { result = { height: height * 100 }; return void session.end(); } step = 2; }
        else if (step === 2) { left = { x, y }; step = 3; }
        else { result = { height: height * 100, shoulder: Math.abs(x - left.x) * 100 }; return void session.end(); }
      }
      recent = []; now = null;
    });

    session.requestAnimationFrame(function frame(_, f) {
      session.requestAnimationFrame(frame);
      const layer = session.renderState.baseLayer, pose = f.getViewerPose(space);
      gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      let hint, number = '', ready = false;
      if (!pose || pose.emulatedPosition) { hint = 'Telefon joyini yo\'qotdi. Sekin qimirlatib, atrofni ko\'rsating.'; recent = []; now = null; }
      else {
        const view = pose.views[0], m = view.transform.matrix, ray = centerRay(m, view.projectionMatrix), shapes = [];
        if (step === 0) {
          now = null;
          for (const h of f.getHitTestResults(hits)) {
            const p = h.getPose(space)?.transform.matrix;
            if (!p || p[5] < 0.9) continue; // faqat yotiq yuza
            const floor = [p[12], p[13], p[14]], drop = m[13] - floor[1], dist = Math.hypot(floor[0] - m[12], floor[2] - m[14]);
            if (drop > 0.6 && dist > 0.8 && dist < 6) { now = { floor, eye: ray.o }; break; }
          }
          ready = !!now;
          hint = now ? 'Halqani mijozning ikki oyog\'i orasiga, polga qo\'ying va "Belgilash"ni bosing' : 'Telefonni mijoz oldidagi polga qarating va sekin qimirlating';
          if (now) shapes.push(['ring', now.floor]);
        } else {
          // Kamera biroz siljisa ham, tekislik mijoz ustida qoladi
          const q = onPlane(plane, ray);
          if (q) { recent.push(q); if (recent.length > 12) recent.shift(); }
          now = q;
          const mid = q && recent.length ? { x: median(recent.map(r => r.x)), y: median(recent.map(r => r.y)) } : null;
          const still = recent.length >= 8 && Math.max(...recent.map(r => Math.hypot(r.x - mid.x, r.y - mid.y))) < 0.03;
          shapes.push(['ring', foot]);
          if (step === 1) {
            hint = 'Nishonni boshining eng tepasiga qo\'ying';
            if (mid && mid.y > 0.05) { number = cm(mid.y) + ' sm'; shapes.push(['line', [0, 0], [0, mid.y]]); }
            ready = still && mid.y > 0.4 && mid.y < 2.3;
          } else {
            shapes.push(['line', [0, 0], [0, height]]);
            const level = mid && mid.y > height * 0.65 && mid.y < height * 0.92;
            hint = level ? (step === 2 ? 'Yelkaning bir tashqi chetiga qo\'ying' : 'Endi yelkaning ikkinchi chetiga qo\'ying') : 'Nishonni yelka balandligiga olib keling';
            ready = still && level;
            if (step === 3) { const w = mid ? Math.abs(mid.x - left.x) : 0; if (mid) { number = cm(w) + ' sm'; shapes.push(['line', [left.x, left.y], [mid.x, left.y]]); } ready &&= w > 0.25 && w < 0.75; }
          }
        }
        for (const v of pose.views) { const r = layer.getViewport(v); gl.viewport(r.x, r.y, r.width, r.height); paint(shapes, plane, v.projectionMatrix, v.transform.inverse.matrix); }
      }
      if (ui.hint.textContent !== hint) ui.hint.textContent = hint;
      ui.num.textContent = number; ui.cross.hidden = step === 0; ui.mark.disabled = !ready; ui.back.disabled = step === 0;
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
    for (const [kind, a, b] of shapes) {
      if (kind === 'ring') {
        const pts = [], N = 40;
        for (let i = 0; i < N; i++) {
          const q = (k, r) => [a[0] + Math.cos(k / N * 2 * Math.PI) * r, a[1] + 0.003, a[2] + Math.sin(k / N * 2 * Math.PI) * r];
          pts.push(...q(i, .13), ...q(i + 1, .13), ...q(i, .16), ...q(i, .16), ...q(i + 1, .13), ...q(i + 1, .16));
        }
        tri(pts, YELLOW);
      } else {
        const flat = a[1] === b[1], len = flat ? Math.abs(b[0] - a[0]) : b[1] - a[1], x0 = Math.min(a[0], b[0]), W = .018, ticks = [];
        tri(flat ? rect(x0, a[1] - W, x0 + len, a[1] + W) : rect(a[0] - W, a[1], a[0] + W, b[1]), YELLOW);
        for (let t = 0; t <= len; t += .1) ticks.push(...(flat ? rect(x0 + t, a[1] - W, x0 + t + .004, a[1]) : rect(a[0] - W, a[1] + t, a[0], a[1] + t + .004)));
        if (ticks.length) tri(ticks, DARK);
      }
    }
  };
}
