// Distant countryside around an outdoor level: rolling terrain out to the far plane with a patchwork of fields
// (meadow greens, hay, a ploughed strip), darker hedgerows along the field edges, and clumps of trees and copses.
// Seen through the level's fog it reads as land fading into the air, instead of dome hills on a flat plane.
//   buildCountryside(group, { centre, inner, outer, seed })
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createTreeKinds, leafMaterial, woodMaterial } from './trees.js';

// Tripo tree models (art/props/tree_<species>.glb, base at 0, 1 unit tall) take over from the leaf-card trees of each
// species once they load: the detailed version for trees within LOD_NEAR of the level's centre, a lighter one
// (tree_<species>_lo.glb) beyond. The card trees stay if a model is missing.
const TREE_MODEL = { broadleaf0: 'tree_oak', broadleaf1: 'tree_lime', poplar: 'tree_poplar', conifer: 'tree_pine', hedgetree: 'tree_hawthorn' };
const LOD_NEAR = 70;

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
// smooth value noise / fbm (CPU, for heights and field colours)
function makeNoise(seed) {
  const r = rng(seed), P = new Float32Array(512); for (let i = 0; i < 512; i++) P[i] = r();
  const h = (x, z) => P[((x * 73856093) ^ (z * 19349663)) & 511];
  const n = (x, z) => { const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
    return (h(xi, zi) * (1 - u) + h(xi + 1, zi) * u) * (1 - v) + (h(xi, zi + 1) * (1 - u) + h(xi + 1, zi + 1) * u) * v; };
  return (x, z, oct = 4) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += a * n(x * f, z * f); f *= 2.07; a *= 0.5; } return s / (1 - Math.pow(0.5, oct)); };
}
const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

// keepOut(x, z) 0..1: ground a village (town.js) stands on: flattened, mown grass, no fields or copses there.
// extraTrees: [{ x, z, kind, scale }] planted as given (the village's garden trees).
export function buildCountryside(group, { centre = new THREE.Vector3(), inner = 28, outer = 145, seed = 5, keepOut = () => 0, extraTrees = [], near = inner } = {}) {
  // near: where the rolling land and the trees begin (the terrain itself starts at inner)
  const fbm = makeNoise(seed), cell = makeNoise(seed + 7), r = rng(seed + 3);
  const height = (x, z) => {
    const d = Math.hypot(x - centre.x, z - centre.z);
    const rise = smooth(near + 4, near + 45, d);   // flat by the garden, rolling further out
    const h = -0.06 + rise * (fbm(x * 0.012, z * 0.012) * 16 - 3 + fbm(x * 0.045, z * 0.045, 3) * 3.5) + smooth(90, outer, d) * 10;
    const k = keepOut(x, z); return h + (-0.04 - h) * k;
  };
  const mown = new THREE.Color(0x5c8a36);
  // ---- terrain: a polar grid (dense near, sparse far), vertex coloured
  const NR = 70, NA = 160, pos = [], col = [], idx = [];
  const meadow = [new THREE.Color(0x5f8a3a), new THREE.Color(0x6f9640), new THREE.Color(0x4f7a34), new THREE.Color(0xa7a456), new THREE.Color(0x7f8f3e), new THREE.Color(0x6a5a3e)];
  const hedge = new THREE.Color(0x2f4a22), c = new THREE.Color();
  for (let i = 0; i <= NR; i++) {
    const t = i / NR, rad = inner + (outer - inner) * t * t;
    for (let j = 0; j < NA; j++) {
      const a = j / NA * Math.PI * 2, x = centre.x + Math.cos(a) * rad, z = centre.z + Math.sin(a) * rad;
      pos.push(x, height(x, z), z);
      // fields: a warped grid of plots, each its own crop; hedgerows along the plot edges
      const wx = x + fbm(x * 0.02, z * 0.02) * 30, wz = z + fbm(z * 0.02 + 9, x * 0.02) * 30;
      const fx = wx / 26, fz = wz / 20, px = Math.floor(fx), pz = Math.floor(fz);
      const pick = cell(px * 3.17 + 0.5, pz * 2.71 + 0.5, 1);
      c.copy(meadow[Math.min(meadow.length - 1, Math.floor(pick * pick * meadow.length * 1.15))]);
      const edge = Math.min(fx - px, 1 - (fx - px), fz - pz, 1 - (fz - pz));
      c.lerp(hedge, smooth(0.06, 0.0, edge) * 0.85);
      c.lerp(mown, Math.max(keepOut(x, z), 1 - smooth(near - 4, near + 6, rad)));   // mown grass by the house / village
      c.multiplyScalar(0.85 + fbm(x * 0.15, z * 0.15, 2) * 0.3);   // texture within a field
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) {
    const a = i * NA + j, b = i * NA + (j + 1) % NA, cc = (i + 1) * NA + j, d = (i + 1) * NA + (j + 1) % NA;
    idx.push(a, b, cc, b, d, cc);   // (upward-facing winding)
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  const land = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
  land.receiveShadow = true; land.name = 'countryside'; group.add(land);

  // ---- trees (trees.js): leaf-cluster crowns on trunks and limbs, several species, instanced per species.
  // Copses are mostly broadleaf with a few conifers; hedgerows carry small hedge trees, broadleaf and the odd poplar.
  const kinds = createTreeKinds(seed + 11), leafMat = leafMaterial(), barkMat = woodMaterial(), CAP = 700;
  const sets = kinds.map(kd => {
    const leaves = new THREE.InstancedMesh(kd.leaves, leafMat, CAP), wood = new THREE.InstancedMesh(kd.wood, barkMat, CAP);
    leaves.name = 'tree_' + kd.name; leaves.castShadow = false; leaves.receiveShadow = true; wood.receiveShadow = true;
    group.add(leaves, wood); return { kd, leaves, wood, n: 0, mats: [] };
  });
  const byName = n => sets.find(s => s.kd.name === n) || sets[0];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), tc = new THREE.Color();
  const tints = [0xf2f8e8, 0xe2eed0, 0xf8f4d8, 0xd8e6c8, 0xeef2d0, 0xe0e8c0];   // per-tree foliage shade (x vertex colour)
  const place = (x, z, kindName, scale = 1, exact = false) => {
    const set = byName(kindName); if (set.n >= CAP) return;
    const d = Math.hypot(x - centre.x, z - centre.z);
    if (!exact && (d < near + 14 || d > outer - 4 || keepOut(x, z) > 0.02)) return;
    const k = scale * (0.8 + r() * 0.4);
    s.set(k * (0.9 + r() * 0.2), k * (0.9 + r() * 0.25), k * (0.9 + r() * 0.2));
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28);
    m.compose(new THREE.Vector3(x, height(x, z) - 0.15, z), q, s);
    set.leaves.setMatrixAt(set.n, m); set.wood.setMatrixAt(set.n, m);
    set.mats.push({ m: m.clone(), d });
    set.leaves.setColorAt(set.n, tc.set(tints[Math.floor(r() * tints.length)]).multiplyScalar(0.9 + r() * 0.2));
    set.n++;
  };
  for (let c2 = 0; c2 < 40; c2++) {   // copses
    const a = r() * 6.28, d = near + 26 + r() * (outer - near - 40), cx = centre.x + Math.cos(a) * d, cz = centre.z + Math.sin(a) * d;
    const n = 6 + Math.floor(r() * 12), spread = 5 + r() * 9;
    for (let i = 0; i < n; i++) place(cx + (r() - 0.5) * spread * 2, cz + (r() - 0.5) * spread * 2, r() < 0.2 ? 'conifer' : r() < 0.5 ? 'broadleaf0' : 'broadleaf1');
  }
  for (let i = 0; i < 2600; i++) {   // hedgerow trees along the field edges
    const a = r() * 6.28, d = near + 14 + r() * (outer - near - 18), x = centre.x + Math.cos(a) * d, z = centre.z + Math.sin(a) * d;
    const wx = x + fbm(x * 0.02, z * 0.02) * 30, wz = z + fbm(z * 0.02 + 9, x * 0.02) * 30;
    const fx = wx / 26, fz = wz / 20, edge = Math.min(fx - Math.floor(fx), 1 - (fx - Math.floor(fx)), fz - Math.floor(fz), 1 - (fz - Math.floor(fz)));
    if (edge < 0.035 && r() < 0.45) { const p = r(); place(x, z, p < 0.6 ? 'hedgetree' : p < 0.9 ? 'broadleaf' + (r() < 0.5 ? 0 : 1) : 'poplar'); }
  }
  for (const t of extraTrees) place(t.x, t.z, t.kind, t.scale ?? 1, true);
  for (const st of sets) {
    for (const im of [st.leaves, st.wood]) { im.count = st.n; im.instanceMatrix.needsUpdate = true; }
    if (st.leaves.instanceColor) st.leaves.instanceColor.needsUpdate = true;
  }
  // swap in the models: per species, every mesh of the model instanced at each tree (scaled to the card tree's height)
  const loader = new GLTFLoader();
  for (const st of sets) {
    const name = TREE_MODEL[st.kd.name]; if (!name || !st.n) continue;
    Promise.all([loader.loadAsync(`art/props/${name}.glb`), loader.loadAsync(`art/props/${name}_lo.glb`).catch(() => null)]).then(([hi, lo]) => {
      const lists = [st.mats.filter(t => t.d < LOD_NEAR), st.mats.filter(t => t.d >= LOD_NEAR)];
      [hi, lo ?? hi].forEach((gl, li) => {
        const list = lists[li]; if (!list.length) return;
        const root = gl.scene; root.updateMatrixWorld(true);
        const unit = new THREE.Matrix4().makeScale(st.kd.height, st.kd.height, st.kd.height);
        root.traverse(o => {
          if (!o.isMesh) return;
          const mat = o.material.clone(); mat.envMapIntensity = 0.5;
          const im = new THREE.InstancedMesh(o.geometry, mat, list.length);
          list.forEach((t, i) => im.setMatrixAt(i, new THREE.Matrix4().multiplyMatrices(t.m, unit).multiply(o.matrixWorld)));
          im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
          im.castShadow = li === 0; im.receiveShadow = true; im.name = `treemodel_${name}_${li ? 'lo' : 'hi'}`;
          group.add(im);
        });
      });
      st.leaves.visible = false; st.wood.visible = false;
    }).catch(() => {});
  }
  return { land, trees: sets, height };
}

// Low mist lying over the fields (dawn): a few soft horizontal layers. Where the land rises above a layer it hides
// it, so the mist pools in the valleys. Drifts slowly; brighter and warmer looking toward the sun (forward scatter).
export function addMist(group, { centre = new THREE.Vector3(), inner = 34, outer = 150, color = 0xe8d4cc, sunDir = new THREE.Vector3(1, 0.1, 0), layers = [0.9, 2.0, 3.4] } = {}) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uSun: { value: sunDir.clone().normalize() }, uTime: { value: 0 }, uC: { value: centre.clone() }, uIn: { value: inner }, uOut: { value: outer } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform vec3 uColor, uSun, uC; uniform float uTime, uIn, uOut; varying vec3 vW;
      float h(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y); }
      float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.1+7.3; a*=.5; } return s; }
      void main(){
        float d = length(vW.xz - uC.xz);
        float ring = smoothstep(uIn, uIn + 25.0, d) * (1.0 - smoothstep(uOut - 20.0, uOut, d));
        float m = fbm(vW.xz * 0.035 + vec2(uTime * 0.004, uTime * 0.0015)) ;
        m = smoothstep(0.35, 0.8, m) * ring;
        vec3 view = normalize(vW - cameraPosition);
        float toward = pow(max(dot(view, uSun), 0.0), 3.0);
        vec3 c = uColor * (0.92 + 0.35 * toward);
        gl_FragColor = vec4(c, m * 0.42);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const t0 = performance.now();
  for (const y of layers) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 96, 4).rotateX(-Math.PI / 2), mat);
    ring.position.set(centre.x, y, centre.z); ring.renderOrder = 2; ring.name = 'mist';
    ring.onBeforeRender = () => { mat.uniforms.uTime.value = (performance.now() - t0) / 1000; };
    group.add(ring);
  }
}
