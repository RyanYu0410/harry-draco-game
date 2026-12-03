// Procedural trees for the distant countryside (landscape.js): a tapering trunk with a few limbs, and a crown built
// from many leaf clusters (crossed quads with a painted leaf texture, alpha-tested). Crown normals point out from the
// crown's centre, so sunlight wraps the canopy like real foliage instead of lighting each card separately, and the
// vertex colours darken inside and underneath the crown (self-shading). Several species shapes, each one geometry
// drawn instanced.
//   createTreeKinds(seed) -> [{ name, wood: BufferGeometry, leaves: BufferGeometry, height }]
//   leafMaterial(), woodMaterial()
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

let _leafTex = null;
function leafTexture() {
  if (_leafTex) return _leafTex;
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), r = rng(31);
  g.clearRect(0, 0, 256, 256);
  // a dense clump of small leaves, thinning toward the edge of the card (so cluster outlines are ragged)
  // sprigs: small groups of leaves along short twigs, scattered over the card with a lobed (irregular) outline, so a
  // card never reads as a disc; leaf shades vary only a little (the crown's own shading does the rest)
  const lobes = Array.from({ length: 7 }, () => [r() * 6.28, 0.25 + r() * 0.2]);
  const outline = a => 0.72 + lobes.reduce((s, [p, k]) => s + Math.cos(a * 3 + p) * k * 0.12, 0);
  for (let i = 0; i < 520; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 100 * outline(a);   // (kept inside the card: no straight cut edges)
    const sx = 128 + Math.cos(a) * d, sy = 128 + Math.sin(a) * d, dir = r() * 6.28;
    for (let k = 0; k < 6; k++) {
      const x = sx + Math.cos(dir) * k * 3.2 + (r() - 0.5) * 4, y = sy + Math.sin(dir) * k * 3.2 + (r() - 0.5) * 4;
      const v = 0.78 + r() * 0.22;
      g.save(); g.translate(x, y); g.rotate(dir + (r() - 0.5) * 1.6);
      g.fillStyle = `rgb(${Math.round(80 * v + 40)},${Math.round(112 * v + 78)},${Math.round(40 * v + 22)})`;
      g.beginPath(); g.ellipse(0, 0, 2.6 + r() * 2, 1.3 + r() * 1, 0, 0, Math.PI * 2); g.fill(); g.restore();
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true;
  return (_leafTex = t);
}
export function leafMaterial() {
  return new THREE.MeshStandardMaterial({ map: leafTexture(), alphaTest: 0.3, alphaToCoverage: true, side: THREE.DoubleSide, vertexColors: true, roughness: 0.9, metalness: 0 });
}
let _bark = null;
export function woodMaterial() {
  if (!_bark) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d'), r = rng(5);
    g.fillStyle = '#4a3a2c'; g.fillRect(0, 0, 64, 256);
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(${20 + r() * 30},${16 + r() * 20},${10 + r() * 14},0.6)`; g.fillRect(r() * 64, r() * 256, 1 + r() * 2, 10 + r() * 40); }
    _bark = new THREE.CanvasTexture(c); _bark.colorSpace = THREE.SRGBColorSpace; _bark.wrapS = _bark.wrapT = THREE.RepeatWrapping;
  }
  return new THREE.MeshStandardMaterial({ map: _bark, color: 0xb0a090, roughness: 1 });
}

// a limb from a to b (a tapered cylinder)
function limb(a, b, r0, r1) {
  const d = b.clone().sub(a), len = d.length();
  const geo = new THREE.CylinderGeometry(r1, r0, len, 6, 1, true).translate(0, len / 2, 0);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return geo.translate(a.x, a.y, a.z);
}

// crown of leaf clusters inside an ellipsoid (rx, ry) centred at height cy; `shape(t)` narrows it with height (conifers)
function crown(r, { cy, rx, ry, n, card, shape = () => 1 }) {
  const quads = [], C = new THREE.Vector3(0, cy, 0);
  for (let i = 0; i < n; i++) {
    // points biased to the outer shell (that's where the leaves are)
    let p;
    for (let k = 0; k < 20; k++) {
      p = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1);
      if (p.lengthSq() <= 1 && p.lengthSq() > 0.25) break;
    }
    const t = (p.y + 1) / 2, w = shape(t);
    p.set(p.x * rx * w, cy + p.y * ry, p.z * rx * w);
    const size = card * (0.75 + r() * 0.5) * (0.6 + 0.4 * w);
    // three crossed cards per cluster, randomly turned
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6.28, r() * 6.28, r() * 6.28));
    for (const [ax, ay] of [[0, 0], [Math.PI / 2, 0], [0, Math.PI / 2]]) {
      const g = new THREE.PlaneGeometry(size, size);
      g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(ax, ay, 0))).applyQuaternion(q).translate(p.x, p.y, p.z);
      // normals from the crown centre (spherical), colours: darker low and deep inside
      const P = g.attributes.position, N = g.attributes.normal, col = [];
      for (let v = 0; v < P.count; v++) {
        const pv = new THREE.Vector3().fromBufferAttribute(P, v), off = pv.clone().sub(C);
        const nrm = new THREE.Vector3(off.x / rx, off.y / ry * 0.8 + 0.25, off.z / rx).normalize();
        N.setXYZ(v, nrm.x, nrm.y, nrm.z);
        const depth = Math.min(1, off.clone().set(off.x / rx, off.y / ry, off.z / rx).length());   // 0 centre .. 1 shell
        const low = THREE.MathUtils.clamp((pv.y - (cy - ry)) / (2 * ry), 0, 1);
        const k = (0.45 + 0.55 * depth) * (0.62 + 0.38 * low);
        col.push(k, k, k);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      quads.push(g);
    }
  }
  return mergeGeometries(quads);
}

export function createTreeKinds(seed = 1) {
  const r = rng(seed), kinds = [];
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // broadleaf (oak / ash-like): short trunk, spreading limbs, wide round crown
  for (let i = 0; i < 2; i++) {
    const H = 9 + r() * 3, cy = H * 0.62, rx = H * 0.38, ry = H * 0.3;
    const parts = [limb(V(0, 0, 0), V(0, H * 0.45, 0), 0.32, 0.22)];
    for (let k = 0; k < 5; k++) { const a = k / 5 * 6.28 + r(); parts.push(limb(V(0, H * 0.4, 0), V(Math.cos(a) * rx * 0.6, cy + (r() - 0.3) * ry * 0.6, Math.sin(a) * rx * 0.6), 0.16, 0.05)); }
    kinds.push({ name: 'broadleaf' + i, height: H, wood: mergeGeometries(parts), leaves: crown(r, { cy, rx, ry, n: 70, card: 2.3 }) });
  }
  // tall narrow (poplar-like)
  { const H = 13 + r() * 3, cy = H * 0.58, rx = H * 0.13, ry = H * 0.4;
    kinds.push({ name: 'poplar', height: H, wood: limb(V(0, 0, 0), V(0, H * 0.75, 0), 0.25, 0.08), leaves: crown(r, { cy, rx, ry, n: 55, card: 1.7 }) }); }
  // conifer: cone-shaped crown down most of the trunk
  { const H = 11 + r() * 3, cy = H * 0.5, rx = H * 0.22, ry = H * 0.45;
    kinds.push({ name: 'conifer', height: H, wood: limb(V(0, 0, 0), V(0, H * 0.95, 0), 0.28, 0.04),
      leaves: crown(r, { cy, rx, ry, n: 65, card: 1.6, shape: t => Math.max(0.08, 1 - t * 0.95) }) }); }
  // a rounder small tree / big shrub (hawthorn-like), for hedgerows
  { const H = 5.5 + r() * 1.5, cy = H * 0.6, rx = H * 0.42, ry = H * 0.34;
    kinds.push({ name: 'hedgetree', height: H, wood: limb(V(0, 0, 0), V(0, H * 0.5, 0), 0.16, 0.08), leaves: crown(r, { cy, rx, ry, n: 42, card: 1.6 }) }); }
  return kinds;
}
