// Distant countryside around an outdoor level: rolling terrain out to the far plane with a patchwork of fields
// (meadow greens, hay, a ploughed strip), darker hedgerows along the field edges, and clumps of trees and copses.
// Seen through the level's fog it reads as land fading into the air, instead of dome hills on a flat plane.
//   buildCountryside(group, { centre, inner, outer, seed })
import * as THREE from 'three';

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

export function buildCountryside(group, { centre = new THREE.Vector3(), inner = 28, outer = 145, seed = 5 } = {}) {
  const fbm = makeNoise(seed), cell = makeNoise(seed + 7), r = rng(seed + 3);
  const height = (x, z) => {
    const d = Math.hypot(x - centre.x, z - centre.z);
    const rise = smooth(inner + 4, inner + 45, d);   // flat by the garden, rolling further out
    return -0.06 + rise * (fbm(x * 0.012, z * 0.012) * 16 - 3 + fbm(x * 0.045, z * 0.045, 3) * 3.5) + smooth(90, outer, d) * 10;
  };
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

  // ---- trees: copses and hedgerow trees, as lumpy crowns on short trunks (instanced)
  const blob = new THREE.SphereGeometry(1, 14, 10);   // smooth (indexed) crown, made lumpy below
  { const p = blob.attributes.position; const v = new THREE.Vector3();   // lumpy crowns
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(0.85 + 0.3 * fbm(v.x * 2 + 4, v.z * 2 + v.y * 3, 2)); p.setXYZ(i, v.x, v.y, v.z); }
    blob.computeVertexNormals(); }
  const N = 1400, trees = new THREE.InstancedMesh(blob, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }), N);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.16, 1, 6).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x3a2c20, roughness: 1 }), N);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), tc = new THREE.Color();
  const greens = [0x2e4a24, 0x3a5a2a, 0x445f2c, 0x34502a, 0x506a30];
  let k = 0;
  const place = (x, z, size) => {
    if (k >= N) return;
    const d = Math.hypot(x - centre.x, z - centre.z); if (d < inner + 6 || d > outer - 5) return;
    s.set(size * (0.9 + r() * 0.4), size * (0.8 + r() * 0.5), size * (0.9 + r() * 0.4));
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28);
    m.compose(new THREE.Vector3(x, height(x, z) + s.y * 1.1, z), q, s);   // crown raised a little: reads as trees, not bushes
    trunks.setMatrixAt(k, new THREE.Matrix4().compose(new THREE.Vector3(x, height(x, z) - 0.2, z), q, new THREE.Vector3(size * 0.9, s.y * 1.3, size * 0.9)));
    trees.setMatrixAt(k, m); trees.setColorAt(k, tc.set(greens[Math.floor(r() * greens.length)]).multiplyScalar(0.85 + r() * 0.3)); k++;
  };
  for (let c2 = 0; c2 < 38; c2++) {   // copses
    const a = r() * 6.28, d = inner + 30 + r() * (outer - inner - 45), cx = centre.x + Math.cos(a) * d, cz = centre.z + Math.sin(a) * d;
    const n = 10 + Math.floor(r() * 22), spread = 4 + r() * 8;
    for (let i = 0; i < n; i++) place(cx + (r() - 0.5) * spread * 2, cz + (r() - 0.5) * spread * 2, 1.5 + r() * 1.5);
  }
  for (let i = 0; i < 2000 && k < N; i++) {   // single trees along hedgerows (field edges)
    const a = r() * 6.28, d = inner + 8 + r() * (outer - inner - 15), x = centre.x + Math.cos(a) * d, z = centre.z + Math.sin(a) * d;
    const wx = x + fbm(x * 0.02, z * 0.02) * 30, wz = z + fbm(z * 0.02 + 9, x * 0.02) * 30;
    const fx = wx / 26, fz = wz / 20, edge = Math.min(fx - Math.floor(fx), 1 - (fx - Math.floor(fx)), fz - Math.floor(fz), 1 - (fz - Math.floor(fz)));
    if (edge < 0.04 && r() < 0.5 && d > inner + 22) place(x, z, 1.2 + r() * 1.3);
  }
  trees.count = k; trees.instanceMatrix.needsUpdate = true; if (trees.instanceColor) trees.instanceColor.needsUpdate = true;
  trees.castShadow = false; trees.receiveShadow = true; trees.name = 'countryTrees'; group.add(trees);
  trunks.count = k; trunks.instanceMatrix.needsUpdate = true; trunks.name = 'countryTrunks'; group.add(trunks);
  return { land, trees, height };
}
