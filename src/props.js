// Detailed scene props (Tripo models made game-ready by tools/blender/prop_prep.py -> art/props/<name>.glb, origin at
// the bottom centre, front toward +Z). A level places them with place(); the simple primitive stand-ins it passes as
// `fallback` stay visible until the model has loaded (and for good if a file is missing).
// Every placement of one model is drawn as GPU instances (one InstancedMesh per part of the model), so forty shrubs
// or thirty bookcases cost a handful of draw calls; `instanced: false` gives a real copy instead (for onLoad code that
// needs the model's geometry, e.g. finding candle tips).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const cache = new Map();
function load(name) {
  if (!cache.has(name)) {
    cache.set(name, loader.loadAsync(`art/props/${name}.glb`).then(g => {
      const root = g.scene;
      root.traverse(o => {
        if (!o.isMesh) return;
        const m = o.material;
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (m[k]) m[k].anisotropy = 8;
      });
      root.updateMatrixWorld(true);
      root.userData.size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
      return root;
    }).catch(() => null));
  }
  return cache.get(name);
}

// scale vector for a fit request against the model's size
function fitScale(size, fit, scale) {
  if (!fit) return new THREE.Vector3(scale, scale, scale);
  const k = { x: fit.w ? fit.w / size.x : null, y: fit.h ? fit.h / size.y : null, z: fit.d ? fit.d / size.z : null };
  const given = Object.values(k).filter(v => v !== null), mean = given.reduce((a, b) => a + b, 0) / given.length;
  return new THREE.Vector3(k.x ?? mean, k.y ?? mean, k.z ?? mean);
}

export function createProps(parent, { envIntensity = 0.6, shadows = true } = {}) {
  const pending = new Map();   // name -> placements waiting for the model
  function build(name, src, list) {
    const hide = p => { for (const f of [].concat(p.fallback).flat()) if (f) f.visible = false; };
    const inst = list.filter(p => p.instanced !== false), solo = list.filter(p => p.instanced === false);
    if (inst.length) {
      const mats = inst.map(p => new THREE.Matrix4().compose(p.pos, new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rotX, p.rotY, 0, 'YXZ')), fitScale(src.userData.size, p.fit, p.scale)));
      src.traverse(o => {
        if (!o.isMesh) return;
        const mat = o.material.clone(); mat.envMapIntensity = envIntensity;
        const im = new THREE.InstancedMesh(o.geometry, mat, inst.length);
        const local = o.matrixWorld;   // the part's place inside the model
        mats.forEach((m, i) => im.setMatrixAt(i, new THREE.Matrix4().multiplyMatrices(m, local)));
        im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
        im.castShadow = shadows && inst.some(p => p.castShadow !== false); im.receiveShadow = true;
        im.name = `prop:${name}`; parent.add(im);
      });
      inst.forEach(p => { hide(p); p.onLoad?.(p.g, null); });
    }
    for (const p of solo) {
      const copy = src.clone(true);
      copy.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.envMapIntensity = envIntensity; o.castShadow = shadows; o.receiveShadow = true; } });
      copy.scale.copy(fitScale(src.userData.size, p.fit, p.scale));
      p.g.add(copy); p.g.updateMatrixWorld(true);
      hide(p); p.onLoad?.(p.g, copy);
    }
  }
  return {
    // pos: floor point (Vector3), rotY radians.
    // fit: { w, h, d } target size in metres along x / y / z (any subset; missing axes follow the mean scale of the
    //      given ones, so { h: 3 } is a uniform fit to 3 m tall); or scale: a plain uniform multiplier.
    // fallback: stand-ins hidden once the model is in; onLoad(group, model|null) for extras.
    // rotX tips the model (e.g. Math.PI hangs a floor-style piece from a ceiling)
    place(name, pos, { rotY = 0, rotX = 0, fit = null, scale = 1, fallback = [], onLoad, instanced = true, castShadow = true } = {}) {
      const g = new THREE.Group(); g.position.copy(pos); g.rotation.set(rotX, rotY, 0, 'YXZ'); parent.add(g);
      const p = { pos: pos.clone(), rotY, rotX, fit, scale, fallback, onLoad, instanced, castShadow, g };
      if (!pending.has(name)) {
        pending.set(name, []);
        // build once every synchronous placement of this level has been queued
        Promise.resolve().then(() => load(name)).then(src => { const list = pending.get(name); pending.set(name, 'done'); if (src) build(name, src, list); });
      }
      const list = pending.get(name);
      if (list === 'done') load(name).then(src => src && build(name, src, [p]));
      else list.push(p);
      return g;
    },
  };
}

// Modular surfaces (tools/blender/surface_prep.py: walls have their back face at z = 0 and face +Z, floor tiles have
// their top at y = 0). Pieces are stretched slightly so a whole number of them fills the span exactly.
// Wall run from (x0, z0) to (x1, z1) on the floor, front facing `inward` (a unit vector in xz), height h from y0.
export function tileWall(props, name, { x0, z0, x1, z1, inward, h, y0 = 0, piece = 3, rows = null, fallback = [] }) {
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / piece)), w = len / n;
  const nr = rows ?? Math.max(1, Math.round(h / piece)), rh = h / nr;
  const rotY = Math.atan2(inward.x, inward.z);
  for (let i = 0; i < n; i++) for (let r = 0; r < nr; r++) {
    const t = (i + 0.5) / n;
    props.place(name, new THREE.Vector3(x0 + (x1 - x0) * t, y0 + r * rh, z0 + (z1 - z0) * t), { rotY, fit: { w: w + 0.02, h: rh + 0.01 }, castShadow: false, fallback });
  }
}
// Floor tiles over [x0, x1] x [z0, z1], tops at height y.
// `thick` squashes the tile's height (and with it any warp of the slab), so the top stays flat and above the ground.
// `overlap` grows each tile past its cell so bevelled slab edges don't leave gaps.
export function tileFloor(props, name, { x0, x1, z0, z1, y = 0, piece = 3, thick = null, overlap = 0.005, fallback = [] }) {
  const nx = Math.max(1, Math.round((x1 - x0) / piece)), nz = Math.max(1, Math.round((z1 - z0) / piece));
  const w = (x1 - x0) / nx, d = (z1 - z0) / nz;
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++)
    props.place(name, new THREE.Vector3(x0 + (i + 0.5) * w, y, z0 + (k + 0.5) * d), { rotY: ((i * 7 + k * 3) % 4) * Math.PI / 2, fit: { w: w + overlap, d: d + overlap, ...(thick ? { h: thick } : {}) }, castShadow: false, fallback });
}

// world-space tips of a candle-holder model: the top of each upright stick, clustered in xz (for flames)
export function candleTips(model, maxTips = 5) {
  const pts = [];
  model.updateMatrixWorld(true);
  model.traverse(o => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 3) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); pts.push(v.clone()); }
  });
  if (!pts.length) return [];
  const box = new THREE.Box3().setFromPoints(pts), H = box.max.y - box.min.y;
  const top = pts.filter(p => p.y > box.max.y - H * 0.22).sort((a, b) => b.y - a.y);
  const tips = [];
  for (const p of top) {
    if (tips.some(t => Math.hypot(t.x - p.x, t.z - p.z) < H * 0.06)) continue;
    tips.push(p.clone());
    if (tips.length >= maxTips) break;
  }
  return tips;
}
