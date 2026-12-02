// Soft volumetric-looking smoke: camera-facing puffs (one Points draw call) with a procedural cloud texture, per-puff
// rotation, growth and fade, normal blending (so dark ink smoke can darken what is behind it), and cheap lighting from
// up to three coloured point sources (the boss's rift, heart and head glows) so puffs light up from inside.
import * as THREE from 'three';

let cloudTex = null;
function cloud() {
  if (cloudTex) return cloudTex;
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  // value noise fbm, masked by a soft disc
  const R = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const N = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return (R(xi, yi) * (1 - u) + R(xi + 1, yi) * u) * (1 - v) + (R(xi, yi + 1) * (1 - u) + R(xi + 1, yi + 1) * u) * v; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const nx = x / S, ny = y / S, d = Math.hypot(nx - 0.5, ny - 0.5) * 2;
    let f = 0, a = 0.5, fr = 4; for (let o = 0; o < 5; o++) { f += a * N(nx * fr, ny * fr); a *= 0.5; fr *= 2; }
    const m = Math.max(0, 1 - d); const v = Math.max(0, Math.min(1, (f - 0.25) * 1.6)) * m * m;
    const i = (y * S + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = v * 255;
  }
  g.putImageData(img, 0, 0);
  cloudTex = new THREE.CanvasTexture(c); return cloudTex;
}

export function createSmoke(scene, camera, renderer, { max = 900 } = {}) {
  const pos = new Float32Array(max * 3), vel = new Float32Array(max * 3), col = new Float32Array(max * 3);
  const size = new Float32Array(max), size0 = new Float32Array(max), grow = new Float32Array(max), alpha = new Float32Array(max), a0 = new Float32Array(max);
  const life = new Float32Array(max), maxLife = new Float32Array(max), rot = new Float32Array(max), spin = new Float32Array(max), lit = new Float32Array(max), rise = new Float32Array(max);
  const g = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const aCol = new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage);
  const aSize = new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage);
  const aAlpha = new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage);
  const aRot = new THREE.BufferAttribute(rot, 1).setUsage(THREE.DynamicDrawUsage);
  const aLit = new THREE.BufferAttribute(lit, 1).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', aPos); g.setAttribute('aCol', aCol); g.setAttribute('aSize', aSize); g.setAttribute('aAlpha', aAlpha); g.setAttribute('aRot', aRot); g.setAttribute('aLit', aLit);
  g.setDrawRange(0, max);
  const uniforms = {
    uTex: { value: cloud() }, uScale: { value: 600 },
    uLP: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] },
    uLC: { value: [new THREE.Color(0), new THREE.Color(0), new THREE.Color(0)] },
    uAmb: { value: new THREE.Color(0.06, 0.05, 0.08) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `attribute vec3 aCol; attribute float aSize; attribute float aAlpha; attribute float aRot; attribute float aLit;
      uniform float uScale; uniform vec3 uLP[3]; uniform vec3 uLC[3]; uniform vec3 uAmb;
      varying vec3 vC; varying float vA; varying float vR;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uScale / max(0.2, -mv.z);
        gl_Position = projectionMatrix * mv;
        // light the puff by nearby glows (falloff 1/(1+d^2)), plus ambient; aLit = self-emission (embers / glowing ink)
        vec3 L = uAmb;
        for (int i = 0; i < 3; i++) { float d = distance(position, uLP[i]); L += uLC[i] / (1.0 + d * d * 0.8); }
        vC = aCol * L + aCol * aLit; vA = aAlpha; vR = aRot;
        if (aAlpha <= 0.001) gl_PointSize = 0.0;
      }`,
    fragmentShader: `uniform sampler2D uTex; varying vec3 vC; varying float vA; varying float vR;
      void main(){
        vec2 p = gl_PointCoord - 0.5; float c = cos(vR), s = sin(vR); p = mat2(c, -s, s, c) * p + 0.5;
        float a = texture2D(uTex, p).a * vA;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vC, a);
      }`,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);
  let head = 0;
  const api = {
    points: pts, uniforms,
    // color: THREE.Color (albedo), opts: size (m), grow (m/s), alpha, life (s), spin, lit (self-glow 0..), rise (buoyancy m/s^2), drag
    emit(p, v, color, { size: s = 0.5, grow: gr = 0.4, alpha: al = 0.5, life: lf = 2.5, spin: sp = 0.6, lit: li = 0, rise: ri = 0.25 } = {}) {
      const i = head; head = (head + 1) % max;
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      vel[i * 3] = v.x; vel[i * 3 + 1] = v.y; vel[i * 3 + 2] = v.z;
      col[i * 3] = color.r; col[i * 3 + 1] = color.g; col[i * 3 + 2] = color.b;
      size[i] = size0[i] = s; grow[i] = gr; alpha[i] = 0; a0[i] = al; life[i] = maxLife[i] = lf; rot[i] = Math.random() * 6.28; spin[i] = (Math.random() - 0.5) * sp; lit[i] = li; rise[i] = ri;
    },
    setLight(k, p, color) { uniforms.uLP.value[k].copy(p); uniforms.uLC.value[k].copy(color); },
    update(dt) {
      // world size -> framebuffer pixels at depth 1 (the composer renders at the drawing-buffer size)
      uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      for (let i = 0; i < max; i++) {
        if (life[i] <= 0) { if (alpha[i] !== 0) alpha[i] = 0; continue; }
        life[i] -= dt;
        const k = 1 - life[i] / maxLife[i];   // 0 -> 1 over the puff's life
        const drag = Math.exp(-dt * 1.4);
        vel[i * 3] *= drag; vel[i * 3 + 1] = vel[i * 3 + 1] * drag + rise[i] * dt; vel[i * 3 + 2] *= drag;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        size[i] = size0[i] + grow[i] * (maxLife[i] - life[i]);
        rot[i] += spin[i] * dt;
        alpha[i] = a0[i] * Math.min(1, k * 6) * (1 - k) * (1 - k * 0.3);   // quick fade-in, long fade-out
        if (life[i] <= 0) alpha[i] = 0;
      }
      aPos.needsUpdate = aSize.needsUpdate = aAlpha.needsUpdate = aRot.needsUpdate = aCol.needsUpdate = aLit.needsUpdate = true;
    },
  };
  return api;
}
