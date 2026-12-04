// A village around the cottage (an original design, scenery only: the player stays in the garden). Lanes with houses
// along both sides: whitewashed, timber-framed, stone and brick cottages of one and two storeys with tiled or slate
// roofs, chimneys, sash windows (a few still lit at dawn), coloured front doors, low front-garden walls, back-garden
// trees, and a church with a tower and spire on a green. Chimney smoke drifts in the morning air.
// Every building part is merged into one mesh per material, so the whole village is a dozen draw calls.
//   buildTown(group, { centre, keepClear: (x, z) => bool }) -> { mask(x, z) 0..1, trees: [{ x, z, kind, scale }], update(t) }
// mask() flattens the countryside (landscape.js) under the village and keeps its fields and copses out.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createProps } from './props.js';

// The houses and the church are Tripo models (art/props/village_*.glb), fitted to each plot's footprint. The box-built
// versions below stay as the code that lays the village out (plots, chimney smoke, walls, headstones), not as geometry.
// HOUSE: per model, its yaw (so its front faces local +Z) and its height and chimney tops as fractions of its width.
const HOUSE = {
  // door: [x across, z out to the front face, width, height] as fractions of the width (the front door, for the
  // village door scenes: a leaf that swings open over the model's own door)
  village_house_a: { yaw: 0, h: 1.10, chim: [[-0.42, 1.0], [0.42, 1.0]], door: [0, 0.345, 0.11, 0.24] },   // brick, two storeys
  village_house_b: { yaw: 0, h: 0.86, chim: [[-0.36, 1.0]], door: [0.03, 0.355, 0.1, 0.25] },             // stone cottage
  village_house_c: { yaw: 0, h: 1.27, chim: [[0.3, 1.0]], door: [0.08, 0.36, 0.1, 0.23] },                 // timber-framed
};
const CHURCH_MODEL = { yaw: Math.PI / 2, len: 30 };   // the model's long axis is its z
const LOD_CENTRE = { x: 6, z: 0 }, LOD_NEAR = 55;   // the level's centre (the cottage garden) and the detail radius

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function canvasTex(w, h, draw, { srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------- textures (one repeat = TEX metres)
const TEX = 2.5;
function textures(r) {
  const plaster = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 700; i++) { c.fillStyle = `rgba(120,105,85,${r() * 0.05})`; c.beginPath(); c.arc(r() * w, r() * h, 3 + r() * 16, 0, 7); c.fill(); }
    const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(70,60,40,0.06)'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
  });
  const stone = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#8a8070'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < 10; y++) { let x = -r() * 30; const rh = h / 10; while (x < w) { const sw = 22 + r() * 34, v = 170 + r() * 60;
      c.fillStyle = `rgb(${v},${v - 8},${v - 22})`; c.beginPath(); c.roundRect(x + 1.5, y * rh + 1.5, sw - 3, rh - 3, 5); c.fill(); x += sw; } }
  });
  const brick = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#cfc4b4'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < 32; y++) for (let x = -1; x < 9; x++) { const v = 0.8 + r() * 0.35;
      c.fillStyle = `rgb(${Math.round(176 * v)},${Math.round(96 * v)},${Math.round(70 * v)})`; c.fillRect(x * 32 + (y % 2) * 16 + 1, y * 8 + 1, 30, 6); }
  });
  const tiles = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#5a5048'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < 20; y++) for (let x = -1; x < 13; x++) { const v = 0.78 + r() * 0.3;
      c.fillStyle = `rgb(${Math.round(230 * v)},${Math.round(225 * v)},${Math.round(220 * v)})`; c.fillRect(x * 20 + (y % 2) * 10 + 1, y * 12.8 + 1, 18, 11);
      c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(x * 20 + (y % 2) * 10 + 1, y * 12.8 + 9, 18, 3); }
  });
  const gravel = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#a49886'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { const v = 110 + r() * 90; c.fillStyle = `rgba(${v},${v - 6},${v - 18},0.7)`; c.fillRect(r() * w, r() * h, 1 + r() * 2.5, 1 + r() * 2.5); }
  });
  return { plaster, stone, brick, tiles, gravel };
}

// box with UVs in metres (so a texture keeps its scale on any size of box)
function boxGeo(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * dims[f][0] / TEX, uv.getY(i) * dims[f][1] / TEX); }
  return g;
}
// gable triangle (base 2*hw on y = 0, apex at y = rise), facing +Z, UVs in metres
function gableGeo(hw, rise) {
  const s = new THREE.Shape(); s.moveTo(-hw, 0); s.lineTo(hw, 0); s.lineTo(0, rise); s.closePath();
  const g = new THREE.ShapeGeometry(s), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / TEX, uv.getY(i) / TEX);
  return g;
}

// 2D oriented-rectangle overlap (separating axes)
function obbOverlap(a, b) {
  const axes = [[Math.cos(a.rot), -Math.sin(a.rot)], [Math.sin(a.rot), Math.cos(a.rot)], [Math.cos(b.rot), -Math.sin(b.rot)], [Math.sin(b.rot), Math.cos(b.rot)]];
  const corners = o => { const ux = [Math.cos(o.rot), -Math.sin(o.rot)], uz = [Math.sin(o.rot), Math.cos(o.rot)], out = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push([o.x + ux[0] * sx * o.hw + uz[0] * sz * o.hd, o.z + ux[1] * sx * o.hw + uz[1] * sz * o.hd]); return out; };
  const ca = corners(a), cb = corners(b);
  for (const [ax, az] of axes) {
    const pa = ca.map(([x, z]) => x * ax + z * az), pb = cb.map(([x, z]) => x * ax + z * az);
    if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false;
  }
  return true;
}
function distToSeg(px, pz, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz;
  const t = L ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / L)) : 0;
  return Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t);
}

export function buildTown(group, { keepClear = () => false, seed = 21 } = {}) {
  const r = rng(seed), tx = textures(rng(seed + 1));
  const props = createProps(group, { envIntensity: 0.55 });
  const mats = {
    plaster: new THREE.MeshStandardMaterial({ map: tx.plaster, vertexColors: true, roughness: 0.95 }),
    stone: new THREE.MeshStandardMaterial({ map: tx.stone, vertexColors: true, roughness: 0.95 }),
    brick: new THREE.MeshStandardMaterial({ map: tx.brick, vertexColors: true, roughness: 0.9 }),
    roof: new THREE.MeshStandardMaterial({ map: tx.tiles, vertexColors: true, roughness: 0.85 }),
    wood: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }),
    frame: new THREE.MeshStandardMaterial({ color: 0xece6da, roughness: 0.6 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x1a222c, roughness: 0.08, metalness: 0.4, envMapIntensity: 1.2 }),
    lit: new THREE.MeshStandardMaterial({ color: 0x1a120c, emissive: 0xff8a3a, emissiveIntensity: 0.45, roughness: 0.15, metalness: 0.3 }),
    road: new THREE.MeshStandardMaterial({ map: tx.gravel, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
  const parts = Object.fromEntries(Object.keys(mats).map(k => [k, []]));
  const col = new THREE.Color();
  // add geometry g (local), placed by matrix M, tinted
  const add = (kind, g, M, tint = 0xffffff) => {
    g.applyMatrix4(M); if (g.index === null) g = g.toNonIndexed();
    col.set(tint); const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    parts[kind].push(g);
  };
  const T = (x, y, z, ry = 0) => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
  const at = (M, x, y, z, ry = 0) => M.clone().multiply(T(x, y, z, ry));

  const smokeSpots = [];
  const PLASTER = [0xf4efe4, 0xefe2c4, 0xf2ddd0, 0xe6e4dc, 0xeee0b8, 0xdcd6c8];
  const STONE = [0xe8dcc0, 0xd8d0c4, 0xc8bca8, 0xefe0b8];
  const ROOF = [0x9a4a32, 0xa85a3a, 0x8a3e2c, 0x5a5a62, 0x4e5058, 0x7a5a44];
  const DOOR = [0x2e4a3a, 0x24364e, 0x6a1e1e, 0x1c1c1c, 0x7a6a3a, 0x4a6a7a, 0xe8e0d0];

  // a sash window in the face whose outward normal is the frame Mf's +Z, at x along it, sill height y0, face at z
  function win(Mf, x, y0, z, wh, lights, ww = 0.9) {
    add('frame', boxGeo(ww + 0.16, wh + 0.16, 0.08), at(Mf, x, y0 + wh / 2, z));
    add(lights && r() < 0.16 ? 'lit' : 'glass', boxGeo(ww, wh, 0.06), at(Mf, x, y0 + wh / 2, z + 0.02));
    add('frame', boxGeo(0.05, wh, 0.05), at(Mf, x, y0 + wh / 2, z + 0.06));
    add('frame', boxGeo(ww, 0.05, 0.05), at(Mf, x, y0 + wh * 0.55, z + 0.06));
    add('stone', boxGeo(ww + 0.3, 0.08, 0.18), at(Mf, x, y0 - 0.04, z + 0.06), 0xd0c8b8);   // sill
  }
  // ---------------- one house: local frame, front (street side) toward +Z, ridge along X
  function house(M, { W, D, storeys, wall, wallTint, roofTint, timbered, pitch, chimneys, door = true, lights }) {
    const SH = 2.7, E = storeys * SH + 0.25, rise = (D / 2) * Math.tan(pitch), R = E + rise, o = 0.35;
    add(wall, boxGeo(W, E, D), at(M, 0, E / 2, 0), wallTint);
    add('stone', boxGeo(W + 0.12, 0.45, D + 0.12), at(M, 0, 0.2, 0), 0xb8b0a0);   // plinth
    // roof: two tiled slabs and the gable ends
    const L = (D / 2 + o) / Math.cos(pitch);
    for (const s of [-1, 1]) {
      const g = boxGeo(W + 2 * o, 0.16, L); g.rotateX(s * pitch);
      add('roof', g, at(M, 0, R - ((D / 2 + o) * Math.tan(pitch)) / 2 + 0.08, s * (D / 2 + o) / 2), roofTint);
    }
    add('roof', boxGeo(W + 2 * o + 0.02, 0.2, 0.3), at(M, 0, R + 0.12, 0), new THREE.Color(roofTint).multiplyScalar(0.8).getHex());   // ridge
    for (const s of [-1, 1]) add(wall, gableGeo(D / 2, rise), at(M, s * W / 2, E, 0, s * Math.PI / 2), wallTint);
    // chimneys on the gable ends
    for (let i = 0; i < chimneys; i++) {
      const s = i ? -1 : 1, ch = rise + 1.3, cx = s * (W / 2 - 0.55), cz = (r() - 0.5) * 0.6;
      add(wall === 'brick' ? 'brick' : 'stone', boxGeo(0.75, ch, 0.65), at(M, cx, E + ch / 2 - 0.1, cz), wall === 'brick' ? 0xffffff : 0xd8d0c0);
      add('stone', boxGeo(0.85, 0.12, 0.75), at(M, cx, E + ch - 0.04, cz), 0xc8c0b0);
      for (const px of [-0.15, 0.15]) add('brick', new THREE.CylinderGeometry(0.08, 0.1, 0.32, 8), at(M, cx + px, E + ch + 0.16, cz), 0xc87050);
      if (r() < 0.45) smokeSpots.push(new THREE.Vector3(cx, E + ch + 0.35, cz).applyMatrix4(M));
    }
    // windows (and the door) on the front and back
    const nWin = Math.max(1, Math.floor((W - 0.8) / 2.3)), step = W / nWin;
    const doorSlot = door ? Math.floor(r() * nWin) : -1;
    for (const face of [1, -1]) for (let k = 0; k < storeys; k++) for (let i = 0; i < nWin; i++) {
      const x = -W / 2 + step * (i + 0.5), y0 = k * SH + (k ? 0.75 : 0.95);
      const Mf = at(M, 0, 0, 0, face > 0 ? 0 : Math.PI), z = D / 2;
      if (face > 0 && k === 0 && i === doorSlot) {
        add('wood', boxGeo(1.0, 2.1, 0.1), at(Mf, x, 0.45 + 1.05, z + 0.01), DOOR[Math.floor(r() * DOOR.length)]);
        add('frame', boxGeo(1.24, 2.3, 0.08), at(Mf, x, 0.45 + 1.13, z + 0.0));
        add('stone', boxGeo(1.4, 0.18, 0.6), at(Mf, x, 0.09, z + 0.3), 0xc0b8a8);   // step
        if (r() < 0.5) add('roof', boxGeo(1.6, 0.08, 0.7), at(Mf, x, 2.75, z + 0.32), roofTint);   // little porch hood
        continue;
      }
      win(Mf, x, y0, z, k ? 1.15 : 1.3, lights);
    }
    // a window or two in the gable ends
    for (const s of [-1, 1]) for (let k = 0; k < storeys; k++) if (r() < 0.6 && D > 4.4) win(at(M, 0, 0, 0, s * Math.PI / 2), (r() - 0.5) * (D - 2.6), k * SH + (k ? 0.75 : 0.95), W / 2, k ? 1.0 : 1.15, lights);
    if (storeys === 2 && r() < 0.5) win(at(M, 0, 0, 0, Math.PI / 2), 0, E + 0.35, W / 2, 0.7, false, 0.6);
    // timber framing (dark oak) on plastered houses
    if (timbered && wall === 'plaster') for (const face of [1, -1]) {
      const Mf = at(M, 0, 0, 0, face > 0 ? 0 : Math.PI), z = D / 2 + 0.02;
      for (let k = 1; k <= storeys; k++) add('wood', boxGeo(W, 0.18, 0.06), at(Mf, 0, Math.min(E - 0.1, k * SH), z), 0x3a281a);
      add('wood', boxGeo(W, 0.18, 0.06), at(Mf, 0, 0.52, z), 0x3a281a);
      for (let i = 0; i <= nWin; i++) add('wood', boxGeo(0.18, E - 0.45, 0.06), at(Mf, -W / 2 + 0.09 + i * (W - 0.18) / nWin, 0.45 + (E - 0.45) / 2, z), 0x3a281a);
    }
    return R;
  }

  function church(M, { body = true } = {}) {
    const W = 18, D = 8.5, E = 7, pitch = 0.95, rise = (D / 2) * Math.tan(pitch), o = 0.4, ST = 0xe0d6c4;
    if (!body) {   // the model church stands here: only the headstones in its yard
      for (let i = 0; i < 14; i++) add('stone', boxGeo(0.5 + r() * 0.2, 0.7 + r() * 0.4, 0.14), at(M, -4 + r() * 18, 0.35, -D / 2 - 3 - r() * 7, (r() - 0.5) * 0.3), 0xbfb6a6);
      return { x: -W / 2 - 2.2 };
    }
    add('stone', boxGeo(W, E, D), at(M, 0, E / 2, 0), ST);
    const L = (D / 2 + o) / Math.cos(pitch);
    for (const s of [-1, 1]) { const g = boxGeo(W + 2 * o, 0.2, L); g.rotateX(s * pitch); add('roof', g, at(M, 0, E + rise - ((D / 2 + o) * Math.tan(pitch)) / 2 + 0.1, s * (D / 2 + o) / 2), 0x5a5c64); }
    for (const s of [-1, 1]) add('stone', gableGeo(D / 2, rise), at(M, s * W / 2, E, 0, s * Math.PI / 2), ST);
    // chancel (lower, at the east end)
    add('stone', boxGeo(6, 5.4, 6.4), at(M, W / 2 + 3, 2.7, 0), ST);
    { const r2 = 3.2 * Math.tan(pitch), L2 = 3.6 / Math.cos(pitch); for (const s of [-1, 1]) { const g = boxGeo(6.6, 0.2, L2); g.rotateX(s * pitch); add('roof', g, at(M, W / 2 + 3.1, 5.4 + r2 - 3.6 * Math.tan(pitch) / 2 + 0.1, s * 1.8), 0x5a5c64); }
      add('stone', gableGeo(3.2, r2), at(M, W / 2 + 6, 5.4, 0, Math.PI / 2), ST); }
    // tall lancet windows along the nave
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
      const x = -W / 2 + 2.2 + i * 3.4, Mf = at(M, 0, 0, 0, s > 0 ? 0 : Math.PI);
      add('stone', boxGeo(1.3, 3.9, 0.12), at(Mf, x, 3.5, D / 2 + 0.02), 0xcfc6b4);
      add(i === 2 && s > 0 ? 'lit' : 'glass', boxGeo(0.95, 3.5, 0.08), at(Mf, x, 3.45, D / 2 + 0.07));
    }
    // west tower with a battlemented top and a spire
    const TW = 5, TH = 16, tx0 = -W / 2 - TW / 2 + 0.3;
    add('stone', boxGeo(TW, TH, TW), at(M, tx0, TH / 2, 0), 0xd4cab6);
    add('stone', boxGeo(TW + 0.3, 0.4, TW + 0.3), at(M, tx0, TH * 0.55, 0), 0xc4baa6);   // string course
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let k = 0; k < 4; k++) {   // merlons
      const u = -TW / 2 + 0.45 + k * (TW - 0.9) / 3;
      add('stone', boxGeo(sx ? 0.5 : 0.7, 0.8, sx ? 0.7 : 0.5), at(M, tx0 + (sx ? sx * (TW / 2 - 0.25) : u), TH + 0.4, sz ? sz * (TW / 2 - 0.25) : u), 0xd4cab6);
    }
    for (const s of [-1, 1]) add('glass', boxGeo(0.9, 2.2, 0.08), at(M, tx0, TH - 3, s * (TW / 2 + 0.03)));   // belfry louvres
    add('glass', boxGeo(0.08, 2.2, 0.9), at(M, tx0 - TW / 2 - 0.03, TH - 3, 0));
    const spire = new THREE.ConeGeometry(TW * 0.62, 12, 4, 1); spire.rotateY(Math.PI / 4);
    add('roof', spire, at(M, tx0, TH + 6, 0), 0x5a5c64);
    add('wood', boxGeo(1.4, 2.4, 0.12), at(M, tx0 - TW / 2 - 0.02, 1.2, 0, -Math.PI / 2), 0x4a2e1c);   // west door
    // churchyard wall and a few headstones
    for (let i = 0; i < 14; i++) add('stone', boxGeo(0.5 + r() * 0.2, 0.7 + r() * 0.4, 0.14), at(M, -4 + r() * 18, 0.35, -D / 2 - 3 - r() * 7, (r() - 0.5) * 0.3), 0xbfb6a6);
    return { x: tx0 };
  }

  // ---------------- layout (cottage garden centre at (6, 0, 0); the sun rises east-south-east, so nothing is built
  // on that side, where it would shade the garden)
  const streets = [
    { w: 5.0, pts: [[-80, -13], [-40, -11], [-10, -11.5], [10, -12], [35, -14], [60, -22], [85, -28]] },   // the lane past the garden
    { w: 4.6, pts: [[10, -12], [11, -30], [16, -48], [22, -72], [24, -88]] },                             // up to the village
    { w: 4.0, pts: [[11, -32], [-20, -36], [-50, -31], [-75, -36]] },
    { w: 4.0, pts: [[16, -48], [40, -47], [65, -51], [88, -50]] },
  ];
  const GREEN = { x: 36, z: -64, r: 11 }, CHURCH = { x: 40, z: -82, rot: 0.08 };
  const placed = [];   // oriented footprints { x, z, hw, hd, rot }
  const blocked = (fp) => {
    if (placed.some(p => obbOverlap(p, fp))) return true;
    for (const [dx, dz] of [[0, 0], [fp.hw, fp.hd], [-fp.hw, fp.hd], [fp.hw, -fp.hd], [-fp.hw, -fp.hd]]) {
      const x = fp.x + dx * Math.cos(fp.rot) + dz * Math.sin(fp.rot), z = fp.z - dx * Math.sin(fp.rot) + dz * Math.cos(fp.rot);
      if (keepClear(x, z)) return true;
      if (Math.hypot(x - GREEN.x, z - GREEN.z) < GREEN.r + 1) return true;
      for (const st of streets) for (let i = 0; i + 1 < st.pts.length; i++) if (distToSeg(x, z, st.pts[i], st.pts[i + 1]) < st.w / 2 + 1.2) return true;
    }
    return false;
  };
  const trees = [], doors = [];   // doors: every house's front door { pos, rot, w, h, out }
  const buildHouse = (x, z, rot, W, D, opts = {}) => {
    const fp = { x, z, hw: W / 2 + 0.4, hd: D / 2 + 0.4, rot };
    if (blocked(fp)) return false;
    placed.push(fp);
    const kindRoll = r(), wall = kindRoll < 0.5 ? 'plaster' : kindRoll < 0.8 ? 'stone' : 'brick';
    const storeys = opts.storeys ?? (r() < 0.6 ? 2 : 1);
    const M = T(x, 0, z, rot);
    void storeys;
    const name = wall === 'brick' ? 'village_house_a' : wall === 'stone' ? 'village_house_b' : 'village_house_c', H = HOUSE[name];
    // near the garden the detailed model, further off the light one (village_house_*_lo.glb, ~3k faces)
    const lod = Math.hypot(x - LOD_CENTRE.x, z - LOD_CENTRE.z) > LOD_NEAR ? '_lo' : '';
    props.place(name + lod, new THREE.Vector3(x, 0, z), { rotY: rot + H.yaw, fit: { w: W } });   // uniform: the model keeps its proportions
    for (const [cx, cy] of H.chim) if (r() < 0.6) smokeSpots.push(new THREE.Vector3(cx * W, cy * H.h * W + 0.3, 0).applyMatrix4(M));
    const [ddx, ddz, dw, dh] = H.door;
    doors.push({ pos: new THREE.Vector3(ddx * W, 0, ddz * W).applyMatrix4(M), rot, w: dw * W, h: dh * W, out: new THREE.Vector3(Math.sin(rot), 0, Math.cos(rot)) });
    // front-garden wall along the street
    const fw = W + 1.2;
    add('stone', boxGeo(fw, 0.8, 0.4), at(M, 0, 0.4, D / 2 + 1.9), STONE[Math.floor(r() * STONE.length)]);
    // a tree in the back garden
    if (r() < 0.55) trees.push({ x: x - Math.sin(rot) * (D / 2 + 5 + r() * 3) + Math.cos(rot) * (r() - 0.5) * W, z: z - Math.cos(rot) * (D / 2 + 5 + r() * 3) - Math.sin(rot) * (r() - 0.5) * W, kind: r() < 0.6 ? 'hedgetree' : 'broadleaf' + (r() < 0.5 ? 0 : 1), scale: 0.6 + r() * 0.3 });
    return true;
  };

  // church first (it has the best spot), then houses along every lane, then round the green
  const cM = T(CHURCH.x, 0, CHURCH.z, CHURCH.rot); const ch = church(cM, { body: false });
  props.place('village_church' + (Math.hypot(CHURCH.x - LOD_CENTRE.x, CHURCH.z - LOD_CENTRE.z) > LOD_NEAR + 20 ? '_lo' : ''), new THREE.Vector3(CHURCH.x - 0.5, 0, CHURCH.z), { rotY: CHURCH.rot + CHURCH_MODEL.yaw, fit: { d: CHURCH_MODEL.len } });
  placed.push({ x: CHURCH.x + 2, z: CHURCH.z, hw: 16, hd: 6, rot: CHURCH.rot }, { x: CHURCH.x, z: CHURCH.z - 9, hw: 11, hd: 5, rot: CHURCH.rot });
  void ch;
  for (const st of streets) {
    for (let i = 0; i + 1 < st.pts.length; i++) {
      const [ax, az] = st.pts[i], [bx, bz] = st.pts[i + 1], len = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / len, tz = (bz - az) / len;
      for (const side of [-1, 1]) {
        let s = r() * 3;
        while (s < len - 3) {
          const W = 6 + r() * 4, D = 5.2 + r() * 1.6, setback = st.w / 2 + 2.6;
          const nx = -tz * side, nz = tx * side;   // away from the street
          const cx = ax + tx * (s + W / 2) + nx * (setback + D / 2), cz = az + tz * (s + W / 2) + nz * (setback + D / 2);
          const rot = Math.atan2(-nx, -nz);   // front faces the street
          const ok = buildHouse(cx, cz, rot, W, D);
          s += W + (ok ? (r() < 0.5 ? 0.15 : 1 + r() * 4) : 2);
        }
      }
    }
  }
  for (let i = 0; i < 12; i++) {   // round the green, facing it
    const a = i / 12 * Math.PI * 2 + 0.2, rr = GREEN.r + 7, W = 7 + r() * 3, D = 5.5 + r();
    const cx = GREEN.x + Math.cos(a) * (rr + D / 2), cz = GREEN.z + Math.sin(a) * (rr + D / 2);
    buildHouse(cx, cz, Math.atan2(-Math.cos(a), -Math.sin(a)), W, D, { storeys: 2 });
  }
  for (let i = 0; i < 7; i++) { const a = r() * 6.28, d = GREEN.r * (0.5 + r() * 0.45); trees.push({ x: GREEN.x + Math.cos(a) * d, z: GREEN.z + Math.sin(a) * d, kind: 'broadleaf' + (i % 2), scale: 0.85 + r() * 0.3 }); }

  // ---------------- lanes: gravel ribbons, and a path round the green
  for (const st of streets) {
    const pts = st.pts.map(([x, z]) => new THREE.Vector2(x, z)), pos = [], uv = [], idx = [];
    let run = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
      const dir = next.clone().sub(prev).normalize(), n = new THREE.Vector2(-dir.y, dir.x);
      if (i) run += p.distanceTo(pts[i - 1]);
      for (const s of [-1, 1]) { pos.push(p.x + n.x * s * st.w / 2, 0.03, p.y + n.y * s * st.w / 2); uv.push((s + 1) / 2 * st.w / TEX, run / TEX); }
      if (i) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) { idx.reverse(); g.setIndex(idx); g.computeVertexNormals(); }
    add('road', g, new THREE.Matrix4());
  }
  { const ring = new THREE.RingGeometry(GREEN.r, GREEN.r + 3.2, 48).rotateX(-Math.PI / 2); const uvA = ring.attributes.uv, P = ring.attributes.position;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, P.getX(i) / TEX, P.getZ(i) / TEX);
    add('road', ring, T(GREEN.x, 0.03, GREEN.z)); }

  // ---------------- merge per material
  for (const [k, list] of Object.entries(parts)) {
    if (!list.length) continue;
    const m = new THREE.Mesh(mergeGeometries(list), mats[k]); m.name = 'town_' + k;
    m.castShadow = k !== 'road' && k !== 'glass' && k !== 'lit'; m.receiveShadow = true; group.add(m);
  }

  // ---------------- chimney smoke: soft puffs rising and leaning with a light westerly air
  const PER = 44, N = smokeSpots.length * PER;
  const sp = new Float32Array(N * 3), sd = new Float32Array(N);
  smokeSpots.forEach((p, i) => { for (let k = 0; k < PER; k++) { const j = i * PER + k; sp.set([p.x, p.y, p.z], j * 3); sd[j] = (k + r() * 0.8) / PER; } });
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('seed', new THREE.BufferAttribute(sd, 1));
  const smokeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0xd8ccd0) } },
    vertexShader: `attribute float seed; uniform float uTime; varying float vA;
      void main(){ float life = fract(seed + uTime * 0.05); vec3 p = position;
        p.y += life * 9.0; p.x -= life * life * 7.0; p.z += sin(seed * 40.0 + uTime * 0.3) * life * 0.8;
        vA = smoothstep(0.0, 0.1, life) * (1.0 - life) * 0.22;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = (3.0 + life * 11.0) * 300.0 / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; varying float vA;
      void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(uColor, vA * pow(1.0 - d * 2.0, 1.6));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const smoke = new THREE.Points(sg, smokeMat); smoke.frustumCulled = false; smoke.renderOrder = 3; group.add(smoke);

  // ---------------- the village's footprint, for the countryside: 1 on the lanes / green / houses, fading out
  const segs = streets.flatMap(st => st.pts.slice(1).map((b, i) => [st.pts[i], b]));
  const mask = (x, z) => {
    let d = Math.hypot(x - GREEN.x, z - GREEN.z) - GREEN.r - 10;
    d = Math.min(d, Math.hypot(x - CHURCH.x, z - CHURCH.z) - 18);
    for (const [a, b] of segs) d = Math.min(d, distToSeg(x, z, a, b) - 16);
    return 1 - THREE.MathUtils.smoothstep(d, 0, 12);
  };
  console.info(`[town] ${placed.length} buildings, ${smokeSpots.length} smoking chimneys, ${trees.length} trees`);
  return { mask, trees, doors, update(t) { smokeMat.uniforms.uTime.value = t; } };
}
