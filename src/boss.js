// The shadow wyrm: an original boss, a serpent of living ink and obsidian that rises from a rift in the library floor.
//  - Body: one continuous tube (72 rings x 28 sides) rebuilt every frame along a spine from the rift to the head, with
//    a lit, shadow-casting physical material: glossy obsidian scales (procedural scale normal map, clearcoat,
//    oil-slick iridescence), violet veins that pulse toward the head, a fresnel rim and the heart glowing through the
//    scales when it opens. A row of dorsal spines rides the back. Head: a Tripo model (art/props/wyrm_head.glb) with the
//    same treatment; its own glowing eyes and seams are lifted out of its texture.
//  - FX: volumetric ink smoke trailing the body (smoke.js), a living rift (swirling shader, rim glow, light pillar,
//    ground fog, embers), ink orbs with real lights, a slam with a cracked crater, flying stone debris and a dust ring,
//    and a screen punch (onImpact) for the post-processing.
// Attacks and phases are unchanged: ink-orb volleys (Space to dodge), a telegraphed head slam, the heart opening after
// attacks (x3 damage), phase 2 below 50%, ordinary spells stop at 20% (weakened), only the united spell kills.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { randDir } from './magic.js';
import { createSmoke } from './smoke.js';

const NR = 72, RS = 28;              // body rings x sides
const SEG_YAW = -Math.PI / 2, SEG_DROP = 0.1;    // wyrm_segment.glb: turn about Y so its length runs along +Z; lift so its core is on the spine
const VIOLET = 0x9b5cff, TEAL = 0x4fe0d8, HEART = 0xff4fb0;
const INK = new THREE.Color(0x08060c), DUST = new THREE.Color(0x6a6058);

// ------------------------------------------------------------------ procedural textures
function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
// overlapping fish scales as a height field -> normal map
function scaleNormalMap() {
  const S = 512, rows = 8, cols = 6;
  const hc = canvas(S, S, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    const cw = S / cols, rh = S / rows;
    for (let r = -1; r <= rows + 1; r++) for (let c = -1; c <= cols; c++) {
      const x = (c + (r % 2 ? 0.5 : 0)) * cw + cw / 2, y = r * rh;
      const gr = g.createRadialGradient(x, y - rh * 0.4, rh * 0.1, x, y, cw * 0.62);
      gr.addColorStop(0, 'rgb(255,255,255)'); gr.addColorStop(0.75, 'rgb(150,150,150)'); gr.addColorStop(1, 'rgb(20,20,20)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, cw * 0.58, rh * 1.05, 0, 0, Math.PI); g.fill();
    }
  });
  const src = hc.getContext('2d').getImageData(0, 0, S, S).data;
  const H = (x, y) => src[(((y + S) % S) * S + ((x + S) % S)) * 4] / 255;
  const out = canvas(S, S, () => {}); const og = out.getContext('2d'), img = og.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * 3.0, dy = (H(x, y + 1) - H(x, y - 1)) * 3.0;
    const l = Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
    img.data[i] = (-dx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  og.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(out); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
// branching cracks (white on black), used for the veins and the slam crater
function crackTexture(S = 512, n = 18, seedR = 0.18) {
  const c = canvas(S, S, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.strokeStyle = '#fff'; g.lineCap = 'round';
    const branch = (x, y, a, len, w, depth) => {
      g.lineWidth = w; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 7; k++) { a += (Math.random() - 0.5) * 0.7; x += Math.cos(a) * len / 7; y += Math.sin(a) * len / 7; g.lineTo(x, y); if (depth < 2 && Math.random() < 0.25) branch(x, y, a + (Math.random() - 0.5) * 1.6, len * 0.5, w * 0.6, depth + 1); }
      g.stroke();
    };
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, r = S * seedR * Math.random(); branch(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, a, S * (0.25 + Math.random() * 0.25), 2 + Math.random() * 3, 0); }
  });
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
let _glow;
function glowTex() {
  if (_glow) return _glow;
  _glow = new THREE.CanvasTexture(canvas(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,255,255,0.8)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.2)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }));
  _glow.colorSpace = THREE.SRGBColorSpace; return _glow;
}
const NOISE = `
  float h31(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
  float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
  float fbm(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*n3(p); p*=2.03; a*=0.5; } return s; }`;

// ------------------------------------------------------------------ the obsidian-ink skin (lit, casts shadows)
function skinMaterial(shared, { map = null, normalMap = null, repeat = null, glowFromMap = false, armor = null } = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    color: map ? 0xffffff : 0x0c0912, map, roughness: 0.38, metalness: 0.15, clearcoat: 0.7, clearcoatRoughness: 0.12,
    clearcoatNormalMap: normalMap, clearcoatNormalScale: new THREE.Vector2(1.6, 1.6),   // the wet coat follows the scales
    iridescence: 0.22, iridescenceIOR: 1.5, iridescenceThicknessRange: [200, 480],
    normalMap, normalScale: new THREE.Vector2(2.0, 2.0), envMapIntensity: 0.6,
  });
  if (repeat && normalMap) normalMap.repeat.copy(repeat);
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, shared);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec2 vUvB;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wpB = modelMatrix * vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wpB = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #endif
        vWP = wpB.xyz; vUvB = uv;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWP; varying vec2 vUvB;
        const float uGlowMap = ${glowFromMap ? '1.0' : '0.0'};   // 1: this material's glow comes from its texture (the model head)
        uniform float uTime; uniform float uHurt; uniform float uDissolve; uniform vec3 uHeartPos; uniform float uHeartOpen;
        uniform sampler2D uVeins; uniform float uRise;
        ${NOISE}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float dn = fbm(vWP * 2.6);
        if (uDissolve > 0.0 && dn < uDissolve * 1.05) discard;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 Vv = normalize(vViewPosition);
          float fr = pow(1.0 - clamp(dot(normal, Vv), 0.0, 1.0), 3.0);
          float flow = fbm(vWP * 1.7 + vec3(0.0, -uTime * 0.6, uTime * 0.25));
          // veins: crack texture along the body, pulsing in waves toward the head
          float vein = texture2D(uVeins, vUvB * vec2(3.0, 14.0)).r;
          float pulse = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(vUvB.y * 40.0 - uTime * 4.0), 3.0);
          vec3 veinC = mix(vec3(0.55, 0.18, 1.0), vec3(0.15, 0.85, 0.9), smoothstep(0.45, 0.75, flow));
          vec3 glow = veinC * vein * pulse * 0.9 * (1.0 - uGlowMap);
          // the model head brings its own glowing seams and eyes: lift saturated magenta/violet out of its texture
          #ifdef USE_MAP
            vec3 mc = texture2D(map, vMapUv).rgb; float chroma = max(mc.r, max(mc.g, mc.b)) - min(mc.r, min(mc.g, mc.b));
            glow += mc * smoothstep(0.18, 0.42, chroma) * 7.0 * uGlowMap * (0.8 + 0.2 * sin(uTime * 3.0));
          #endif
          // rim of violet/teal light, the heart shining through the scales, hurt flash, the dissolve's burning edge
          vec3 rim = mix(vec3(0.35, 0.12, 0.9), vec3(0.1, 0.6, 0.65), smoothstep(0.4, 0.7, flow)) * fr * 0.35;
          float hd = distance(vWP, uHeartPos);
          // a tight hot core under the scales plus the veins around it lighting up
          vec3 heart = vec3(1.0, 0.25, 0.65) * uHeartOpen * (exp(-hd * hd * 9.0) * 2.4 + exp(-hd * hd * 1.2) * vein * 1.6);
          vec3 hurt = vec3(1.0, 0.75, 1.0) * uHurt * (0.2 + 1.2 * fr);
          float edge = uDissolve > 0.0 ? smoothstep(uDissolve * 1.05 + 0.08, uDissolve * 1.05, dn) : 0.0;
          totalEmissiveRadiance += glow + rim + heart + hurt + vec3(1.0, 0.45, 1.0) * edge * 4.0;
        }`);
    if (armor) armor(sh, true);   // bent along the spine (the armour plates); after the lines above so vWP sees the bent position
  };
  m.customProgramCacheKey = () => 'wyrm-skin' + (map ? '-map' : '') + (glowFromMap ? '-glowmap' : '') + (armor ? '-armor' : '');
  return m;
}

// ------------------------------------------------------------------ the boss
export function createWyrm(scene, magic, { riftAt = new THREE.Vector3(0, 0, -3.6), hp = 240, camera, renderer } = {}) {
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const col = new THREE.Color();
  const smoke = camera && renderer ? createSmoke(scene, camera, renderer, { max: 1100 }) : null;
  const shared = {
    uTime: { value: 0 }, uHurt: { value: 0 }, uDissolve: { value: 0 }, uHeartPos: { value: new THREE.Vector3() }, uHeartOpen: { value: 0 },
    uVeins: { value: crackTexture(512, 26, 0.5) }, uRise: { value: 0 },
  };

  // ---------------- body tube
  const bodyGeo = new THREE.BufferGeometry();
  const bPos = new Float32Array(NR * (RS + 1) * 3), bNrm = new Float32Array(NR * (RS + 1) * 3), bUv = new Float32Array(NR * (RS + 1) * 2);
  const idx = [];
  for (let r = 0; r < NR; r++) for (let s = 0; s <= RS; s++) { const i = r * (RS + 1) + s; bUv[i * 2] = s / RS; bUv[i * 2 + 1] = r / (NR - 1); }
  // counter-clockwise seen from outside (ring k runs normal -> binormal around the tangent)
  for (let r = 0; r < NR - 1; r++) for (let s = 0; s < RS; s++) { const a = r * (RS + 1) + s, b = a + RS + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  bodyGeo.setIndex(idx);
  bodyGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3).setUsage(THREE.DynamicDrawUsage));
  bodyGeo.setAttribute('normal', new THREE.BufferAttribute(bNrm, 3).setUsage(THREE.DynamicDrawUsage));
  bodyGeo.setAttribute('uv', new THREE.BufferAttribute(bUv, 2));
  // repeat chosen so each scale is about as long as it is wide (circumference ~3.5 m, length ~15 m)
  const skin = skinMaterial(shared, { normalMap: scaleNormalMap(), repeat: new THREE.Vector2(5, 21) });
  const body = new THREE.Mesh(bodyGeo, skin); body.frustumCulled = false; body.castShadow = true; body.receiveShadow = true; group.add(body);
  // radius along the body (0 = rift end, 1 = neck): thick chest, tapering into the rift and toward the neck
  // (the last 8% swells into a collar wide enough to wrap the head model's neck stub)
  let collar = 0.07;   // widened once the model head (and its neck cut) is in
  const radiusAt = s => 0.2 + 0.5 * Math.sin(Math.PI * Math.min(1, Math.pow(s, 0.75) * 1.02)) * (1 - 0.3 * s) + (s > 0.88 ? collar * Math.pow((s - 0.88) / 0.12, 0.7) : 0);

  // dorsal spines: curved horn-like cones along the back
  const NS = 30;
  const spineGeo = new THREE.ConeGeometry(0.07, 0.55, 8, 4); spineGeo.translate(0, 0.275, 0);
  { const p = spineGeo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, p.getZ(i) - 0.25 * (y / 0.55) ** 2); } spineGeo.computeVertexNormals(); }
  const spines = new THREE.InstancedMesh(spineGeo, skin, NS); spines.castShadow = true; spines.frustumCulled = false; group.add(spines);

  // ---------------- armoured body: art/props/wyrm_segment.glb (a Tripo model of one ring of obsidian plates with two
  // dorsal spikes), chained ARM.k times along the body and bent to it on the GPU: each vertex carries its distance from
  // the neck (metres) and its place around the ring (in body radii); the vertex shader looks the spine up in a small
  // float texture rebuilt every frame (position + radius, back, side, tangent per ring, and arc length -> ring), so
  // the plates follow every curve without gaps and keep their size however far the wyrm stretches. The old tube
  // stays underneath, a touch thinner; the procedural spines go once the plates are in (they carry their own).
  const ARM = { ready: false, k: 22, len: 1.0, over: 0.16, dmax: 24, W: 128 };
  const spineData = new Float32Array(ARM.W * 5 * 4);
  const spineTex = new THREE.DataTexture(spineData, ARM.W, 5, THREE.RGBAFormat, THREE.FloatType);
  spineTex.minFilter = spineTex.magFilter = THREE.NearestFilter; spineTex.needsUpdate = true;
  shared.uSpine = { value: spineTex }; shared.uArmStart = { value: 0 };
  const SPINE_GLSL = `
    uniform sampler2D uSpine; uniform float uArmStart; attribute vec3 aArm;
    vec4 spineRow(float row, float f, float n) {   // f: fractional texel index, linear between neighbours
      float i0 = clamp(floor(f), 0.0, n - 1.0), i1 = min(i0 + 1.0, n - 1.0), t = clamp(f - i0, 0.0, 1.0);
      return mix(texelFetch(uSpine, ivec2(int(i0), int(row)), 0), texelFetch(uSpine, ivec2(int(i1), int(row)), 0), t);
    }
    void spineFrame(out vec3 P, out float R, out vec3 N, out vec3 B, out vec3 T) {
      float d = aArm.z + uArmStart;                                   // metres back from the neck
      float s = spineRow(4.0, d / ${(24 / 127).toFixed(6)}, 128.0).x;  // -> body parameter (0 rift .. 1 neck)
      float f = s * ${(NR - 1).toFixed(1)};
      vec4 pr = spineRow(0.0, f, ${NR.toFixed(1)}); P = pr.xyz; R = pr.w;
      N = normalize(spineRow(1.0, f, ${NR.toFixed(1)}).xyz); B = normalize(spineRow(2.0, f, ${NR.toFixed(1)}).xyz); T = normalize(spineRow(3.0, f, ${NR.toFixed(1)}).xyz);
    }`;
  const armorDeform = (sh, withNormal) => {
    sh.uniforms.uSpine = shared.uSpine; sh.uniforms.uArmStart = shared.uArmStart;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + SPINE_GLSL);
    if (withNormal) sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      vec3 sP, sN, sB, sT; float sR; spineFrame(sP, sR, sN, sB, sT);
      objectNormal = normalize(sB * objectNormal.x + sN * objectNormal.y - sT * objectNormal.z);`);
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      ${withNormal ? '' : 'vec3 sP, sN, sB, sT; float sR; spineFrame(sP, sR, sN, sB, sT);'}
      transformed = sP + (sB * aArm.x + sN * aArm.y) * sR;`);
  };
  new GLTFLoader().loadAsync('art/props/wyrm_segment.glb').then(g => {
    const m = g.scene; m.updateMatrixWorld(true);
    let src = null; m.traverse(o => { if (o.isMesh && !src) src = o; });
    const geo = src.geometry.clone().applyMatrix4(src.matrixWorld);
    geo.computeBoundingBox(); const c = geo.boundingBox.getCenter(new THREE.Vector3());
    geo.applyMatrix4(new THREE.Matrix4().makeRotationY(SEG_YAW).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y + SEG_DROP, -c.z)));
    geo.computeBoundingBox(); const bb = geo.boundingBox, half = (bb.max.x - bb.min.x) / 2, L = bb.max.z - bb.min.z;
    // k copies, each ARM.len metres long (plus its overlap), laid head to tail
    const P = geo.attributes.position, Nn = geo.attributes.normal, UV = geo.attributes.uv, n = P.count, K = ARM.k;
    const pos = new Float32Array(n * K * 3), nor = new Float32Array(n * K * 3), uv = new Float32Array(n * K * 2), arm = new Float32Array(n * K * 3);
    const index = geo.index ? geo.index.array : null, idx = [];
    for (let k = 0; k < K; k++) {
      for (let v = 0; v < n; v++) {
        const o = k * n + v, u = (P.getZ(v) - bb.min.z) / L;   // 0 at the end that points to the neck
        pos.set([P.getX(v), P.getY(v), P.getZ(v)], o * 3); nor.set([Nn.getX(v), Nn.getY(v), Nn.getZ(v)], o * 3);
        uv.set([UV.getX(v), UV.getY(v)], o * 2);
        arm.set([P.getX(v) / half * 1.06, P.getY(v) / half * 1.06, (k + u * (1 + ARM.over)) * ARM.len], o * 3);
      }
      if (index) for (let t = 0; t < index.length; t++) idx.push(index[t] + k * n);
    }
    const big = new THREE.BufferGeometry();
    big.setAttribute('position', new THREE.BufferAttribute(pos, 3)); big.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    big.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); big.setAttribute('aArm', new THREE.BufferAttribute(arm, 3));
    if (idx.length) big.setIndex(idx);
    const sm = src.material;
    const mat = skinMaterial(shared, { map: sm.map, normalMap: sm.normalMap, glowFromMap: true, armor: armorDeform });
    mat.roughnessMap = sm.roughnessMap; mat.metalnessMap = sm.metalnessMap;
    const mesh = new THREE.Mesh(big, mat); mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = sh => armorDeform(sh, false); depth.customProgramCacheKey = () => 'wyrm-armor-depth';
    mesh.customDepthMaterial = depth;
    group.add(mesh);
    ARM.ready = true; ARM.mesh = mesh; spines.visible = false;
  }).catch(e => console.warn('[wyrm] armour', e));
  const arcTmp = new Float32Array(NR);
  function updateSpineTex() {
    const W = ARM.W, D = spineData, dis = 1 - 0.6 * S.dissolve;
    for (let i = 0; i < NR; i++) {
      const s = i / (NR - 1), r = radiusAt(s) * dis * Math.min(1, s / 0.04);   // pinched to nothing at the rift
      D.set([pts[i].x, pts[i].y, pts[i].z, r], (0 * W + i) * 4);
      D.set([nrm[i].x, nrm[i].y, nrm[i].z, 0], (1 * W + i) * 4);
      D.set([bin[i].x, bin[i].y, bin[i].z, 0], (2 * W + i) * 4);
      D.set([tan[i].x, tan[i].y, tan[i].z, 0], (3 * W + i) * 4);
    }
    // arc length from the neck end, then the inverse: ring parameter s at evenly spaced distances (0..dmax m)
    arcTmp[NR - 1] = 0;
    for (let i = NR - 2; i >= 0; i--) arcTmp[i] = arcTmp[i + 1] + pts[i].distanceTo(pts[i + 1]);
    let i = NR - 1;
    for (let j = 0; j < W; j++) {
      const d = j * ARM.dmax / (W - 1);
      while (i > 0 && arcTmp[i - 1] < d) i--;
      let s;
      if (i === 0 && arcTmp[0] <= d) s = 0;
      else { const a = arcTmp[i], b = arcTmp[Math.max(0, i - 1)]; s = (i - THREE.MathUtils.clamp((d - a) / Math.max(1e-5, b - a), 0, 1)) / (NR - 1); }
      D[(4 * W + j) * 4] = s;
    }
    // the plates start just behind the collar (s = 0.9)
    const f = 0.9 * (NR - 1), i0 = Math.floor(f);
    shared.uArmStart.value = arcTmp[i0] + (arcTmp[Math.min(NR - 1, i0 + 1)] - arcTmp[i0]) * (f - i0);
    spineTex.needsUpdate = true;
  }

  // ---------------- head: Tripo model when it loads, a procedural stand-in until then
  const head = new THREE.Group(); group.add(head);
  const stand = new THREE.Group(); head.add(stand);
  { const sm = skin; const skull = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), sm); skull.scale.set(0.8, 0.6, 1.5); skull.castShadow = true; stand.add(skull);
    const jaw = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.0, 16), sm); jaw.rotation.x = Math.PI / 2; jaw.position.set(0, -0.2, 0.55); jaw.scale.set(1, 1, 0.55); stand.add(jaw);
    for (const s of [-1, 1]) for (const k of [0, 1, 2]) { const horn = new THREE.Mesh(spineGeo, sm); horn.scale.setScalar(1.4 - k * 0.3); horn.position.set((0.18 + k * 0.06) * s, 0.25, -0.3 - k * 0.2); horn.rotation.set(-1.2, 0, -0.3 * s); stand.add(horn); } }
  const spr = (color, s) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, blending: THREE.AdditiveBlending, depthWrite: false })); m.scale.setScalar(s); return m; };
  const eyes = [-1, 1].map(s => { const e = spr(0xff4fd8, 0.28); e.position.set(0.24 * s, 0.1, 0.5); stand.add(e); return e; });
  const mouthGlow = spr(VIOLET, 0.1); mouthGlow.position.set(0, -0.15, 0.95); head.add(mouthGlow);
  let headLen = 1.6, neck = null;
  // neck of art/props/wyrm_head.glb in its bbox-centred frame at 1.9 m long, measured in game from its
  // backward-facing triangles: a slightly curved oval cut across the back of the skull, centre (0, -0.30, -0.73),
  // facing (0, -0.15, -0.99), about 0.74 m wide. The neck plugs in there with a collar a little wider than the oval.
  const NECK = { p: new THREE.Vector3(0, -0.30, -0.73), n: new THREE.Vector3(0, -0.15, -0.99).normalize(), r: 0.42 };
  new GLTFLoader().loadAsync('art/props/wyrm_head.glb').then(g => {
    const m = g.scene; const box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3());
    const k = 1.9 / Math.max(size.x, size.y, size.z);
    m.scale.setScalar(k); m.position.set(-(box.min.x + box.max.x) / 2 * k, -(box.min.y + box.max.y) / 2 * k, -(box.min.z + box.max.z) / 2 * k);
    const wrap = new THREE.Group(); wrap.add(m); wrap.rotation.y = HEAD_YAW; head.add(wrap);
    m.traverse(o => { if (!o.isMesh) return; const src = o.material; o.material = skinMaterial(shared, { map: src.map, normalMap: src.normalMap, glowFromMap: true }); o.material.roughnessMap = src.roughnessMap; o.material.metalnessMap = src.metalnessMap; o.castShadow = true; o.receiveShadow = true; });
    stand.visible = false; headLen = 1.9; mouthGlow.position.set(0, -0.25, 0.85);
    neck = { p: NECK.p.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), HEAD_YAW), n: NECK.n.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), HEAD_YAW), r: NECK.r };
    collar = neck.r + 0.08 - 0.2;   // end radius ~0.5 m (radiusAt(1) ~ 0.2 + collar)
  }).catch(() => {});

  // ---------------- heart
  const heart = spr(HEART, 0.6); group.add(heart);
  const heartCore = spr(0xffffff, 0.2); heart.add(heartCore);

  // ---------------- lights (all pre-allocated: adding lights later would recompile every shader)
  const light = new THREE.PointLight(VIOLET, 0, 16, 2); scene.add(light);
  const heartLight = new THREE.PointLight(HEART, 0, 7, 2); scene.add(heartLight);
  const riftLight = new THREE.PointLight(0x7a4cff, 0, 12, 1.6); riftLight.position.copy(riftAt).setY(0.4); scene.add(riftLight);
  const orbLights = [0, 1].map(() => { const l = new THREE.PointLight(0xb070ff, 0, 6, 2); scene.add(l); return l; });

  // ---------------- rift: a hole in the floor with swirling ink, a burning rim of cracks, a pillar of light, fog
  const riftU = { uTime: { value: 0 }, uOpen: { value: 0 }, uCracks: { value: crackTexture(512, 22, 0.32) } };
  const riftMat = new THREE.ShaderMaterial({
    uniforms: riftU, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime; uniform float uOpen; uniform sampler2D uCracks; varying vec2 vUv; ${NOISE}
      void main(){
        vec2 p = vUv - 0.5; float r = length(p) * 2.0, a = atan(p.y, p.x);
        float R = 0.42 * uOpen;                                    // hole radius
        float sw = fbm(vec3(cos(a) * 2.0 + r * 3.0 - uTime * 0.5, sin(a) * 2.0 + r * 3.0, uTime * 0.2));
        vec3 hole = mix(vec3(0.0), vec3(0.06, 0.02, 0.14), sw) + vec3(0.25, 0.08, 0.6) * pow(sw, 4.0) * 2.0;
        float inside = smoothstep(R + 0.03, R - 0.03, r + (sw - 0.5) * 0.08);
        float rim = exp(-pow((r - R) * 16.0, 2.0)) * uOpen;
        float cracks = texture2D(uCracks, vUv).r * smoothstep(0.95 * uOpen + 0.05, R, r) * step(R, r) * uOpen;
        float pulse = 0.7 + 0.3 * sin(uTime * 3.0 - r * 12.0);
        vec3 glow = vec3(0.65, 0.3, 1.0) * (rim * 3.0 + cracks * 2.2 * pulse) + vec3(0.2, 0.9, 0.9) * rim * 0.6 * sw;
        vec3 scorch = vec3(0.0) ;
        float scorchA = smoothstep(1.0, R, r) * 0.75 * uOpen;      // darkened, burnt floor around it
        vec3 c = mix(scorch, hole, inside) + glow;
        float alpha = max(max(inside, scorchA), clamp(length(glow), 0.0, 1.0));
        gl_FragColor = vec4(c, alpha);
      }`,
  });
  const rift = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), riftMat); rift.rotation.x = -Math.PI / 2; rift.position.copy(riftAt).setY(0.012); rift.renderOrder = 2; scene.add(rift);
  // light pillar rising out of the rift
  const pillarMat = new THREE.ShaderMaterial({
    uniforms: { uTime: riftU.uTime, uOpen: riftU.uOpen }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    // soft volumetric look: strongest where the view grazes through the middle of the column, fading at its silhouette
    vertexShader: 'varying vec2 vUv; varying float vEdge; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vec3 n = normalize(mat3(modelMatrix) * normal); vEdge = abs(dot(n, normalize(cameraPosition - w.xyz))); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uTime; uniform float uOpen; varying vec2 vUv; varying float vEdge; ${NOISE}
      void main(){ float n = fbm(vec3(vUv.x * 10.0, vUv.y * 3.0 - uTime * 0.6, uTime * 0.1));
        float a = pow(1.0 - vUv.y, 3.0) * smoothstep(0.55, 0.95, n + 0.25) * pow(vEdge, 3.0) * uOpen * 0.09;
        gl_FragColor = vec4(vec3(0.5, 0.25, 1.0) * a, 1.0); }`,
  });
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.5, 9, 32, 1, true), pillarMat); pillar.position.copy(riftAt).setY(4.5); scene.add(pillar);
  // ground fog: slow layered noise sheets hugging the floor around the rift
  const fogMat = new THREE.ShaderMaterial({
    uniforms: { uTime: riftU.uTime, uOpen: riftU.uOpen }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uTime; uniform float uOpen; varying vec2 vUv; varying vec3 vW; ${NOISE}
      void main(){ float n = fbm(vec3(vW.x * 0.35 + uTime * 0.05, vW.z * 0.35, vW.y * 2.0 + uTime * 0.07));
        float edge = smoothstep(0.5, 0.25, length(vUv - 0.5));
        float a = smoothstep(0.35, 0.8, n) * edge * 0.32 * uOpen;
        gl_FragColor = vec4(mix(vec3(0.05, 0.03, 0.09), vec3(0.25, 0.12, 0.45), n), a); }`,
  });
  const fogs = [0.12, 0.32, 0.6].map(y => { const f = new THREE.Mesh(new THREE.PlaneGeometry(18, 14), fogMat); f.rotation.x = -Math.PI / 2; f.position.set(riftAt.x, y, riftAt.z + 2); f.renderOrder = 3; scene.add(f); return f; });

  // ---------------- slam: telegraph, crater, debris
  const tele = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uA: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uT; uniform float uA; varying vec2 vUv;
      void main(){ float r = length(vUv - 0.5) * 2.0; if (r > 1.0) discard;
        float ring = exp(-pow((r - 0.95) * 25.0, 2.0)); float sweep = exp(-pow((r - fract(uT * 1.4)) * 10.0, 2.0)) * 0.5;
        float fill = 0.12 + 0.1 * sin(uT * 18.0);
        gl_FragColor = vec4(vec3(0.75, 0.35, 1.0) * (ring * 1.5 + sweep + fill) * uA, 1.0); }`,
  }));
  tele.rotation.x = -Math.PI / 2; tele.position.y = 0.02; scene.add(tele);
  const craterTex = crackTexture(512, 20, 0.08);
  const craterMat = new THREE.ShaderMaterial({
    uniforms: { uCracks: { value: craterTex }, uHeat: { value: 0 }, uA: { value: 0 } }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D uCracks; uniform float uHeat; uniform float uA; varying vec2 vUv;
      void main(){ float r = length(vUv - 0.5) * 2.0; float c = texture2D(uCracks, vUv).r;
        float scorch = smoothstep(1.0, 0.2, r) * 0.8;
        vec3 glow = mix(vec3(0.4, 0.1, 1.0), vec3(1.0, 0.6, 1.0), uHeat) * c * uHeat * 3.0 * smoothstep(1.0, 0.3, r);
        gl_FragColor = vec4(glow, max(scorch, c * 0.9) * uA); }`,
  });
  const crater = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), craterMat); crater.rotation.x = -Math.PI / 2; crater.position.y = 0.014; crater.renderOrder = 2; scene.add(crater);
  const ND = 48;
  const debrisMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x6e665c, roughness: 0.9, flatShading: true }), ND);
  debrisMesh.castShadow = true; debrisMesh.frustumCulled = false; scene.add(debrisMesh);
  const debris = Array.from({ length: ND }, () => ({ p: new THREE.Vector3(0, -50, 0), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), s: 0, t: 0 }));
  { const zero = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < ND; i++) debrisMesh.setMatrixAt(i, zero); debrisMesh.instanceMatrix.needsUpdate = true; }
  let craterT = 99;

  // ---------------- ink orbs (dark core, burning violet fresnel, smoke trail, a real light each)
  const orbMat = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime }, transparent: false,
    vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = position; vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP; ${NOISE}
      void main(){ float fr = pow(1.0 - max(dot(vN, vV), 0.0), 2.0); float n = fbm(vP * 6.0 + vec3(0.0, uTime * 3.0, uTime));
        vec3 c = vec3(0.01, 0.0, 0.02) + vec3(0.7, 0.3, 1.6) * fr * 2.0 + vec3(1.0, 0.4, 1.0) * pow(n, 5.0) * 3.0;
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const orbGeo = new THREE.SphereGeometry(0.22, 24, 16);
  const orbs = [];

  // ---------------- state (unchanged game logic)
  const S = {
    hp, maxHp: hp, alive: false, state: 'hidden', t: 0, phase: 1,
    headPos: riftAt.clone().setY(-1), headLook: new THREE.Vector3(0, 0, 1),
    slamAt: new THREE.Vector3(), heartOpen: 0, hurt: 0, rise: 0, dissolve: 0, weakened: false,
    onHitPlayer: null, onDefeated: null, onWeakened: null, onImpact: null, targetsFn: null,
  };
  const pts = Array.from({ length: NR }, () => new THREE.Vector3());
  const tan = Array.from({ length: NR }, () => new THREE.Vector3()), nrm = Array.from({ length: NR }, () => new THREE.Vector3()), bin = Array.from({ length: NR }, () => new THREE.Vector3());
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

  function bodyCurve(t) {
    // base in the rift (pointing up) -> neck; a cubic Bezier with a travelling S-wave on top
    // the neck ends inside the head: at the model's neck cut (measured: its centre and outward normal in head space),
    // arriving along that normal so the flat cut sits inside the tube; straight behind the stand-in head otherwise
    const B = riftAt.clone().setY(-1.6 + 1.4 * S.rise);
    let H, inDir;
    if (neck) {
      head.updateMatrixWorld(true);
      H = head.localToWorld(neck.p.clone().addScaledVector(neck.n, -0.45));   // deep: the neck's own surface covers the cut's side facets
      inDir = neck.n.clone().transformDirection(head.matrixWorld);
    } else { H = S.headPos.clone().addScaledVector(S.headLook, -headLen * 0.12); inDir = S.headLook.clone().negate(); }
    const c1 = B.clone().add(new THREE.Vector3(0, 3.8 * S.rise, 0));
    const c2 = H.clone().addScaledVector(inDir, 2.6);   // arrive along the cut's axis
    const side = new THREE.Vector3(-S.headLook.z, 0, S.headLook.x).normalize();
    for (let i = 0; i < NR; i++) {
      const s = i / (NR - 1), u = 1 - s;
      const p = B.clone().multiplyScalar(u * u * u).addScaledVector(c1, 3 * u * u * s).addScaledVector(c2, 3 * u * s * s).addScaledVector(H, s * s * s);
      const wave = Math.sin(t * 2.2 - s * 7.0) * 0.38 * Math.sin(Math.PI * s);
      pts[i].copy(p.addScaledVector(side, wave).add(new THREE.Vector3(0, Math.cos(t * 1.7 - s * 5) * 0.14 * s, 0)));
    }
  }
  function buildTube() {
    // frames: tangent, a "back" normal (world up made orthogonal; parallel transport where the body is vertical)
    for (let i = 0; i < NR; i++) tan[i].copy(pts[Math.min(NR - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize();
    let prev = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i < NR; i++) {
      const T = tan[i];
      const up = UP.clone().addScaledVector(T, -UP.dot(T));
      const tr = prev.clone().addScaledVector(T, -prev.dot(T)).normalize();
      const w = THREE.MathUtils.clamp((up.length() - 0.25) / 0.4, 0, 1);
      nrm[i].copy(tr).lerp(up.normalize(), w).normalize(); prev.copy(nrm[i]);
      bin[i].crossVectors(T, nrm[i]).normalize();
    }
    const v = new THREE.Vector3(), d = new THREE.Vector3();
    for (let r = 0; r < NR; r++) {
      const s = r / (NR - 1), rad = radiusAt(s) * (1 - 0.6 * S.dissolve) * (ARM.ready && s < 0.9 ? 0.93 : 1);
      for (let k = 0; k <= RS; k++) {
        const a = (k / RS) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        // flatter belly (the -normal side), a slight keel on the back
        const belly = ca < 0 ? 0.82 : 1.0 + 0.08 * Math.pow(Math.max(0, ca), 8);
        d.copy(nrm[r]).multiplyScalar(ca * belly).addScaledVector(bin[r], sa);
        v.copy(pts[r]).addScaledVector(d, rad);
        const i = r * (RS + 1) + k;
        bPos[i * 3] = v.x; bPos[i * 3 + 1] = v.y; bPos[i * 3 + 2] = v.z;
        d.normalize(); bNrm[i * 3] = d.x; bNrm[i * 3 + 1] = d.y; bNrm[i * 3 + 2] = d.z;
      }
    }
    bodyGeo.attributes.position.needsUpdate = true; bodyGeo.attributes.normal.needsUpdate = true;
    bodyGeo.computeBoundingSphere();
    // spines on the back, sized with the body, leaning back along it
    for (let k = 0; k < NS; k++) {
      const s = 0.18 + 0.78 * (k / (NS - 1)), r = Math.round(s * (NR - 1));
      const rad = radiusAt(s) * (1 - 0.6 * S.dissolve);
      const at = pts[r].clone().addScaledVector(nrm[r], rad * 0.92);
      const mtx = new THREE.Matrix4().makeBasis(bin[r], nrm[r], tan[r].clone().negate());
      q.setFromRotationMatrix(mtx);
      const sz = (0.35 + 0.65 * Math.sin(Math.PI * s)) * (1 - 0.6 * S.dissolve) * (k % 2 ? 0.7 : 1);
      sc.set(sz, sz, sz); m4.compose(at, q, sc); spines.setMatrixAt(k, m4);
    }
    spines.instanceMatrix.needsUpdate = true;
    if (ARM.ready) updateSpineTex();
  }

  // damageable parts (registered with magic.targets while alive; order matters to main.js: heart, head, body)
  const heartTarget = { radius: 0.55, active: false, pos: () => heart.getWorldPosition(new THREE.Vector3()), onHit: (kind) => hit(kind, true) };
  const headTarget = { radius: 0.8, active: false, pos: () => head.position.clone(), onHit: (kind) => hit(kind, false) };
  const bodyTarget = { radius: 0.65, active: false, pos: () => pts[Math.floor(NR * 0.45)].clone(), onHit: (kind) => hit(kind, false) };
  magic.targets.add(heartTarget); magic.targets.add(headTarget); magic.targets.add(bodyTarget);

  function hit(kind, atHeart) {
    if (!S.alive) return;
    const dmgTable = { flick: 4, strong: 10, draco: 5, united: 999 };
    let d = dmgTable[kind] ?? 4;
    if (atHeart && S.heartOpen > 0.5) d *= 3;
    if (S.weakened && kind !== 'united') d = 0;
    S.hp = Math.max(kind === 'united' ? 0 : Math.ceil(S.maxHp * 0.2), S.hp - d);
    S.hurt = 1;
    // a hit bleeds ink smoke from the wound
    const at = atHeart ? heart.position : head.position;
    puffs(at, 10, 0.4, { color: INK, size: 0.35, alpha: 0.7, life: 1.6, lit: 0.2, speed: 1.6 });
    if (kind === 'strong' || atHeart) { S.onImpact?.(0.35); S.onImpactAt?.(at, 0.25); }
    if (!S.weakened && S.hp <= S.maxHp * 0.2) { S.weakened = true; S.state = 'weakened'; S.t = 0; S.onWeakened?.(); }
    if (S.hp <= 0) { S.alive = false; S.state = 'dying'; S.t = 0; S.onImpact?.(1); S.onImpactAt?.(head.position, 1); }
    if (S.hp < S.maxHp * 0.5) S.phase = 2;
  }

  function puffs(p, n, spread, { color = INK, size = 0.5, alpha = 0.5, life = 2.2, lit = 0, speed = 0.4, rise = 0.25, grow = 0.4 } = {}) {
    if (!smoke) return;
    for (let i = 0; i < n; i++) smoke.emit(p.clone().add(randDir().multiplyScalar(spread * Math.random())), randDir().multiplyScalar(speed * (0.3 + Math.random())), color,
      { size: size * (0.6 + Math.random() * 0.8), alpha, life: life * (0.7 + Math.random() * 0.6), lit, rise, grow });
  }
  function emitInk(p, n, spread = 0.4) {   // fine ink droplets (the old particle layer) for sharp detail on top of the smoke
    for (let i = 0; i < n; i++) { col.copy(INK); magic.P.emit(p.clone().add(randDir().multiplyScalar(spread * Math.random())), randDir().multiplyScalar(0.3).add(new THREE.Vector3(0, -0.4, 0)), col, { life: 0.9 + Math.random(), size: 0.06 + Math.random() * 0.08, drag: 1.5, grav: -2.5, ink: true }); }
  }

  function spitOrb(from, target) {
    const core = new THREE.Mesh(orbGeo, orbMat); core.position.copy(from); scene.add(core);
    const halo = spr(0xb070ff, 1.1); core.add(halo);
    const dir = target.clone().add(new THREE.Vector3(0, 1.1, 0)).sub(from).normalize();
    orbs.push({ core, halo, pos: from.clone(), vel: dir.multiplyScalar(S.phase === 2 ? 8.5 : 7), t: 0, target });
    puffs(from, 6, 0.2, { size: 0.3, alpha: 0.6, life: 0.9, lit: 0.5, color: new THREE.Color(0x2a1040), speed: 1.2 });
  }

  function slamImpact(at) {
    craterT = 0; crater.position.set(at.x, 0.014, at.z); crater.rotation.z = Math.random() * 6.28;
    // stone shards
    for (let i = 0; i < ND; i++) {
      const d = debris[i], a = Math.random() * 6.283, sp = 2 + Math.random() * 5;
      d.p.set(at.x + Math.cos(a) * 0.5, 0.15, at.z + Math.sin(a) * 0.5); d.v.set(Math.cos(a) * sp, 3 + Math.random() * 5, Math.sin(a) * sp);
      d.w.set(Math.random() * 12, Math.random() * 12, Math.random() * 12); d.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      d.s = 0.03 + Math.random() * 0.09; d.t = 0;
    }
    // a ring of floor dust rolling outward, ink smoke billowing up, glowing embers
    if (smoke) {
      for (let i = 0; i < 40; i++) { const a = (i / 40) * 6.283; smoke.emit(at.clone().add(new THREE.Vector3(Math.cos(a) * 0.6, 0.15, Math.sin(a) * 0.6)), new THREE.Vector3(Math.cos(a) * 5.5, 0.4, Math.sin(a) * 5.5), DUST, { size: 0.6, grow: 1.2, alpha: 0.45, life: 2.4, rise: 0.15 }); }
      puffs(at.clone().setY(0.5), 30, 0.8, { size: 0.9, alpha: 0.75, life: 2.6, speed: 1.5, grow: 0.8, rise: 0.4 });
    }
    for (let i = 0; i < 60; i++) { col.set(Math.random() < 0.5 ? VIOLET : 0xffb0ff); magic.P.emit(at.clone().setY(0.2), randDir().multiplyScalar(2 + Math.random() * 5).add(new THREE.Vector3(0, 2, 0)), col, { life: 0.8 + Math.random(), size: 0.03, drag: 1.5, grav: -6 }); }
    S.onImpact?.(0.9); S.onImpactAt?.(at, 0.9); S.onSlam?.(at);
  }

  const api = {
    S, group, get hp() { return S.hp; }, get maxHp() { return S.maxHp; },
    emerge() { group.visible = true; S.state = 'rising'; S.t = 0; S.alive = true; for (const t of [heartTarget, headTarget, bodyTarget]) t.active = true; },
    get weakened() { return S.weakened; },
    update(dt, t, players) {
      shared.uTime.value = t; riftU.uTime.value = t;
      S.hurt *= Math.exp(-dt * 8); shared.uHurt.value = S.hurt;
      smoke?.update(dt);
      // debris + crater keep animating after the slam
      craterT += dt; craterMat.uniforms.uHeat.value = Math.max(0, 1 - craterT / 2.5); craterMat.uniforms.uA.value = craterT < 7 ? Math.min(1, 1.2 - craterT / 7) : 0;
      for (let i = 0; i < ND; i++) {
        const d = debris[i]; if (d.s <= 0) continue;
        d.t += dt; d.v.y -= 14 * dt; d.p.addScaledVector(d.v, dt);
        if (d.p.y < d.s) { d.p.y = d.s; d.v.y *= -0.3; d.v.x *= 0.6; d.v.z *= 0.6; d.w.multiplyScalar(0.6); }
        d.r.x += d.w.x * dt; d.r.y += d.w.y * dt; d.r.z += d.w.z * dt;
        const s = d.s * Math.min(1, Math.max(0, (6 - d.t) / 1.5));
        q.setFromEuler(d.r); sc.setScalar(s); m4.compose(d.p, q, sc); debrisMesh.setMatrixAt(i, m4);
        if (d.t > 6) { d.s = 0; m4.makeScale(0, 0, 0); debrisMesh.setMatrixAt(i, m4); }
      }
      debrisMesh.instanceMatrix.needsUpdate = true;
      if (S.state === 'hidden') return;
      S.t += dt;
      const harry = players[0];
      const lookAt = (p, k) => { const d = p.clone().sub(S.headPos).normalize(); S.headLook.lerp(d, 1 - Math.exp(-dt * k)).normalize(); };
      const hover = (x, y, z, k = 2.5) => S.headPos.lerp(new THREE.Vector3(x, y, z), 1 - Math.exp(-dt * k));
      const open = S.state === 'dead' ? Math.max(0, riftU.uOpen.value - dt * 0.3) : Math.min(1, riftU.uOpen.value + dt * 0.45);
      riftU.uOpen.value = open;
      riftLight.intensity = open * (6 + 2 * Math.sin(t * 3.1)) * (S.state === 'dead' ? 0.3 : 1);
      if (S.state !== 'dead' && Math.random() < dt * 30 * open) { col.set(Math.random() < 0.7 ? VIOLET : TEAL); magic.P.emit(riftAt.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.5, 0.05, (Math.random() - 0.5) * 2.5)), new THREE.Vector3((Math.random() - 0.5) * 0.3, 1 + Math.random() * 1.5, (Math.random() - 0.5) * 0.3), col, { life: 2 + Math.random() * 2, size: 0.02 + Math.random() * 0.025, drag: 0.6, grav: 0.4 }); }
      if (smoke && S.state !== 'dead' && Math.random() < dt * 8 * open) puffs(riftAt.clone().setY(0.1), 1, 1.0, { size: 0.9, alpha: 0.35, life: 4, speed: 0.15, rise: 0.12, grow: 0.5, lit: 0.15, color: new THREE.Color(0x1a0e2a) });

      const sway = new THREE.Vector3(Math.sin(t * 0.7) * 1.6, 4.6 + Math.sin(t * 1.1) * 0.4, riftAt.z + 1.2 + Math.cos(t * 0.5) * 0.8);
      let openTarget = 0;
      switch (S.state) {
        case 'rising': {
          S.rise = Math.min(1, S.t / 3.2);
          hover(sway.x * S.rise, -1 + 6 * S.rise, sway.z, 3);
          lookAt(harry.clone().add(new THREE.Vector3(0, 1.5, 0)), 2);
          if (Math.random() < dt * 50) puffs(riftAt.clone().setY(0.3), 2, 1.2, { size: 0.8, alpha: 0.6, life: 2.5, speed: 1.2, rise: 0.8 });
          if (S.t > 3.6) { S.state = 'idle'; S.t = 0; }
          break;
        }
        case 'idle': {
          hover(sway.x, sway.y, sway.z);
          lookAt(harry.clone().add(new THREE.Vector3(0, 1.5, 0)), 3);
          const wait = S.phase === 2 ? 1.4 : 2.4;
          if (S.t > wait) { S.state = Math.random() < 0.55 ? 'orbs' : 'slam'; S.t = 0; S.shots = 0; S.slamAt.copy(harry).setY(0); }
          break;
        }
        case 'orbs': {
          hover(sway.x * 0.6, sway.y + 0.8, sway.z - 0.6, 3);
          lookAt(harry.clone().add(new THREE.Vector3(0, 1.2, 0)), 5);
          mouthGlow.scale.setScalar(0.1 + Math.min(1, S.t / 0.8) * 1.1);
          if (Math.random() < dt * 20) puffs(mouthGlow.getWorldPosition(new THREE.Vector3()), 1, 0.15, { size: 0.25, alpha: 0.5, life: 0.8, lit: 0.8, color: new THREE.Color(0x3a1060), speed: 0.3 });
          const n = S.phase === 2 ? 6 : 4;
          if (S.t > 0.9 + S.shots * 0.32 && S.shots < n) {
            const tgt = (S.shots % 3 === 2 && players[1]) ? players[1] : harry;
            spitOrb(mouthGlow.getWorldPosition(new THREE.Vector3()), tgt.clone());
            S.shots++; magic.flashAt(mouthGlow.getWorldPosition(new THREE.Vector3()), VIOLET, 8);
          }
          if (S.t > 0.9 + n * 0.32 + 0.6) { mouthGlow.scale.setScalar(0.1); S.state = 'open'; S.t = 0; }
          break;
        }
        case 'slam': {
          if (S.t < 0.9) S.slamAt.lerp(harry.clone().setY(0), 1 - Math.exp(-dt * 6));
          const tel = Math.min(1, S.t / 1.4);
          tele.position.set(S.slamAt.x, 0.02, S.slamAt.z); tele.scale.setScalar(4.6 * (0.3 + 0.7 * tel));
          tele.material.uniforms.uA.value = 0.5 + 0.5 * tel; tele.material.uniforms.uT.value = S.t;
          if (S.t < 1.4) { hover(S.slamAt.x * 0.4, 6.4, (S.slamAt.z + riftAt.z) / 2, 3); lookAt(S.slamAt, 4); }
          else if (S.t < 1.62) { hover(S.slamAt.x, 0.55, S.slamAt.z, 18); lookAt(S.slamAt.clone().add(S.headLook), 8); }
          if (!S.slammed && S.t >= 1.62) {
            S.slammed = true;
            const at = S.slamAt.clone().setY(0.2);
            magic.burst(at, 'strong', 1.5); emitInk(at, 80, 1.6); magic.ringAt(at.clone().setY(0.3), VIOLET, 6, 0.6); magic.addShake(0.6);
            slamImpact(at);
            tele.material.uniforms.uA.value = 0;
            for (let i = 0; i < players.length; i++) if (players[i].clone().setY(0).distanceTo(S.slamAt) < 2.3) S.onHitPlayer?.(i, 2, at);
          }
          if (S.t > 1.62) hover(S.slamAt.x, 0.7, S.slamAt.z, 6);
          if (S.t > 2.0) { S.slammed = false; S.state = 'open'; S.t = 0; S.openLong = true; }
          break;
        }
        case 'open': {
          openTarget = 1;
          const low = S.openLong;
          if (low) hover(S.slamAt.x * 0.7, 1.6 + S.t * 0.4, S.slamAt.z * 0.7 + riftAt.z * 0.3, 1.5);
          else hover(sway.x, sway.y - 0.6, sway.z);
          lookAt(harry.clone().add(new THREE.Vector3(0, 1.5, 0)), 2);
          if (S.t > (low ? 3.2 : 2.2)) { S.openLong = false; S.state = 'idle'; S.t = 0; }
          break;
        }
        case 'weakened': {
          openTarget = 1;
          hover(Math.sin(t * 2.3) * 1.2, 2.6 + Math.sin(t * 3.1) * 0.5, riftAt.z + 1.5, 2);
          lookAt(harry.clone().add(new THREE.Vector3(0, 1.4, 0)), 2);
          if (Math.random() < dt * 20) { emitInk(head.position, 2, 0.6); puffs(pts[Math.floor(Math.random() * NR)], 1, 0.3, { size: 0.5, alpha: 0.6 }); }
          break;
        }
        case 'dying': {
          openTarget = 1;
          S.dissolve = Math.min(1, S.t / 3.2); shared.uDissolve.value = S.dissolve;
          hover(S.headPos.x, S.headPos.y + dt * 0.5, S.headPos.z, 1);
          if (Math.random() < dt * 70) { const p = pts[Math.floor(Math.random() * NR)]; puffs(p, 2, 0.5, { size: 0.7, alpha: 0.7, life: 3, speed: 0.8, lit: 0.3, rise: 0.5 }); col.set(Math.random() < 0.5 ? VIOLET : 0xffc0ff); magic.P.emit(p, randDir().multiplyScalar(2), col, { life: 1.5, size: 0.05, drag: 1, grav: 0.5 }); }
          if (S.t > 3.4) { S.state = 'dead'; group.visible = false; for (const tg of [heartTarget, headTarget, bodyTarget]) tg.active = false; light.intensity = 0; heartLight.intensity = 0; puffs(S.headPos, 40, 1.5, { size: 1.0, alpha: 0.6, life: 4, speed: 1.5, lit: 0.6, rise: 0.6, color: new THREE.Color(0x2a1048) }); S.onDefeated?.(); }
          break;
        }
      }
      if (S.state === 'dead') { for (const l of orbLights) l.intensity = 0; pillar.visible = open > 0.01; return; }

      // pose the body, spines and head
      head.position.copy(S.headPos);   // head first: the neck end is taken from its pose
      head.lookAt(S.headPos.clone().add(S.headLook));
      head.scale.setScalar(1 - 0.7 * S.dissolve);
      bodyCurve(t);
      buildTube();
      const hi = Math.floor(NR * 0.4);   // the chest: below the neck in every pose
      // the heart sits just under the scales on the side facing Harry, so it can be seen (and aimed at)
      const toHarry = harry.clone().add(new THREE.Vector3(0, 1.4, 0)).sub(pts[hi]); toHarry.addScaledVector(tan[hi], -toHarry.dot(tan[hi])).normalize();
      heart.position.copy(pts[hi]).addScaledVector(toHarry, radiusAt(hi / (NR - 1)) * (ARM.ready ? 1.14 : 0.92));   // (out past the armour plates)
      S.heartOpen += (openTarget - S.heartOpen) * (1 - Math.exp(-dt * 5));
      shared.uHeartPos.value.copy(heart.position); shared.uHeartOpen.value = S.heartOpen;
      heart.scale.setScalar((0.2 + 0.9 * S.heartOpen) * (0.9 + 0.1 * Math.sin(t * 9)));
      heart.material.opacity = 0.15 + 0.85 * S.heartOpen; heartCore.material.opacity = S.heartOpen;
      heartTarget.radius = 0.35 + 0.35 * S.heartOpen;
      heartLight.position.copy(heart.position).addScaledVector(toHarry, 0.6); heartLight.intensity = 0.3 + 4 * S.heartOpen;   // lights the players' side, not the spines
      // the head's glow lights the floor and players below/in front of it, not the skull from inside
      light.position.copy(S.headPos).addScaledVector(S.headLook, 1.4).add(new THREE.Vector3(0, -1.2, 0)); light.intensity = 4 * Math.min(1, S.rise + 0.2);
      for (const e of eyes) e.material.opacity = 0.7 + 0.3 * Math.sin(t * 6);
      // smoke lights: rift, heart, head
      if (smoke) { smoke.setLight(0, riftAt.clone().setY(0.5), col.set(0x7a4cff).multiplyScalar(1.6 * open)); smoke.setLight(1, heart.position, col.set(HEART).multiplyScalar(1.5 * S.heartOpen)); smoke.setLight(2, S.headPos, col.set(VIOLET).multiplyScalar(0.8)); }
      // the body sheds ink smoke and violet motes
      if (Math.random() < dt * 45) { const i = Math.floor(Math.random() * NR), s = i / (NR - 1); puffs(pts[i].clone().addScaledVector(nrm[i], radiusAt(s) * 0.6), 1, radiusAt(s) * 0.5, { size: 0.3 + radiusAt(s) * 0.8, alpha: 0.45, life: 2.4, speed: 0.15, rise: -0.05, grow: 0.5 }); }
      if (Math.random() < dt * 25) { const p = pts[Math.floor(Math.random() * NR)]; col.set(Math.random() < 0.5 ? VIOLET : TEAL); magic.P.emit(p.clone().add(randDir().multiplyScalar(0.5)), new THREE.Vector3(0, 0.4, 0), col, { life: 1.2, size: 0.03, drag: 1, grav: 0.3 }); }
      if (Math.random() < dt * 6) emitInk(head.position.clone().addScaledVector(S.headLook, 0.6).add(new THREE.Vector3(0, -0.35, 0)), 1, 0.15);   // drool

      // orbs
      orbLights.forEach(l => { l.intensity = 0; });
      for (let i = orbs.length - 1; i >= 0; i--) {
        const o = orbs[i]; o.t += dt;
        if (o.t < 0.5) { const want = o.target.clone().add(new THREE.Vector3(0, 1.1, 0)).sub(o.pos).normalize().multiplyScalar(o.vel.length()); o.vel.lerp(want, dt * 2.0); }
        o.pos.addScaledVector(o.vel, dt); o.core.position.copy(o.pos); o.core.rotation.y += dt * 5; o.halo.material.rotation += dt * 4;
        if (i < orbLights.length) { orbLights[i].position.copy(o.pos); orbLights[i].intensity = 4; }
        if (smoke) smoke.emit(o.pos.clone().add(randDir().multiplyScalar(0.1)), o.vel.clone().multiplyScalar(-0.05), INK, { size: 0.28, grow: 0.5, alpha: 0.7, life: 0.9, lit: 0.1, rise: 0 });
        emitInk(o.pos, 1, 0.12);
        let hitIdx = -1;
        for (let k = 0; k < players.length; k++) if (players[k].clone().add(new THREE.Vector3(0, 1.1, 0)).distanceTo(o.pos) < 0.55) { hitIdx = k; break; }
        if (hitIdx >= 0 || o.pos.y < 0.1 || o.t > 4) {
          emitInk(o.pos, 30, 0.5); col.set(VIOLET); for (let k = 0; k < 30; k++) magic.P.emit(o.pos, randDir().multiplyScalar(3), col, { life: 0.6, size: 0.04, drag: 2, grav: -2 });
          puffs(o.pos, 14, 0.3, { size: 0.5, alpha: 0.7, life: 1.6, speed: 2.2, lit: 0.3 });
          magic.flashAt(o.pos, VIOLET, 6);
          if (hitIdx >= 0) { S.onHitPlayer?.(hitIdx, 1, o.pos.clone()); S.onImpact?.(0.5); S.onImpactAt?.(o.pos, 0.5); }
          scene.remove(o.core); o.halo.material.dispose(); orbs.splice(i, 1);
        }
      }
    },
  };
  return api;
}

// the Tripo head's own facing, corrected so its snout points along +Z (checked in game: it already does)
const HEAD_YAW = 0;
