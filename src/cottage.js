// "Years later": a sunlit cottage and its garden, an original design. A whitewashed room with timber beams, plank floor,
// a stone hearth, a kitchen table set for two, a bookshelf, plants, and two wands on the south windowsill. Morning sun
// (the shadow-casting light) pours through the south windows. The east door opens onto a walled garden: grass, a stone
// path, an apple tree, a bench, and six flower beds to water. No magic here: an ordinary, real morning.
// Same interface as library.js: colliders (XZ AABBs with a top height), bounds, spawns, update(t, dt), setMood().
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createProps, tileWall, tileFloor } from './props.js';
import { createSky } from './sky.js';
import { buildCountryside, addMist } from './landscape.js';
import { buildTown } from './town.js';
import { createGrass } from './grass.js';

const IN = { x0: -5, x1: 5, z0: -4, z1: 4, h: 3.2 };
const GARDEN = { x0: -6.5, x1: 18, z0: -6.5, z1: 6.5 };
const GATE = { x: 8.6, hw: 0.62 };      // the garden gate in the north wall (centre x, half the opening) onto the lane
const LANE_Z = -11.6;                    // the village lane (town.js) runs past here

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function canvasTex(w, h, draw, { repeat = [1, 1], srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
let _glow;
function glow() {
  if (_glow) return _glow;
  _glow = canvasTex(128, 128, (g, w, h) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  return _glow;
}

export function buildCottage(scene) {
  const g = new THREE.Group(); scene.add(g);
  const r = rng(9);
  const props = createProps(g, { envIntensity: 0.7 });
  const colliders = [];
  const box = (w, h, d, mat, x, y, z, { cast = true, collide = false } = {}) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; g.add(m);
    if (collide) colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y1: y + h / 2 });
    return m;
  };

  // a Tripo model (art/props/<name>.glb) fitted to a size: w/h/d along its own x/y/z (missing ones follow the mean),
  // centred on x/z with its base at y = 0. Used for the pieces that move (the door and the gate swing on pivots).
  const modelFit = (name, { w, h, d }) => new GLTFLoader().loadAsync(`art/props/${name}.glb`).then(gl => {
    const m = gl.scene; const bb = new THREE.Box3().setFromObject(m), sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
    const k = { x: w ? w / sz.x : null, y: h ? h / sz.y : null, z: d ? d / sz.z : null }, given = Object.values(k).filter(v => v), mean = given.reduce((a, b) => a + b, 0) / given.length;
    m.scale.set(k.x ?? mean, k.y ?? mean, k.z ?? mean);
    m.position.set(-c.x * m.scale.x, -bb.min.y * m.scale.y, -c.z * m.scale.z);
    m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.material.envMapIntensity = 0.7; } });
    const wrap = new THREE.Group(); wrap.add(m); return wrap;
  }).catch(() => null);

  // ---------------- materials
  const plaster = new THREE.MeshStandardMaterial({ color: 0xd9ccb4, roughness: 0.95, map: canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); for (let i = 0; i < 500; i++) { c.fillStyle = `rgba(150,130,100,${r() * 0.025})`; c.beginPath(); c.arc(r() * w, r() * h, 4 + r() * 14, 0, 7); c.fill(); }
  }, { repeat: [3, 1] }) });
  const planks = new THREE.MeshStandardMaterial({ roughness: 0.7, map: canvasTex(512, 512, (c, w, h) => {
    for (let i = 0; i < 8; i++) { const v = 110 + r() * 40; c.fillStyle = `rgb(${v + 40},${v + 8},${v - 30})`; c.fillRect(0, i * h / 8, w, h / 8); c.fillStyle = 'rgba(40,20,8,0.6)'; c.fillRect(0, i * h / 8, w, 3);
      for (let k = 0; k < 40; k++) { c.strokeStyle = `rgba(60,30,10,${r() * 0.15})`; c.beginPath(); const y = i * h / 8 + r() * h / 8; c.moveTo(0, y); c.lineTo(w, y + (r() - 0.5) * 6); c.stroke(); }
      c.fillStyle = 'rgba(40,20,8,0.5)'; c.fillRect(r() * w, i * h / 8, 3, h / 8); }
  }, { repeat: [2.5, 2] }) });
  const oak = new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.6 });
  const darkOak = new THREE.MeshStandardMaterial({ color: 0x4a2f1c, roughness: 0.7 });
  const stone = new THREE.MeshStandardMaterial({ color: 0x9a9184, roughness: 0.9, map: canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#b8ae9e'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < 6; y++) for (let x = 0; x < 5; x++) { const v = 140 + r() * 50; c.fillStyle = `rgb(${v},${v - 6},${v - 16})`; c.beginPath(); c.ellipse(x * w / 5 + (y % 2) * 25 + 25, y * h / 6 + 21, 22 + r() * 6, 17 + r() * 4, r(), 0, 7); c.fill(); }
  }, { repeat: [2, 1] }) });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 0.9, map: canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#7a5238'; c.fillRect(0, 0, w, h); for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) { const v = 90 + r() * 40; c.fillStyle = `rgb(${v + 20},${v - 10},${v - 30})`; c.fillRect(x * 32 + (y % 2) * 16, y * 16, 30, 14); }
  }, { repeat: [4, 4] }) });
  const grassTex = canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = '#5f8a3a'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { const v = r(); c.fillStyle = `rgba(${60 + v * 70},${110 + v * 70},${30 + v * 30},0.5)`; c.fillRect(r() * w, r() * h, 1.5, 3 + r() * 5); }
  }, { repeat: [12, 12] });
  const grass = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.95 });

  // ---------------- ground, floor, walls (door gap east, window gaps south)
  const ground = new THREE.Mesh(new THREE.CircleGeometry(15.5, 64), grass); ground.rotation.x = -Math.PI / 2;   // the countryside (landscape.js) continues beyond
  ground.position.set(6, -0.01, 0); ground.receiveShadow = true; g.add(ground);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(IN.x1 - IN.x0, IN.z1 - IN.z0), planks); floor.rotation.x = -Math.PI / 2; floor.position.y = 0.005; floor.receiveShadow = true; g.add(floor);
  const t = 0.3, H = IN.h;
  box(IN.x1 - IN.x0 + 2 * t, H, t, plaster, 0, H / 2, IN.z0 - t / 2, { collide: true });          // north (hearth)
  box(t, H, IN.z1 - IN.z0, plaster, IN.x0 - t / 2, H / 2, 0, { collide: true });                    // west
  // east wall with a door gap z -0.7..0.7, h 2.25
  box(t, H, 3.3, plaster, IN.x1 + t / 2, H / 2, -2.35, { collide: true }); box(t, H, 3.3, plaster, IN.x1 + t / 2, H / 2, 2.35, { collide: true });
  box(t, H - 2.25, 1.4, plaster, IN.x1 + t / 2, (H + 2.25) / 2, 0);
  // the doorway: oak jambs and a lintel beam lining the opening right through the wall and its thick timbered panels
  // (their faces stand ~0.5 m off the wall: inside at x ~4.52, outside ~5.78), architraves over the joints on both
  // faces, and a stone threshold. Clear opening 1.2 x 2.15 m.
  const grain = (base, seed, rep) => { const rr = rng(seed); return canvasTex(256, 512, (c, w, h) => {
    c.fillStyle = `rgb(${base})`; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) { const x = rr() * w, a = 0.05 + rr() * 0.14; c.strokeStyle = rr() < 0.65 ? `rgba(30,16,6,${a})` : `rgba(190,140,90,${a * 0.6})`; c.lineWidth = 1 + rr() * 2.5;
      c.beginPath(); c.moveTo(x, 0); for (let y = 0; y <= h; y += 24) c.lineTo(x + Math.sin(y * 0.013 + i) * 4 + (rr() - 0.5) * 2, y); c.stroke(); }
    for (let k = 0; k < 3; k++) { const x = rr() * w, y = rr() * h; c.fillStyle = 'rgba(40,20,8,0.35)'; c.beginPath(); c.ellipse(x, y, 4 + rr() * 4, 9 + rr() * 8, 0, 0, 7); c.fill(); }   // knots
  }, { repeat: rep }); };
  const doorFrame = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, map: grain([104, 70, 42], 31, [1, 1]) });
  const DW = 0.6, DH = 2.15, XI = IN.x1 - 0.5, XO = IN.x1 + t + 0.5;   // half the clear width, clear height, inner/outer faces
  for (const s of [-1, 1]) {
    box(XO - XI + 0.04, 2.25, 0.1, doorFrame, (XI + XO) / 2, 1.125, s * (DW + 0.05));                    // jamb
    for (const fx of [XI - 0.03, XO + 0.03]) box(0.05, 2.45, 0.16, doorFrame, fx, 1.225, s * (DW + 0.13));   // architraves
    colliders.push({ x0: XI - 0.05, x1: XO + 0.05, z0: s > 0 ? DW : -0.78, z1: s > 0 ? 0.78 : -DW, y1: 2.3 });
  }
  box(XO - XI + 0.04, 0.3, 2 * DW + 0.2, doorFrame, (XI + XO) / 2, DH + 0.15, 0);                         // lintel beam
  for (const fx of [XI - 0.03, XO + 0.03]) box(0.05, 0.16, 2 * DW + 0.42, doorFrame, fx, DH + 0.08, 0);
  box(XO - XI + 0.1, 0.04, 2 * DW + 0.1, stone, (XI + XO) / 2 + 0.03, 0.02, 0, { cast: false });         // threshold
  // the plank door hangs on the north jamb at the inner face and stands open into the room (~110 deg), clear of the way
  const hinge = new THREE.Vector3(XI + 0.06, 0, -DW + 0.02), swing = -1.92;   // swing: angle the free edge turns from +Z
  const ddir = new THREE.Vector3(Math.sin(swing), 0, Math.cos(swing)), dc = hinge.clone().addScaledVector(ddir, DW);
  // a ledged-and-braced plank door built to fit the opening: five tongue-and-groove boards on three ledges with a Z
  // brace (room side), long black strap hinges, a ring pull and a thumb latch (garden side). It swings open as
  // Harry or Draco comes near it from either side, and shuts again behind them.
  const doorPivot = new THREE.Group(); doorPivot.position.copy(hinge); g.add(doorPivot);
  const leafW = 2 * DW - 0.04, leafT = 0.055;
  const boardMat = [[112, 76, 44], [100, 66, 38], [118, 80, 48], [95, 63, 36], [108, 72, 42]].map((c, i) => new THREE.MeshStandardMaterial({ roughness: 0.66, map: grain(c, 40 + i, [1, 1]) }));
  const iron = new THREE.MeshStandardMaterial({ color: 0x1c1a18, roughness: 0.45, metalness: 0.7 });
  const leafBox = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; doorPivot.add(m); return m; };
  // (pivot local: z along the leaf from the hinge, x through it: +x is the garden side when shut)
  for (let i = 0; i < 5; i++) leafBox(leafT, DH - 0.03, leafW / 5 - 0.006, boardMat[i], 0, DH / 2, 0.02 + (i + 0.5) * leafW / 5);
  for (const y of [0.3, DH / 2, DH - 0.3]) leafBox(0.04, 0.16, leafW - 0.1, darkOak, -leafT / 2 - 0.02, y, 0.02 + leafW / 2);   // ledges (room side)
  for (const [y0, y1] of [[0.3, DH / 2], [DH / 2, DH - 0.3]]) {   // Z brace
    const L = Math.hypot(y1 - y0, leafW - 0.3), br = leafBox(0.035, 0.13, L, darkOak, -leafT / 2 - 0.02, (y0 + y1) / 2, 0.02 + leafW / 2);
    br.rotation.x = Math.atan2(y1 - y0, leafW - 0.3);
  }
  for (const y of [0.3, DH - 0.3]) {   // strap hinges with a round end, both faces
    for (const sx of [1, -1]) { leafBox(0.012, 0.05, 0.72, iron, sx * (leafT / 2 + 0.006 + (sx < 0 ? 0.04 : 0)), y, 0.38);
      const e = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.012, 16), iron); e.rotation.z = Math.PI / 2; e.position.set(sx * (leafT / 2 + 0.006 + (sx < 0 ? 0.04 : 0)), y, 0.74); doorPivot.add(e); }
    const k = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 10), iron); k.position.set(0, y, 0.0); doorPivot.add(k);   // knuckle
  }
  { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.009, 8, 24), iron); ring.position.set(leafT / 2 + 0.03, 1.0, leafW - 0.14); ring.rotation.y = Math.PI / 2; doorPivot.add(ring);
    leafBox(0.02, 0.1, 0.1, iron, leafT / 2 + 0.01, 1.0, leafW - 0.14);   // ring boss
    leafBox(0.02, 0.18, 0.04, iron, leafT / 2 + 0.012, 1.12, leafW - 0.28);   // latch handle
    leafBox(0.02, 0.025, 0.2, iron, -leafT / 2 - 0.012, 1.1, leafW - 0.12); }   // latch bar (room side)
  // the Tripo plank door (art/props/cottage_door_plank.glb) replaces the stand-in above once it loads: mirrored and
  // turned so its strap-hinge edge sits on the hinge and its face (hinges, ring, latch) looks out to the garden
  { const built = [...doorPivot.children];
    modelFit('cottage_door_plank', { w: leafW, h: DH - 0.02, d: 0.075 }).then(wrap => {
      if (!wrap) return;
      wrap.scale.x = -1; wrap.rotation.y = Math.PI / 2; wrap.position.z = 0.02 + leafW / 2;
      for (const b of built) b.visible = false;
      doorPivot.add(wrap);
    }); }
  const DOOR_OPEN = swing;
  let doorAng = DOOR_OPEN, doorWant = DOOR_OPEN;
  doorPivot.rotation.y = doorAng;
  const doorMid = new THREE.Vector3((XI + XO) / 2, 0, 0);
  // the garden side of the doorway: a slate hood on two oak brackets, a lantern, a doormat
  { const hx0 = XO + 0.04, dep = 0.85, hy = DH + 0.62, wid = 2 * DW + 0.9, pitch = 0.42;
    const slate = new THREE.MeshStandardMaterial({ color: 0x4d4f55, roughness: 0.8, map: canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#6a6c72'; c.fillRect(0, 0, w, h);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) { const v = 80 + r() * 40; c.fillStyle = `rgb(${v},${v + 2},${v + 8})`; c.fillRect(x * 32 + (y % 2) * 16 + 1, y * 16 + 1, 30, 14); } }, { repeat: [2, 1] }) });
    for (const sz of [-1, 1]) {   // two roof planes falling to the sides, ridge running out from the wall
      const pl = new THREE.Mesh(new THREE.BoxGeometry(dep, 0.05, wid / 2 / Math.cos(pitch) + 0.04), slate);
      pl.position.set(hx0 + dep / 2, hy - Math.tan(pitch) * wid / 4, sz * wid / 4); pl.rotation.x = sz * pitch; pl.castShadow = pl.receiveShadow = true; g.add(pl);
    }
    box(dep + 0.02, 0.06, 0.08, darkOak, hx0 + dep / 2, hy + 0.02, 0);   // ridge
    for (const sz of [-1, 1]) {   // curved bracket: a post on the wall and a strut
      box(0.08, 0.7, 0.09, doorFrame, hx0 + 0.04, hy - Math.tan(pitch) * wid / 2 + 0.05 - 0.35, sz * (wid / 2 - 0.12));
      const st = box(0.07, 0.07, 0.75, doorFrame, hx0 + 0.32, hy - Math.tan(pitch) * wid / 2 - 0.12, sz * (wid / 2 - 0.12)); st.rotation.set(0, Math.PI / 2, 0.75);
      box(dep, 0.08, 0.09, doorFrame, hx0 + dep / 2, hy - Math.tan(pitch) * wid / 2 + 0.06, sz * (wid / 2 - 0.12));
    }
    // lantern by the door (north side)
    const lz = -(DW + 0.55), ly = 1.85;
    box(0.2, 0.03, 0.03, iron, XO + 0.12, ly + 0.28, lz);
    const cage = new THREE.Group(); cage.position.set(XO + 0.22, ly, lz); g.add(cage);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.22, 0.15), new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffb050, emissiveIntensity: 0.9, transparent: true, opacity: 0.75, roughness: 0.2 })); cage.add(glass);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.24, 0.016), iron); b.position.set(x * 0.078, 0, z * 0.078); cage.add(b); }
    const capL = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.1, 4), iron); capL.position.y = 0.16; capL.rotation.y = Math.PI / 4; cage.add(capL);
    const lamp = new THREE.PointLight(0xffb468, 0.6, 3.5, 2); lamp.position.set(XO + 0.3, ly, lz); g.add(lamp);
    // coir doormat
    const mat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.02, 0.95), new THREE.MeshStandardMaterial({ color: 0x8a6a3e, roughness: 1, map: canvasTex(64, 64, (c, w, h) => { c.fillStyle = '#b08850'; c.fillRect(0, 0, w, h); for (let i = 0; i < 600; i++) { c.fillStyle = `rgba(60,40,20,${r() * 0.3})`; c.fillRect(r() * w, r() * h, 1, 2); } c.strokeStyle = '#4a3218'; c.lineWidth = 4; c.strokeRect(3, 3, w - 6, h - 6); }) }));
    mat.position.set(XO + 0.4, 0.012, 0); mat.receiveShadow = true; g.add(mat);
  }
  const de = hinge.clone().addScaledVector(ddir, 2 * DW);
  colliders.push({ x0: Math.min(hinge.x, de.x) - 0.05, x1: Math.max(hinge.x, de.x) + 0.05, z0: Math.min(hinge.z, de.z) - 0.05, z1: -DW - 0.02, y1: DH });
  // south wall with two big windows (x -2.8..-1.0 and 1.0..2.8), sill 0.9, top 2.4
  const zS = IN.z1 + t / 2, sill = 0.9, top = 2.4, wins = [[-2.8, -1.0], [1.0, 2.8]];
  box(IN.x1 - IN.x0 + 2 * t, sill, t, plaster, 0, sill / 2, zS, { collide: true });
  box(IN.x1 - IN.x0 + 2 * t, H - top, t, plaster, 0, (H + top) / 2, zS);
  const edges = [IN.x0 - t, ...wins.flat(), IN.x1 + t];
  for (let i = 0; i < edges.length; i += 2) box(edges[i + 1] - edges[i], top - sill, t, plaster, (edges[i] + edges[i + 1]) / 2, (sill + top) / 2, zS);
  colliders.push({ x0: IN.x0, x1: IN.x1, z0: IN.z1 - 0.05, z1: IN.z1 + 0.4, y1: H });
  // 3D-generated oak boards and plaster-and-timber walls over the room's inner faces (boxes stay as backing/colliders)
  tileFloor(props, 'surf_cottage_floor', { x0: IN.x0, x1: IN.x1, z0: IN.z0, z1: IN.z1, y: 0.02, thick: 0.03, overlap: 0.32 });   // the plank plane stays as backing
  const cw = (x0, z0, x1, z1, inward, opts = {}) => tileWall(props, 'surf_cottage_wall', { x0, z0, x1, z1, inward, h: H, rows: 1, ...opts });
  cw(IN.x0, IN.z0, IN.x1, IN.z0, { x: 0, z: 1 });                                 // north (the hearth stands in front)
  cw(IN.x0, IN.z1, IN.x0, IN.z0, { x: 1, z: 0 });                                 // west
  cw(IN.x1, IN.z0, IN.x1, -0.74, { x: -1, z: 0 }); cw(IN.x1, 0.74, IN.x1, IN.z1, { x: -1, z: 0 });   // east, around the door
  cw(IN.x1 - 0.32, -0.74, IN.x1 - 0.32, 0.74, { x: -1, z: 0 }, { h: H - 2.45, y0: 2.45, piece: 1.48 });   // over the door, inside (flush)
  for (const [a, b] of [[IN.x0, wins[0][0]], [wins[0][1], wins[1][0]], [wins[1][1], IN.x1]]) cw(b, IN.z1, a, IN.z1, { x: 0, z: -1 }, { piece: b - a });   // south piers
  for (const [a, b] of wins) { cw(b, IN.z1, a, IN.z1, { x: 0, z: -1 }, { h: sill, piece: b - a }); cw(b, IN.z1, a, IN.z1, { x: 0, z: -1 }, { h: H - top, y0: top, piece: b - a }); }
  // the same timbered plaster on the outside faces (the house is seen from the whole garden)
  { const X0 = IN.x0 - t, X1 = IN.x1 + t, Z0 = IN.z0 - t, Z1 = IN.z1 + t;
    cw(X1, Z0, X0, Z0, { x: 0, z: -1 });                                                  // north
    cw(X0, Z0, X0, Z1, { x: -1, z: 0 });                                                  // west
    cw(X1, Z0, X1, -0.74, { x: 1, z: 0 }); cw(X1, 0.74, X1, Z1, { x: 1, z: 0 });          // east, around the door
    cw(X1 + 0.32, 0.74, X1 + 0.32, -0.74, { x: 1, z: 0 }, { h: H - 2.45, y0: 2.45, piece: 1.48 });   // over the door (a thinner piece: brought out flush)
    for (const [a, b] of [[X0, wins[0][0]], [wins[0][1], wins[1][0]], [wins[1][1], X1]]) cw(a, Z1, b, Z1, { x: 0, z: 1 }, { piece: b - a });   // south piers
    for (const [a, b] of wins) { cw(a, Z1, b, Z1, { x: 0, z: 1 }, { h: sill, piece: b - a }); cw(a, Z1, b, Z1, { x: 0, z: 1 }, { h: H - top, y0: top, piece: b - a }); } }
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: 0.6 });
  for (const [a, b] of wins) {
    const cx = (a + b) / 2, w = b - a;
    const wparts = [box(w + 0.2, 0.06, 0.42, oak, cx, sill + 0.03, IN.z1 - 0.06)];                  // wooden sill
    for (const dx of [-w / 2, 0, w / 2]) wparts.push(box(0.05, top - sill, 0.06, frameMat, cx + dx, (sill + top) / 2, IN.z1 + 0.02, { cast: false }));
    wparts.push(box(w, 0.05, 0.06, frameMat, cx, (sill + top) / 2 + 0.2, IN.z1 + 0.02, { cast: false }));
    // casement window model (oak frame, sill, small panes) in the opening, facing the room
    props.place('cottage_window', new THREE.Vector3(cx, sill - 0.04, IN.z1 + 0.04), { rotY: Math.PI, fit: { w: w + 0.12, h: top - sill + 0.08, d: 0.24 }, castShadow: false, fallback: wparts });
  }
  // roof: a pitched slate roof over the room, gable ends
  const roofW = IN.x1 - IN.x0 + 1.2, roofD = (IN.z1 - IN.z0) / 2 + 0.7, pitch = 0.62;
  const roofParts = [];
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(roofW, 0.12, roofD / Math.cos(pitch)), roofMat);
    p.position.set(0, H + Math.tan(pitch) * roofD / 2, s * roofD / 2); p.rotation.x = s * pitch; p.castShadow = true; p.receiveShadow = true; g.add(p); roofParts.push(p);
  }
  for (const x of [IN.x0 - t / 2, IN.x1 + t / 2]) {
    const sh = new THREE.Shape(); sh.moveTo(-roofD + 0.7, 0); sh.lineTo(roofD - 0.7, 0); sh.lineTo(0, Math.tan(pitch) * (roofD - 0.7)); sh.closePath();
    const gable = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }), plaster); gable.rotation.y = Math.PI / 2; gable.position.set(x - t / 2, H, 0); gable.castShadow = true; g.add(gable); roofParts.push(gable);
  }
  // the clay-tile roof model (ridge along X, plaster gable ends) over the whole house
  props.place('cottage_roof', new THREE.Vector3(0, H - 0.12, 0), { fit: { w: roofW + 0.5, d: 2 * roofD + 0.3, h: Math.tan(pitch) * roofD + 0.35 }, fallback: roofParts });
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(IN.x1 - IN.x0, IN.z1 - IN.z0), plaster); ceil.rotation.x = Math.PI / 2; ceil.position.y = H - 0.01; g.add(ceil);
  for (let x = -4; x <= 4; x += 2) {
    const b = box(0.18, 0.22, IN.z1 - IN.z0, darkOak, x, H - 0.11, 0, { cast: false });
    const len = IN.z1 - IN.z0, n = Math.max(1, Math.round(len / 3));   // hewn oak beam model in ~3 m lengths (its long axis is Z)
    for (let i = 0; i < n; i++) props.place('cottage_beam', new THREE.Vector3(x, H - 0.22, IN.z0 + (i + 0.5) * len / n), { rotY: i % 2 ? Math.PI : 0, fit: { w: 0.18, h: 0.22, d: len / n + 0.02 }, castShadow: false, fallback: b });
  }
  const chimney = box(1.2, 2.2, 0.9, stone, 0, H + 1.6, IN.z0 - 0.15);
  props.place('cottage_chimney', new THREE.Vector3(0, H + 0.5, IN.z0 - 0.15), { fit: { w: 1.2, h: 2.4, d: 0.9 }, fallback: chimney });

  // ---------------- hearth with a low fire
  const hearth = [box(2.2, 1.5, 0.9, stone, 0, 0.75, IN.z0 + 0.45, { collide: true }), box(2.5, 0.12, 0.75, oak, 0, 1.56, IN.z0 + 0.32)];
  const fireHole = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.75, 0.1), new THREE.MeshBasicMaterial({ color: 0x120804 })); fireHole.position.set(0, 0.45, IN.z0 + 0.61); g.add(fireHole); hearth.push(fireHole);
  const flames = [];
  for (let i = 0; i < 5; i++) { const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: i % 2 ? 0xffa040 : 0xffd080, blending: THREE.AdditiveBlending, depthWrite: false })); f.position.set(-0.3 + i * 0.15, 0.25, IN.z0 + 0.68); f.scale.set(0.22, 0.4, 1); g.add(f); flames.push(f); }
  // fieldstone fireplace model (firebox, oak mantel, hearth slab): back against the north wall; the fire sits inside its firebox
  props.place('cottage_fireplace', new THREE.Vector3(0, 0, IN.z0 + 0.62), { fit: { w: 2.4, h: 1.62, d: 0.75 }, fallback: hearth, onLoad: () => { for (const f of flames) f.position.z = IN.z0 + 0.62; fire.position.z = IN.z0 + 1.1; } });
  const fire = new THREE.PointLight(0xff9a40, 2.5, 6, 2); fire.position.set(0, 0.6, IN.z0 + 1.0); g.add(fire);

  // ---------------- kitchen table set for two, chairs, bookshelf, rug, plants
  const tx = -0.6, tz = -0.6;
  const tparts = [box(1.9, 0.06, 1.0, oak, tx, 0.76, tz, { collide: true })];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) tparts.push(box(0.08, 0.76, 0.08, darkOak, tx + sx * 0.85, 0.38, tz + sz * 0.42));
  // the round pine table model (a round top reads as homelier than the long stand-in)
  props.place('cottage_table', new THREE.Vector3(tx, 0, tz), { fit: { h: 0.79 }, fallback: tparts });
  for (const sx of [-1, 1]) {
    const cparts = [box(0.45, 0.05, 0.45, oak, tx + sx * 1.25, 0.46, tz, { collide: true })];
    cparts.push(box(0.05, 0.55, 0.45, oak, tx + sx * 1.45, 0.75, tz));
    for (const a of [-0.18, 0.18]) for (const b of [-0.18, 0.18]) cparts.push(box(0.04, 0.46, 0.04, darkOak, tx + sx * 1.25 + a, 0.23, tz + b));
    props.place('library_chair', new THREE.Vector3(tx + sx * 1.05, 0, tz), { rotY: -sx * Math.PI / 2, fit: { h: 1.05 }, fallback: cparts });
  }
  // an armchair by the hearth, on the rug side
  props.place('cottage_armchair', new THREE.Vector3(2.4, 0, -2.2), { rotY: -2.4 + Math.PI, fit: { h: 0.95 } });   // (this model's front is -Z)
  colliders.push({ x0: 1.9, x1: 2.9, z0: -2.7, z1: -1.7, y1: 0.5 });
  const mugMat = [new THREE.MeshStandardMaterial({ color: 0xa83a2e, roughness: 0.4 }), new THREE.MeshStandardMaterial({ color: 0x2e6b4a, roughness: 0.4 })];
  const TOP = 0.79;   // table-top height
  const mugs = [];   // the two mugs of tea on the table (groups, so the story can pick them up)
  for (const [i, dx] of [[0, -0.45], [1, 0.45]]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 16), mugMat[i]); m.position.set(tx + dx, 0.84, tz + 0.1); m.castShadow = true; g.add(m);
    mugs.push(props.place('cottage_mug', new THREE.Vector3(tx + dx, TOP, tz + 0.1), { rotY: dx > 0 ? 2.6 : 0.5, fit: { h: 0.11 }, fallback: m, instanced: false }));
  }
  const bread = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 10), new THREE.MeshStandardMaterial({ color: 0xc88a45, roughness: 0.8 })); bread.scale.set(1.5, 0.7, 1); bread.position.set(tx, 0.83, tz - 0.15); bread.castShadow = true; g.add(bread);
  props.place('cottage_bread', new THREE.Vector3(tx, TOP, tz - 0.12), { rotY: 0.3, fit: { w: 0.36 }, fallback: bread });
  const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.2, 14), new THREE.MeshStandardMaterial({ color: 0x6b8fb8, roughness: 0.3 })); vase.position.set(tx + 0.1, 0.89, tz - 0.3); g.add(vase);
  const bouquet = [vase];
  for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshStandardMaterial({ color: [0xffd34d, 0xff8fb0, 0xffffff][i % 3] })); b.position.set(tx + 0.1 + (r() - 0.5) * 0.12, 1.04 + r() * 0.06, tz - 0.3 + (r() - 0.5) * 0.12); g.add(b); bouquet.push(b); }
  props.place('cottage_vase_flowers', new THREE.Vector3(tx + 0.25, TOP, tz - 0.32), { rotY: 0.8, fit: { h: 0.45 }, fallback: bouquet });
  // bookshelf on the west wall (the model faces +Z, so turned to face the room, +X)
  const shelf = [box(0.4, 2.0, 1.6, darkOak, IN.x0 + 0.73, 1.0, 1.6, { collide: true })];
  const bc = [0x7a2a22, 0x2a4a36, 0x2b3a5a, 0x8a6b3a, 0x5a2a44];
  for (let s = 0; s < 4; s++) { let pz = 0.9; while (pz < 2.25) { const bw = 0.04 + r() * 0.05, bh = 0.22 + r() * 0.12; const b = new THREE.Mesh(new THREE.BoxGeometry(0.22, bh, bw), new THREE.MeshStandardMaterial({ color: bc[Math.floor(r() * bc.length)], roughness: 0.7 })); b.position.set(IN.x0 + 0.78, 0.2 + s * 0.48 + bh / 2, pz + bw / 2); b.castShadow = true; g.add(b); shelf.push(b); pz += bw + 0.005; } }
  props.place('cottage_bookshelf', new THREE.Vector3(IN.x0 + 0.52 + 0.21, 0, 1.6),   // (in front of the ~0.5 m deep wall panels)
    { rotY: Math.PI / 2, fit: { w: 1.6, h: 2.0, d: 0.4 }, fallback: shelf });
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.4, 48), new THREE.MeshStandardMaterial({ roughness: 0.95, map: canvasTex(256, 256, (c, w, h) => {
    for (let i = 0; i < 8; i++) { c.fillStyle = ['#b8553a', '#e8c88a', '#5a7a4a', '#e8c88a'][i % 4]; c.beginPath(); c.arc(128, 128, 128 - i * 15, 0, 7); c.fill(); }
  }) }));
  rug.rotation.x = -Math.PI / 2; rug.position.set(1.8, 0.03, 1.2); rug.receiveShadow = true; g.add(rug);
  props.place('cottage_rug', new THREE.Vector3(1.8, 0.038, 1.2), { rotY: 0.4, fit: { w: 2.8, d: 2.8, h: 0.02 }, castShadow: false, fallback: rug });   // above the 3D floorboards (tops at 0.02)
  const potMat = new THREE.MeshStandardMaterial({ color: 0xb5643a, roughness: 0.8 }), leaf = new THREE.MeshStandardMaterial({ color: 0x4f8a3a, roughness: 0.8 });
  const plant = (x, y, z, s = 1) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.09 * s, 0.2 * s, 14), potMat); p.position.set(x, y + 0.1 * s, z); p.castShadow = true; g.add(p);
    const parts = [p];
    for (let i = 0; i < 7; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.09 * s, 10, 8), leaf); l.position.set(x + (r() - 0.5) * 0.2 * s, y + (0.25 + r() * 0.25) * s, z + (r() - 0.5) * 0.2 * s); l.scale.y = 1.4; l.castShadow = true; g.add(l); parts.push(l); }
    props.place('cottage_potted_plant', new THREE.Vector3(x, y, z), { rotY: r() * 6.28, fit: { h: 0.6 * s }, fallback: parts });
  };
  plant(-4.05, 0, -3.05, 2); plant(4.05, 0, 3.05, 1.8);   // clear of the wall panels plant(2.5, sill + 0.06, IN.z1 - 0.06, 0.9); plant(1.4, sill + 0.06, IN.z1 - 0.06, 0.7);

  // ---------------- the two wands on the west window's sill
  const wandProps = [];
  for (const [i, dx] of [[0, -0.08], [1, 0.08]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.009, 0.33, 10), new THREE.MeshStandardMaterial({ color: i ? 0x1c1410 : 0x3b2416, roughness: 0.45 }));
    w.rotation.z = Math.PI / 2; w.rotation.y = 0.15 * (i ? -1 : 1); w.position.set(-1.9 + dx, sill + 0.075, IN.z1 - 0.1 + dx * 0.5); w.castShadow = true; g.add(w); wandProps.push(w);
  }


  // ---------------- garden: low stone wall, path, apple tree, bench, flower beds
  const wallH = 0.7;
  const gw = (x0, z0, x1, z1) => {
    const w = Math.abs(x1 - x0) || 0.4, d = Math.abs(z1 - z0) || 0.4; box(w, wallH, d, stone, (x0 + x1) / 2, wallH / 2, (z0 + z1) / 2, { collide: true });
    // dry-stone wall pieces (art/props/surf_garden_wall.glb, ~3 m long, both faces stone) along the run
    const len = Math.max(w, d), n = Math.max(1, Math.round(len / 3)), along = w >= d;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, p = new THREE.Vector3(along ? x0 + (x1 - x0) * t : x0, 0, along ? z0 : z0 + (z1 - z0) * t);
      props.place('surf_garden_wall', p, { rotY: along ? 0 : Math.PI / 2, fit: { w: len / n + 0.05, h: wallH + 0.08, d: 0.5 } });
    }
  };
  gw(GARDEN.x0, GARDEN.z0, GATE.x - GATE.hw - 0.24, GARDEN.z0); gw(GATE.x + GATE.hw + 0.24, GARDEN.z0, GARDEN.x1, GARDEN.z0); gw(GARDEN.x0, GARDEN.z1, GARDEN.x1, GARDEN.z1); gw(GARDEN.x1, GARDEN.z0, GARDEN.x1, GARDEN.z1); gw(GARDEN.x0, GARDEN.z0, GARDEN.x0, GARDEN.z1);
  const pathMat = new THREE.MeshStandardMaterial({ color: 0xb9ae9a, roughness: 0.9 });
  for (let i = 0; i < 9; i++) {
    const rad = 0.32 + r() * 0.08, s = new THREE.Mesh(new THREE.CylinderGeometry(rad, 0.34, 0.05, 12), pathMat); s.position.set(5.6 + i * 0.75, 0.02, (r() - 0.5) * 0.3); s.receiveShadow = true; g.add(s);
    props.place('cottage_stepping_stone', s.position.clone().setY(0), { rotY: r() * 6.28, fit: { w: rad * 2.1, d: rad * 2.1, h: 0.06 }, castShadow: false, fallback: s });
  }
  // ---------------- the garden gate onto the lane: two stone piers with capstones and balls, an oak picket gate on
  // strap hinges that swings out toward the lane as someone comes up to it, and a gravel path from the garden path
  const gate = { ang: 0, want: 0 };
  { const pierH = 1.15, ps = 0.48, pier = stone.clone(); pier.color.set(0xd8cfbf);
    for (const sx of [-1, 1]) {
      const px = GATE.x + sx * (GATE.hw + 0.24);
      const pb = box(ps, pierH, ps, pier, px, pierH / 2, GARDEN.z0, { collide: true });
      const pc = box(ps + 0.1, 0.08, ps + 0.1, pier, px, pierH + 0.04, GARDEN.z0);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), pier); ball.position.set(px, pierH + 0.22, GARDEN.z0); ball.castShadow = true; g.add(ball);
      props.place('garden_gate_pier', new THREE.Vector3(px, 0, GARDEN.z0), { rotY: sx > 0 ? Math.PI / 2 : 0, fit: { w: ps + 0.06, d: ps + 0.06, h: pierH + 0.38 }, fallback: [pb, pc, ball] });
    }
    const gp = new THREE.Group(); gp.position.set(GATE.x - GATE.hw, 0, GARDEN.z0 - 0.05); g.add(gp); gate.pivot = gp;
    const W = 2 * GATE.hw - 0.04, gateOak = new THREE.MeshStandardMaterial({ roughness: 0.7, map: grain([150, 118, 80], 61, [1, 1]) });
    const gb = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; gp.add(m); return m; };
    gb(0.07, 1.0, 0.06, gateOak, 0.04, 0.55, 0); gb(0.07, 0.95, 0.06, gateOak, W - 0.04, 0.53, 0);   // stiles
    for (const y of [0.25, 0.85]) gb(W, 0.08, 0.045, gateOak, W / 2, y, -0.03);                        // rails
    { const L = Math.hypot(W - 0.12, 0.6), br = gb(L, 0.07, 0.04, gateOak, W / 2, 0.55, -0.03); br.rotation.z = Math.atan2(0.6, W - 0.12); }   // brace
    const n = 9;
    for (let i = 0; i < n; i++) {   // pickets with pointed tops
      const x = 0.1 + i * (W - 0.2) / (n - 1), h = 0.92 + 0.08 * Math.sin(Math.PI * i / (n - 1));
      gb(0.055, h - 0.1, 0.022, gateOak, x, 0.12 + (h - 0.1) / 2, 0.03);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.09, 4), gateOak); tip.position.set(x, 0.12 + h - 0.06, 0.03); tip.rotation.y = Math.PI / 4; tip.scale.z = 0.4; tip.castShadow = true; gp.add(tip);
    }
    for (const y of [0.25, 0.85]) gb(0.3, 0.035, 0.012, iron, 0.17, y, -0.06);   // strap hinges
    gb(0.1, 0.03, 0.02, iron, W - 0.06, 0.7, 0.05);   // latch
    { const built = [...gp.children];   // the Tripo gate leaf replaces the stand-in: hinge edge (its -x side) on the pivot
      modelFit('garden_gate_leaf', { w: W, h: 1.02, d: 0.09 }).then(wrap => { if (!wrap) return; wrap.position.x = W / 2; for (const b of built) b.visible = false; gp.add(wrap); }); }
    // gravel: from the stepping-stone path out through the gate to the lane
    const gravel = new THREE.MeshStandardMaterial({ color: 0xb3a68f, roughness: 1, map: canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#b6a98f'; c.fillRect(0, 0, w, h); for (let i = 0; i < 1400; i++) { const v = 120 + r() * 90; c.fillStyle = `rgb(${v},${v - 8},${v - 22})`; c.fillRect(r() * w, r() * h, 2, 2); } }, { repeat: [1, 4] }) });
    const strip = (x0, z0, x1, z1, wd) => { const L = Math.hypot(x1 - x0, z1 - z0), m = new THREE.Mesh(new THREE.PlaneGeometry(wd, L), gravel); m.rotation.set(-Math.PI / 2, 0, Math.atan2(x1 - x0, z1 - z0) + Math.PI); m.position.set((x0 + x1) / 2, 0.008, (z0 + z1) / 2); m.receiveShadow = true; g.add(m); };
    strip(GATE.x, -0.3, GATE.x, LANE_Z + 2.2, 1.0);
  }
  // apple tree
  const treeParts = [];
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 2.6, 12), new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.9 }));
  trunk.position.set(14, 1.3, -3.2); trunk.castShadow = true; g.add(trunk); treeParts.push(trunk); colliders.push({ x0: 13.7, x1: 14.3, z0: -3.5, z1: -2.9, y1: 2.6 });
  const canopy = new THREE.MeshStandardMaterial({ color: 0x4f8a3a, roughness: 0.85 });
  for (let i = 0; i < 9; i++) { const c = new THREE.Mesh(new THREE.SphereGeometry(0.8 + r() * 0.4, 16, 12), canopy); c.position.set(14 + (r() - 0.5) * 2, 3.0 + r() * 1.0, -3.2 + (r() - 0.5) * 2); c.castShadow = true; g.add(c); treeParts.push(c); }
  const apple = new THREE.MeshStandardMaterial({ color: 0xc0302a, roughness: 0.4 });
  for (let i = 0; i < 18; i++) { const a = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), apple); const ang = r() * 7, rr = 1.1 + r() * 0.4; a.position.set(14 + Math.cos(ang) * rr, 2.6 + r() * 1.2, -3.2 + Math.sin(ang) * rr); g.add(a); treeParts.push(a); }
  props.place('cottage_tree', new THREE.Vector3(14, 0, -3.2), { rotY: 0.6, fit: { h: 4.6 }, fallback: treeParts });
  // bench
  const benchParts = [box(1.6, 0.06, 0.45, oak, 11, 0.45, 4.6, { collide: true }), box(1.6, 0.4, 0.05, oak, 11, 0.7, 4.85)];
  for (const dx of [-0.7, 0.7]) benchParts.push(box(0.07, 0.45, 0.4, darkOak, 11 + dx, 0.22, 4.6));
  props.place('cottage_bench', new THREE.Vector3(11, 0, 4.65), { rotY: Math.PI, fit: { w: 1.38 }, fallback: benchParts });   // (1.38 m wide puts the seat at a usual 0.44 m, the height the sitting clips were made for)

  // flower beds: real cottage-garden flowers (art/props/garden_flowers.glb) in round beds. Watering one darkens the
  // soil (a wet patch fading in) and the flowers lift a little.
  const beds = [];
  const centre = new THREE.Vector3(11, 0, 0);
  const wetMat = () => new THREE.MeshStandardMaterial({ color: 0x1e140c, roughness: 0.35, transparent: true, opacity: 0, depthWrite: false });
  for (let i = 0; i < 6; i++) {
    const ang = -Math.PI * 0.8 + i * (Math.PI * 1.6 / 5), pos = centre.clone().add(new THREE.Vector3(Math.cos(ang) * 3.2, 0, Math.sin(ang) * 3.2));
    const f = new THREE.Group(); f.position.copy(pos); g.add(f);
    const bed = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.12, 20), new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 1 })); bed.position.y = 0.06; bed.receiveShadow = true; f.add(bed);
    props.place('cottage_flower_bed', pos.clone(), { rotY: r() * 6.28, fit: { w: 1.25, d: 1.25, h: 0.16 }, castShadow: false, fallback: bed });
    const wet = new THREE.Mesh(new THREE.CircleGeometry(0.56, 32), wetMat()); wet.rotation.x = -Math.PI / 2; wet.position.y = 0.165; f.add(wet);
    const plants = new THREE.Group(); f.add(plants);
    props.place('garden_flowers', new THREE.Vector3(0, 0.12, 0), { rotY: r() * 6.28, fit: { h: 0.75 + r() * 0.2 }, instanced: false, onLoad: (grp) => { plants.add(grp); } });
    beds.push({ g: f, pos, wet, plants, watered: 0, water: 0, by: null });
    colliders.push({ x0: pos.x - 0.5, x1: pos.x + 0.5, z0: pos.z - 0.5, z1: pos.z + 0.5, y1: 0.12 });
  }
  // a watering can by the door for Harry (Draco brings her own), a teapot on the table
  const canSpot = new THREE.Vector3(IN.x1 + 1.1, 0, -1.9);
  const canProp = props.place('watering_can', canSpot, { rotY: 2.2, fit: { h: 0.42 }, instanced: false });
  props.place('teapot', new THREE.Vector3(tx - 0.35, TOP, tz - 0.05), { rotY: 0.9, fit: { h: 0.18 } });
  // models loaded for the hands (cloned on demand): mugs, watering cans
  const handCache = {};
  const handProp = (name, h) => (handCache[name] ??= new GLTFLoader().loadAsync(`art/props/${name}.glb`).catch(() => null)).then(gl => {
    if (!gl) return null;
    const o = gl.scene.clone(true); const box = new THREE.Box3().setFromObject(o); const s = h / Math.max(1e-3, box.max.y - box.min.y);
    o.scale.setScalar(s); o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.material = m.material.clone(); m.material.envMapIntensity = 0.7; } });
    const w = new THREE.Group(); w.add(o); return w;
  });
  // ---------------- sky dome + dawn light
  // dawn: the sun just up (~7 deg) in the east-south-east, so it still pours in through the south windows. Warm
  // orange key light with long shadows, a cool blue-lilac sky away from it, a warm band along the horizon its side,
  // and mist lying in the valleys of the fields.
  const DAWN = new THREE.Vector3(0.8, 0.12, 0.55).normalize();
  g.add(createSky({ sunDir: DAWN, turbidity: 5, rayleigh: 2.2, mie: 0.0028, mieG: 0.94, exposure: 0.62, clouds: 0.46, cloudScale: 2.0,
    tint: 0xfff0f2, glow: 0xb85a38, haze: 0xc4b9c6, hazeAmount: 0.85, radius: 60 }));
  // rolling fields, hedgerows and copses out to the far plane (landscape.js), instead of dome hills on a flat plane
  // the village the cottage stands at the edge of (town.js): the lane past the garden's north wall, houses, a green and
  // a church. Nothing is built near the garden, nor east-south-east of it, where the low sun would be blocked.
  const town = buildTown(g, { keepClear: (x, z) => (x > GARDEN.x0 - 3 && x < GARDEN.x1 + 3 && z > GARDEN.z0 - 2.5 && z < GARDEN.z1 + 3) || (x > GARDEN.x1 - 2 && z > -14) || (z > GARDEN.z1 && x > -12) });
  // the village's front doors nearest the lane get a door that opens (an oak leaf over the model's own door, a dark
  // doorway behind it): residents come out of them, walk the lane, and go back in (crowd.js 'resident')
  const vDoors = town.doors.filter(d => Math.abs(d.pos.z - LANE_Z) < 14 && Math.hypot(d.pos.x - 6, d.pos.z - LANE_Z) < 34)
    .sort((a, b) => Math.hypot(a.pos.x - 6, a.pos.z - LANE_Z) - Math.hypot(b.pos.x - 6, b.pos.z - LANE_Z)).slice(0, 3);
  const doorAnims = vDoors.map(d => {
    const side = new THREE.Vector3(Math.cos(d.rot), 0, -Math.sin(d.rot));   // along the front, to the house's left
    const front = d.pos.clone().addScaledVector(d.out, 0.04);
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(d.w * 0.98, d.h * 0.98), new THREE.MeshBasicMaterial({ color: 0x0b0806 }));
    hole.position.copy(front).setY(d.h / 2); hole.rotation.y = d.rot; hole.visible = false; g.add(hole);
    const pivot = new THREE.Group(); pivot.position.copy(front).addScaledVector(side, d.w / 2).addScaledVector(d.out, 0.02); pivot.rotation.y = d.rot; g.add(pivot);
    modelFit('cottage_door_plank', { w: d.w, h: d.h, d: 0.06 }).then(wrap => { if (!wrap) return; wrap.position.x = -d.w / 2; pivot.add(wrap); });
    return { d, pivot, hole, ang: 0, openT: 0 };
  });
  const openVillageDoor = (i, secs = 3.2) => { const a = doorAnims[i]; if (a) a.openT = secs; };
  buildCountryside(g, { centre: new THREE.Vector3(6, 0, 0), inner: 15, near: 26, outer: 145, seed: 5, keepOut: town.mask, extraTrees: town.trees });
  addMist(g, { centre: new THREE.Vector3(6, 0, 0), inner: 34, outer: 150, color: 0xe8d4cc, sunDir: DAWN });
  const sun = new THREE.DirectionalLight(0xffa868, 3.8);
  sun.target.position.set(6, 0, 0); sun.position.copy(sun.target.position).addScaledVector(DAWN, 45); sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 12, bottom: -12, near: 5, far: 100 });
  g.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0x8ea2cc, 0x5a5044, 0.6); g.add(hemi);   // cool sky fill: shade reads blue at dawn
  const indoorFill = new THREE.PointLight(0xffd8b0, 0.8, 9, 2); indoorFill.position.set(0, 2.6, 0.5); g.add(indoorFill);
  // sun shafts through the two south windows
  const shaftMat = new THREE.MeshBasicMaterial({ color: 0xffb878, transparent: true, opacity: 0.15, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    map: canvasTex(64, 256, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); }, { srgb: false }) });
  for (const [a, b] of wins) { const s = new THREE.Mesh(new THREE.PlaneGeometry(b - a, 3.2), shaftMat); s.position.set((a + b) / 2 - 0.4, 1.2, IN.z1 - 1.0); s.rotation.set(0.95, -0.35, 0); g.add(s); }
  scene.fog = new THREE.Fog(0xc4b9c6, 20, 280);   // dawn air: distant land fades into a lilac-grey haze, as the sky's horizon
  scene.background = new THREE.Color(0xc4b9c6);

  // dust in the sunbeams + garden pollen
  const N = 900, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) { const inside = i < 400; pos[i * 3] = inside ? -4.5 + r() * 9 : 5 + r() * 13; pos[i * 3 + 1] = r() * 3; pos[i * 3 + 2] = inside ? -3.5 + r() * 7 : -6 + r() * 12; seed[i] = r(); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); dg.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const motes = new THREE.Points(dg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 } },
    vertexShader: `attribute float seed; uniform float uTime; varying float vA; void main(){ vec3 p = position; p.x += sin(uTime*0.2+seed*30.)*0.3; p.y += sin(uTime*0.15+seed*20.)*0.25; p.z += cos(uTime*0.17+seed*25.)*0.3;
      vA = 0.25 + 0.5*fract(seed*7.); vec4 mv = modelViewMatrix*vec4(p,1.); gl_PointSize = (1.5+2.*seed)*(300./-mv.z)*0.02; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor = vec4(1.0,0.93,0.75, vA*(1.0-d*2.0)); }' }));
  g.add(motes);

  // ---------------- grass: a mown lawn in the garden, longer meadow grass outside the wall out to the ground disc
  const lawnSpots = [];
  { const rr = rng(77), H0 = { x0: IN.x0 - 0.85, x1: IN.x1 + 0.85, z0: IN.z0 - 0.85, z1: IN.z1 + 0.85 };
    const clear = (x, z) => {
      if (x > H0.x0 && x < H0.x1 && z > H0.z0 && z < H0.z1) return false;                               // the cottage
      if (x > 5.2 && x < 12.2 && Math.abs(z) < 0.5) return false;                                       // stepping stones
      if (x < 6.85 && Math.abs(z) < 1.05) return false;                                                  // doormat and step
      if (Math.abs(x - GATE.x) < 0.62 && z < -0.2) return false;                                       // gravel path
      if (Math.abs(z - GARDEN.z0) < 0.32 || Math.abs(z - GARDEN.z1) < 0.32) { if (x > GARDEN.x0 - 0.3 && x < GARDEN.x1 + 0.3) return false; }   // walls
      if ((Math.abs(x - GARDEN.x0) < 0.32 || Math.abs(x - GARDEN.x1) < 0.32) && z > GARDEN.z0 - 0.3 && z < GARDEN.z1 + 0.3) return false;
      for (const b of beds) if (Math.hypot(x - b.pos.x, z - b.pos.z) < 0.68) return false;
      if (Math.hypot(x - 14, z + 3.2) < 0.35) return false;                                             // tree trunk
      if (Math.abs(x - 11) < 0.85 && Math.abs(z - 4.65) < 0.3) return false;                            // bench
      if (z < LANE_Z + 2.4) return false;                                                               // the lane and its verge edge
      return true;
    };
    const inGarden = (x, z) => x > GARDEN.x0 && x < GARDEN.x1 && z > GARDEN.z0 && z < GARDEN.z1;
    for (let i = 0; i < 26000 && lawnSpots.length < 15000; i++) {
      const a = rr() * Math.PI * 2, d = Math.sqrt(rr()) * 15.3, x = 6 + Math.cos(a) * d, z = Math.sin(a) * d;
      if (!clear(x, z)) continue;
      const garden = inGarden(x, z);
      if (!garden && rr() < 0.35) continue;   // thinner outside
      lawnSpots.push({ x, z, h: garden ? 0.13 + rr() * 0.09 : 0.18 + rr() * 0.2, s: garden ? 1.1 : 1.4 });
    }
  }
  const lawn = createGrass(g, lawnSpots, { wind: new THREE.Vector2(0.6, 0.35), strength: 1.2 });

  console.info(`[cottage] ${colliders.length} colliders, ${beds.length} flower beds, ${lawnSpots.length} grass tufts`);
  return {
    kind: 'cottage', colliders, beds,
    door: { mid: doorMid },
    openVillageDoor: (i, secs) => openVillageDoor(i, secs),   // (story.js: whoever walks up to it puts a hand out to push it)
    camBlockers: [{ x0: XI + 0.3, x1: XO - 0.3, z0: -0.8, z1: 0.8, y0: DH, y1: H + 2 }],   // the wall over the door
    wandProps, mugs, canSpot, canProp, handProp,
    bench: { pos: new THREE.Vector3(11, 0, 4.65), rotY: Math.PI },   // seat centre on the floor, facing -Z
    bounds: { x0: GARDEN.x0 + 0.4, x1: GARDEN.x1 - 0.4, z0: LANE_Z - 1.8, z1: GARDEN.z1 - 0.4 },   // through the gate as far as the lane
    // villagers on the lane (npc_villager_a..d: grey-bearded man in a flat cap, woman in a camel coat, younger man in a
    // gilet and wellies, elderly woman in a cardigan): one walking the lane, one coming down from the village, a neighbour by the gate, one on the far verge
    npc: {
      agents: [
        // by the garden: one walking the lane, a pair chatting over the gate, one on the far verge
        { kind: 'npc_villager_a', mode: 'wander', at: new THREE.Vector3(-4, 0, LANE_Z + 0.6), path: [new THREE.Vector3(17, 0, LANE_Z - 0.4), new THREE.Vector3(-6, 0, LANE_Z + 0.6), new THREE.Vector3(-12, 0, LANE_Z + 0.4), new THREE.Vector3(-6, 0, LANE_Z + 0.6)] },
        { kind: 'npc_villager_c', mode: 'chat', at: new THREE.Vector3(GATE.x + 1.25, 0, GARDEN.z0 - 1.2), partner: 2 },
        { kind: 'npc_villager_b', mode: 'chat', at: new THREE.Vector3(GATE.x + 2.0, 0, GARDEN.z0 - 2.1), partner: 1 },
        { kind: 'npc_villager_d', mode: 'chat', at: new THREE.Vector3(2.6, 0, LANE_Z - 2.3), face: Math.PI * 0.1 },
        // up in the village: two pairs on the green, someone heading down the street
        { kind: 'npc_villager_a', mode: 'chat', at: new THREE.Vector3(30.5, 0, -55.5), partner: 5 },
        { kind: 'npc_villager_d', mode: 'chat', at: new THREE.Vector3(31.3, 0, -56.3), partner: 4 },
        { kind: 'npc_villager_c', mode: 'chat', at: new THREE.Vector3(41.5, 0, -57.0), partner: 7 },
        { kind: 'npc_villager_b', mode: 'chat', at: new THREE.Vector3(42.4, 0, -56.3), partner: 6 },
        ...vDoors.map((d, i) => {
          const step = d.pos.clone().addScaledVector(d.out, 3.4), lane = new THREE.Vector3(step.x, 0, LANE_Z - 0.9);
          return { kind: ['npc_villager_b', 'npc_villager_a', 'npc_villager_d'][i % 3], mode: 'wander', at: d.pos.clone(),
            resident: { door: i, at: d.pos.clone().addScaledVector(d.out, -0.25), out: d.out.clone(), wait: 6 + i * 9,
              path: [d.pos.clone().addScaledVector(d.out, 1.2), step, lane, lane.clone().add(new THREE.Vector3(i % 2 ? -9 : 9, 0, 0)), lane.clone(), step, d.pos.clone().addScaledVector(d.out, 0.7)] } };
        }),
        { kind: 'npc_villager_b', mode: 'wander', at: new THREE.Vector3(12, 0, -30), path: [new THREE.Vector3(10.6, 0, -24), new THREE.Vector3(10.2, 0, LANE_Z - 0.6), new THREE.Vector3(-2, 0, LANE_Z - 0.9), new THREE.Vector3(10.2, 0, LANE_Z - 0.6), new THREE.Vector3(13, 0, -40), new THREE.Vector3(16, 0, -48)] },
      ],
      exits: [new THREE.Vector3(-20, 0, LANE_Z), new THREE.Vector3(24, 0, LANE_Z - 3)],
      // residents of the houses across the lane: out of the front door, along the lane and back home (crowd.js)
    },
    spawn: new THREE.Vector3(-0.6, 0, 1.6), dracoSpawn: new THREE.Vector3(10.2, 0, 0.6),
    sillPos: new THREE.Vector3(-1.9, 0, IN.z1 - 0.6), gardenCentre: centre,
    wispSpots: [], tables: [],
    setMood() {},
    // keep the orbit camera on the player's side of the cottage walls
    // The camera may be in the room, in the doorway, or outdoors (never inside a wall or the roof). Near the door it
    // may be in either, so walking through it the camera follows through the doorway instead of jumping the wall.
    clampCamera(cam, player) {
      const P = 0.7, F = { x0: IN.x0 - t - 0.75, x1: IN.x1 + t + 0.75, z0: IN.z0 - t - 0.75, z1: IN.z1 + t + 0.75 };   // (the wall panels are ~0.5 m thick)
      const room = { x0: IN.x0 + P, x1: IN.x1 - P, z0: IN.z0 + P, z1: IN.z1 - P, y1: IN.h - 0.3 };
      const doorway = { x0: room.x1 - 0.01, x1: F.x1, z0: -DW + 0.15, z1: DW - 0.15, y1: DH - 0.15 };
      const playerIn = player.x > IN.x0 && player.x < IN.x1 && player.z > IN.z0 && player.z < IN.z1;
      const nearDoor = player.x > IN.x1 - 1.5 && player.x < IN.x1 + t + 3.5 && Math.abs(player.z) < 1.5;
      const boxes = [doorway]; if (playerIn || nearDoor) boxes.push(room);
      const outdoors = !playerIn || nearDoor;
      const outsideF = cam.x <= F.x0 || cam.x >= F.x1 || cam.z <= F.z0 || cam.z >= F.z1 || cam.y > 7.5;
      if (outsideF && outdoors) return;
      for (const b of boxes) if (cam.x >= b.x0 && cam.x <= b.x1 && cam.z >= b.z0 && cam.z <= b.z1) { cam.y = Math.min(cam.y, b.y1); return; }
      // in a wall / the roof, or somewhere not allowed: the nearest open place
      let best = null, bd = Infinity;
      const C = THREE.MathUtils.clamp;
      for (const b of boxes) {
        const q = new THREE.Vector3(C(cam.x, b.x0, b.x1), Math.min(cam.y, b.y1), C(cam.z, b.z0, b.z1)), d = q.distanceToSquared(cam);
        if (d < bd) { bd = d; best = q; }
      }
      if (outdoors) for (const q of [new THREE.Vector3(F.x0, cam.y, cam.z), new THREE.Vector3(F.x1, cam.y, cam.z), new THREE.Vector3(cam.x, cam.y, F.z0), new THREE.Vector3(cam.x, cam.y, F.z1)]) {
        const d = q.distanceToSquared(cam); if (d < bd) { bd = d; best = q; }
      }
      if (best) cam.copy(best);
    },
    update(time, dt = 1 / 60, { heroes = [] } = {}) {
      // the door opens for anyone coming up to it, inside or out, and the gate for anyone at it
      const near = (p, r) => heroes.some(h => h && Math.hypot(h.x - p.x, h.z - p.z) < r);
      doorWant = near(doorMid, 2.3) ? DOOR_OPEN : 0;
      doorAng += (doorWant - doorAng) * (1 - Math.exp(-dt * (doorWant ? 4.5 : 2.2))); doorPivot.rotation.y = doorAng;
      gate.want = near(new THREE.Vector3(GATE.x, 0, GARDEN.z0), 2.4) ? 1.6 : 0;   // swings out toward the lane
      gate.ang += (gate.want - gate.ang) * (1 - Math.exp(-dt * (gate.want ? 4 : 2))); gate.pivot.rotation.y = gate.ang;
      lawn.update(time);
      for (const a of doorAnims) {   // the village doors: open while someone comes or goes, then swing shut
        a.openT -= dt; const want = a.openT > 0 ? -1.45 : 0;
        a.ang += (want - a.ang) * (1 - Math.exp(-dt * (want ? 3.5 : 2))); a.pivot.rotation.y = a.d.rot + a.ang; a.hole.visible = a.ang < -0.05;
      }
      for (let i = 0; i < flames.length; i++) { const k = 0.8 + 0.2 * Math.sin(time * 11 + i * 2) * Math.sin(time * 4.3 + i); flames[i].scale.set(0.22 * k, 0.4 * (0.85 + 0.3 * k), 1); }
      fire.intensity = 2.2 + 0.5 * Math.sin(time * 9) * Math.sin(time * 3.3);

      motes.material.uniforms.uTime.value = time;
      town.update(time);
      // watered beds: the wet patch fades in, the flowers straighten up a touch and sway in the breeze
      for (const b of beds) { b.water += ((b.watered ? 1 : 0) - b.water) * (1 - Math.exp(-dt * 0.8)); b.wet.material.opacity = 0.55 * b.water; b.plants.scale.y = 0.94 + 0.06 * b.water; b.plants.rotation.z = Math.sin(time * 1.3 + b.pos.z) * 0.025; }
    },
  };
}
