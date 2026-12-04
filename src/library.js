// The night library: an original vaulted reading room. Stone floor, oak shelves of instanced books, two long reading
// tables with candelabras, tall north windows letting moonlight in (the only shadow-casting light), warm sconces,
// light shafts and drifting dust. Returns colliders (AABBs in XZ), light flicker updaters and points of interest.
import * as THREE from 'three';
import { createProps, candleTips, tileWall, tileFloor } from './props.js';

const W = 40, D = 30, H = 11;           // room: x -20..20, z -15..15 (north wall at z = -15)
// the carved stone facing (surf_library_wall) stands this far proud of the wall plane: anything against a wall goes in front of it
const WR = 0.46, GAL = 5.2;             // wall relief; gallery floor height

function canvasTex(w, h, draw, { repeat = [1, 1], srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// ------------------------------------------------------------------ materials
function stoneFloor() {
  const r = rng(7);
  const paint = (ctx, w, h, bump) => {
    const n = 4, tw = w / n, th = h / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const off = (y % 2) * tw * 0.5;
      const v = bump ? 150 + r() * 40 : 70 + r() * 34;
      ctx.fillStyle = bump ? `rgb(${v},${v},${v})` : `rgb(${v + 8},${v + 2},${v - 6})`;
      ctx.fillRect(x * tw + off, y * th, tw, th); ctx.fillRect(x * tw + off - w, y * th, tw, th);
      for (let k = 0; k < 260; k++) {   // mottling / wear
        const a = r() * 0.08; ctx.fillStyle = bump ? `rgba(0,0,0,${a})` : `rgba(${r() < .5 ? 0 : 255},${r() < .5 ? 0 : 230},${r() < .5 ? 0 : 200},${a * 0.5})`;
        ctx.beginPath(); ctx.arc(x * tw + off + r() * tw, y * th + r() * th, 2 + r() * 14, 0, 7); ctx.fill();
      }
    }
    ctx.strokeStyle = bump ? '#000' : 'rgba(20,14,10,0.9)'; ctx.lineWidth = bump ? 10 : 6;
    for (let y = 0; y <= n; y++) { ctx.beginPath(); ctx.moveTo(0, y * th); ctx.lineTo(w, y * th); ctx.stroke(); }
    for (let y = 0; y < n; y++) for (let x = 0; x <= n; x++) { const X = x * tw + (y % 2) * tw * 0.5; ctx.beginPath(); ctx.moveTo(X % w, y * th); ctx.lineTo(X % w, (y + 1) * th); ctx.stroke(); }
  };
  const map = canvasTex(1024, 1024, (c, w, h) => paint(c, w, h, false), { repeat: [W / 6, D / 6] });
  const bump = canvasTex(1024, 1024, (c, w, h) => paint(c, w, h, true), { repeat: [W / 6, D / 6], srgb: false });
  return new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 2.2, roughness: 0.82, metalness: 0 });
}
function woodTex(base = [70, 42, 24], seed = 3, rep = [1, 1]) {
  const r = rng(seed);
  return canvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = `rgb(${base})`; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 140; i++) {
      const y = r() * h, a = 0.05 + r() * 0.12, dark = r() < 0.6;
      ctx.strokeStyle = dark ? `rgba(20,10,4,${a})` : `rgba(160,110,70,${a * 0.6})`; ctx.lineWidth = 1 + r() * 3;
      ctx.beginPath(); ctx.moveTo(0, y);
      for (let x = 0; x <= w; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.01 + i) * 6 + (r() - 0.5) * 3);
      ctx.stroke();
    }
  }, { repeat: rep });
}
const M = {};
function makeMaterials() {
  M.floor = stoneFloor();
  M.oak = new THREE.MeshStandardMaterial({ map: woodTex([62, 38, 22], 3, [2, 2]), roughness: 0.62, metalness: 0 });
  M.oakDark = new THREE.MeshStandardMaterial({ map: woodTex([38, 23, 14], 5, [3, 1]), roughness: 0.7 });
  M.wall = new THREE.MeshStandardMaterial({ color: 0x5c5347, roughness: 0.92,
    map: canvasTex(512, 512, (ctx, w, h) => {   // ashlar blocks
      const r = rng(11); ctx.fillStyle = '#8f8473'; ctx.fillRect(0, 0, w, h);
      const rows = 8, bw = w / 3;
      for (let y = 0; y < rows; y++) for (let x = -1; x < 4; x++) {
        const v = 120 + r() * 40; ctx.fillStyle = `rgb(${v + 10},${v},${v - 14})`;
        ctx.fillRect(x * bw + (y % 2) * bw / 2 + 3, y * h / rows + 3, bw - 6, h / rows - 6);
      }
    }, { repeat: [6, 2] }) });
  M.brass = new THREE.MeshStandardMaterial({ color: 0xb08a48, roughness: 0.35, metalness: 0.9 });
  M.wax = new THREE.MeshStandardMaterial({ color: 0xf1e6cf, roughness: 0.55, emissive: 0x3a2a10, emissiveIntensity: 0.6 });
  M.rug = new THREE.MeshStandardMaterial({ roughness: 0.95, map: canvasTex(256, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#5a1a16'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#b08a48'; ctx.lineWidth = 6; ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.strokeStyle = '#2b0d0b'; ctx.lineWidth = 14; ctx.strokeRect(34, 34, w - 68, h - 68);
    const r = rng(5); for (let i = 0; i < 3000; i++) { ctx.fillStyle = `rgba(0,0,0,${r() * 0.12})`; ctx.fillRect(r() * w, r() * h, 2, 2); }
  }) });
  M.glass = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: canvasTex(256, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#9fb6e0'); g.addColorStop(1, '#3d527c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 0.35; for (let i = 0; i < 60; i++) { ctx.fillStyle = '#fff'; ctx.fillRect(Math.random() * w, Math.random() * h * 0.5, 1.5, 1.5); }   // stars
    ctx.globalAlpha = 1; ctx.strokeStyle = '#1a1612'; ctx.lineWidth = 7;
    for (let x = 1; x < 3; x++) { ctx.beginPath(); ctx.moveTo(x * w / 3, 0); ctx.lineTo(x * w / 3, h); ctx.stroke(); }   // leading
    for (let y = 1; y < 6; y++) { ctx.beginPath(); ctx.moveTo(0, y * h / 6); ctx.lineTo(w, y * h / 6); ctx.stroke(); }
    ctx.lineWidth = 14; ctx.strokeRect(0, 0, w, h);
  }), opacity: 0.85, side: THREE.DoubleSide });
}

// ------------------------------------------------------------------ pieces
const colliders = [], camBlockers = [], floors = [], ramps = [], navBlockers = [];   // camBlockers: camera-only boxes (the gallery floor overhead)
function box(g, w, h, d, mat, x, y, z, { cast = true, receive = true, collide = false } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = receive; g.add(m);
  if (collide) colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y1: y + h / 2 });
  return m;
}

const BOOK_COLORS = [0x5b1a17, 0x6e2a1c, 0x1f3a2c, 0x2b4a36, 0x23304f, 0x3b2a1a, 0x7a5a2a, 0x4a1f33, 0x2d2a26, 0x6b4a2b, 0x8a6b3a, 0x1d2b3d];
let bookGeo;
let props = null, booksMesh = [];   // detailed models (props.js) and the instanced books they replace
function shelfUnit(g, x, z, rotY, books, r, y0 = 0) {
  // a 3 m oak bookcase, 4.6 m tall, back panel, 7 shelves, cornice
  const u = new THREE.Group(); u.position.set(x, y0, z); u.rotation.y = rotY; g.add(u);
  const w = 3, h = 4.6, d = 0.55;
  props.place('library_bookcase', new THREE.Vector3(x, y0, z), { rotY, fit: { w: w + 0.3, h: h + 0.16, d }, fallback: [u, booksMesh] });
  box(u, w, h, 0.05, M.oakDark, 0, h / 2, -d / 2 + 0.025);
  box(u, 0.09, h, d, M.oak, -w / 2, h / 2, 0); box(u, 0.09, h, d, M.oak, w / 2, h / 2, 0);
  box(u, w + 0.3, 0.16, d + 0.12, M.oak, 0, h + 0.08, 0.02);
  box(u, w + 0.1, 0.12, d + 0.04, M.oak, 0, 0.06, 0.01);
  const n = 7;
  for (let i = 1; i <= n; i++) {
    const y = 0.12 + i * (h - 0.25) / (n + 0.4);
    box(u, w - 0.1, 0.045, d - 0.04, M.oak, 0, y - 0.38, 0, { cast: false });
    let px = -w / 2 + 0.1;
    while (px < w / 2 - 0.12) {
      const bw = 0.025 + r() * 0.05, bh = 0.2 + r() * 0.13, bd = 0.17 + r() * 0.09;
      if (r() < 0.05) { px += 0.12; continue; }   // gaps
      const tilt = r() < 0.06 ? (r() - 0.5) * 0.5 : 0;
      books.push({ u, x: px + bw / 2, y: y - 0.355 + bh / 2, z: -d / 2 + 0.06 + bd / 2, w: bw, h: bh, d: bd, tilt, c: BOOK_COLORS[Math.floor(r() * BOOK_COLORS.length)] });
      px += bw + 0.002;
    }
  }
  u.updateMatrixWorld(true);
  // collider in world XZ
  const c = Math.abs(Math.cos(rotY)), s = Math.abs(Math.sin(rotY));
  const hx = (w / 2) * c + (d / 2) * s, hz = (w / 2) * s + (d / 2) * c;
  colliders.push({ x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz, y1: y0 + h + 0.16, ...(y0 ? { y0 } : {}) });
}
function flushBooks(g, books) {
  bookGeo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.7, map: canvasTex(64, 256, (ctx, w, h) => {
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, h * 0.12, w, 5); ctx.fillRect(0, h * 0.86, w, 5);
    ctx.fillStyle = 'rgba(230,190,110,0.8)'; ctx.fillRect(0, h * 0.15, w, 3); ctx.fillRect(0, h * 0.83, w, 3); ctx.fillRect(w * 0.25, h * 0.4, w * 0.5, h * 0.18);
  }) });
  const im = new THREE.InstancedMesh(bookGeo, mat, books.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  books.forEach((b, i) => {
    p.set(b.x, b.y, b.z); b.u.localToWorld(p);
    q.setFromEuler(new THREE.Euler(0, b.u.rotation.y, b.tilt));
    sc.set(b.w, b.h, b.d); m4.compose(p, q, sc); im.setMatrixAt(i, m4);
    im.setColorAt(i, col.setHex(b.c).multiplyScalar(0.8 + Math.random() * 0.4));
  });
  im.castShadow = true; im.receiveShadow = true; g.add(im);
  booksMesh.push(im);   // the bookcase models carry their own books (the fallback list is read when each model lands)
  return books.length;
}
function candle(g, x, y, z, flames) {
  const h = 0.16 + Math.random() * 0.08;
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, h, 10), M.wax); c.position.set(x, y + h / 2, z); c.castShadow = true; g.add(c);
  flames.push(new THREE.Vector3(x, y + h + 0.03, z));
}
const candelabras = [];   // { model placement, its flame indices } so the flames can move onto the model's candles
function candelabra(g, x, y, z, flames) {
  const parts = [];
  const add = m => { g.add(m); parts.push(m); return m; };
  const base = add(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.04, 16), M.brass)); base.position.set(x, y + 0.02, z);
  const stem = add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.42, 8), M.brass)); stem.position.set(x, y + 0.23, z); stem.castShadow = true;
  const arm = add(new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.009, 6, 24, Math.PI), M.brass)); arm.position.set(x, y + 0.44, z); arm.rotation.set(0, 0, Math.PI);
  const first = flames.length;
  for (const dx of [-0.16, 0, 0.16]) {
    const cup = add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.02, 0.03, 10), M.brass)); cup.position.set(x + dx, y + (dx ? 0.45 : 0.46), z);
    const n = g.children.length; candle(g, x + dx, y + (dx ? 0.465 : 0.475), z, flames); parts.push(g.children[n]);
  }
  candelabras.push({ x, y, z, parts, flames: [first, first + 1, first + 2] });
}
function readingTable(g, x, z, flames, r) {
  const L = 5.2, Wt = 1.3, Ht = 0.78;
  const tparts = [box(g, L, 0.07, Wt, M.oak, x, Ht, z, { collide: true })];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) tparts.push(box(g, 0.11, Ht, 0.11, M.oakDark, x + sx * (L / 2 - 0.25), Ht / 2, z + sz * (Wt / 2 - 0.15)));
  tparts.push(box(g, L - 0.6, 0.06, 0.06, M.oakDark, x, 0.2, z));
  // two real-proportioned tables end to end (one stretched to 5.2 m would squash the turned legs)
  for (const dx of [-1.12, 1.12]) props.place('library_table', new THREE.Vector3(x + dx, 0, z), { fit: { h: Ht + 0.035 }, fallback: tparts });
  // benches (stand-ins) -> three carved chairs a side
  for (const sz of [-1, 1]) {
    const bparts = [box(g, L - 0.4, 0.06, 0.38, M.oak, x, 0.46, z + sz * 1.05, { collide: true })];
    for (const sx of [-1, 1]) bparts.push(box(g, 0.08, 0.46, 0.32, M.oakDark, x + sx * (L / 2 - 0.5), 0.23, z + sz * 1.05));
    for (const cx of [-1.6, 0, 1.6]) props.place('library_chair', new THREE.Vector3(x + cx + (r() - 0.5) * 0.15, 0, z + sz * 1.0), { rotY: (sz > 0 ? Math.PI : 0) + (r() - 0.5) * 0.25, fit: { h: 1.15 }, fallback: bparts });
  }
  candelabra(g, x - 1.4, Ht + 0.035, z, flames);
  candelabra(g, x + 1.4, Ht + 0.035, z, flames);
  // open books and stacks
  const page = new THREE.MeshStandardMaterial({ color: 0xe9dfc6, roughness: 0.9 });
  for (let i = 0; i < 4; i++) {
    const px = x + (r() - 0.5) * (L - 1.2), pz = z + (r() < 0.5 ? -0.35 : 0.35);
    const ob = new THREE.Group(); ob.position.set(px, Ht + 0.045, pz); ob.rotation.y = (r() - 0.5) * 0.6; g.add(ob);
    const pages = [];
    for (const s of [-1, 1]) { const pg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.018, 0.28), page); pg.position.x = s * 0.1; pg.rotation.z = -s * 0.08; pg.castShadow = true; ob.add(pg); pages.push(pg); }
    props.place('library_book_open', new THREE.Vector3(px, Ht + 0.035, pz), { rotY: ob.rotation.y, fit: { w: 0.45 }, fallback: pages });
    let sy = Ht + 0.035;
    if (r() < 0.7) {
      const stack = [], ry = (r() - 0.5) * 0.5;
      for (let k = 0; k < 2 + Math.floor(r() * 3); k++) {
        const bh = 0.04 + r() * 0.03, b = new THREE.Mesh(new THREE.BoxGeometry(0.22 + r() * 0.06, bh, 0.3), new THREE.MeshStandardMaterial({ color: BOOK_COLORS[Math.floor(r() * BOOK_COLORS.length)], roughness: 0.7 }));
        b.position.set(px + 0.5, sy + bh / 2, pz); b.rotation.y = (r() - 0.5) * 0.5; b.castShadow = true; g.add(b); stack.push(b); sy += bh;
      }
      props.place('library_book_stack', new THREE.Vector3(px + 0.5, Ht + 0.035, pz), { rotY: ry, fit: { w: 0.32 }, fallback: stack });
    }
  }
}
function sconce(g, x, y, z, rotY, flames) {
  const s = new THREE.Group(); s.position.set(x, y, z); s.rotation.y = rotY; g.add(s);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.03), M.brass); s.add(plate);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6), M.brass); arm.rotation.x = Math.PI / 2; arm.position.set(0, -0.05, 0.11); s.add(arm);
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.025, 0.04, 10), M.brass); cup.position.set(0, -0.03, 0.22); s.add(cup);
  s.updateMatrixWorld(true);
  const p = new THREE.Vector3(0, -0.01, 0.22); s.localToWorld(p);
  const n = g.children.length, fi = flames.length;
  candle(g, p.x, p.y, p.z, flames);
  sconces.push({ x, y, z, rotY, parts: [s, g.children[n]], flame: fi });
}
const sconces = [];   // { placement, stand-in parts, flame index }: the sconce model moves its flame onto its own candle

// light shaft: a soft additive slab from a window down to the floor
function shaftTexture() {
  return canvasTex(64, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const s = ctx.createLinearGradient(0, 0, w, 0); s.addColorStop(0, 'rgba(0,0,0,1)'); s.addColorStop(0.2, 'rgba(0,0,0,0)'); s.addColorStop(0.8, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = s; ctx.fillRect(0, 0, w, h);
  }, { srgb: false });
}

// ------------------------------------------------------------------ build
export function buildLibrary(scene) {
  makeMaterials();
  const g = new THREE.Group(); scene.add(g);
  props = createProps(g, { envIntensity: 0.35 });
  const r = rng(42);
  const flames = [];

  // floor, ceiling, beams
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), M.floor); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), M.oakDark); ceil.rotation.x = Math.PI / 2; ceil.position.y = H; g.add(ceil);
  for (let x = -18; x <= 18; x += 3) {
    const b = box(g, 0.35, 0.5, D, M.oakDark, x, H - 0.25, 0, { cast: false });
    // carved oak beam model, ~3 m lengths end to end (the model's long axis is already Z)
    const n = Math.round(D / 3);
    for (let i = 0; i < n; i++) props.place('library_beam', new THREE.Vector3(x, H - 0.5, -D / 2 + (i + 0.5) * D / n), { rotY: i % 2 ? Math.PI : 0, fit: { w: 0.35, h: 0.5, d: D / n + 0.02 }, castShadow: false, fallback: b });
  }
  // rug runner
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(3, 20), M.rug); rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.006, 2); rug.receiveShadow = true; g.add(rug);
  props.place('library_rug', new THREE.Vector3(0, 0.014, 2), { fit: { w: 3, d: 20, h: 0.02 }, castShadow: false, fallback: rug });
  // coffered oak ceiling: square pieces hung upside down (rotX = PI) so the coffers face the room
  { const nx = Math.round(W / 3), nz = Math.round(D / 3), cw = W / nx, cd = D / nz;
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++)
      props.place('library_ceiling', new THREE.Vector3(-W / 2 + (i + 0.5) * cw, H, -D / 2 + (k + 0.5) * cd), { rotX: Math.PI, rotY: ((i + k) % 2) * Math.PI / 2, fit: { w: cw + 0.02, d: cd + 0.02, h: 0.35 }, castShadow: false, fallback: ceil }); }

  // walls (north wall has window openings so the moon reaches the floor)
  const t = 0.5;
  box(g, W + 2 * t, H, t, M.wall, 0, H / 2, D / 2 + t / 2, { collide: true });            // south
  box(g, t, H, D, M.wall, -W / 2 - t / 2, H / 2, 0, { collide: true });                    // west
  box(g, t, H, D, M.wall, W / 2 + t / 2, H / 2, 0, { collide: true });                     // east
  const winX = [-15, -9, -3, 3, 9, 15], winW = 2.2, sill = 1.8, winTop = 8.6, zN = -D / 2 - t / 2;
  box(g, W + 2 * t, sill, t, M.wall, 0, sill / 2, zN, { collide: true });
  box(g, W + 2 * t, H - winTop, t, M.wall, 0, (H + winTop) / 2, zN);
  const edges = [-W / 2 - t, ...winX.flatMap(x => [x - winW / 2, x + winW / 2]), W / 2 + t];
  for (let i = 0; i < edges.length; i += 2) { const a = edges[i], b = edges[i + 1]; box(g, b - a, winTop - sill, t, M.wall, (a + b) / 2, (sill + winTop) / 2, zN); }
  colliders.push({ x0: -W / 2, x1: W / 2, z0: -D / 2 - 1, z1: -D / 2 + 0.05, y1: H });
  // the stone facing's depth, so nobody walks into the relief
  colliders.push({ x0: -W / 2, x1: W / 2, z0: D / 2 - WR, z1: D / 2, y1: H }, { x0: -W / 2, x1: -W / 2 + WR, z0: -D / 2, z1: D / 2, y1: H },
    { x0: W / 2 - WR, x1: W / 2, z0: -D / 2, z1: D / 2, y1: H }, { x0: -W / 2, x1: W / 2, z0: -D / 2, z1: -D / 2 + WR, y1: sill });
  // 3D-generated stone (art/props/surf_library_*.glb) over the inner faces; the boxes stay as backing and colliders
  tileFloor(props, 'surf_library_floor', { x0: -W / 2, x1: W / 2, z0: -D / 2, z1: D / 2, fallback: floor });
  tileWall(props, 'surf_library_wall', { x0: -W / 2, z0: D / 2, x1: W / 2, z1: D / 2, inward: { x: 0, z: -1 }, h: H });
  tileWall(props, 'surf_library_wall', { x0: -W / 2, z0: -D / 2, x1: -W / 2, z1: D / 2, inward: { x: 1, z: 0 }, h: H });
  tileWall(props, 'surf_library_wall', { x0: W / 2, z0: D / 2, x1: W / 2, z1: -D / 2, inward: { x: -1, z: 0 }, h: H });
  // window wall: a band below the sills, one above the windows, and the piers between them
  tileWall(props, 'surf_library_wall', { x0: -W / 2, z0: -D / 2, x1: W / 2, z1: -D / 2, inward: { x: 0, z: 1 }, h: sill, rows: 1 });
  tileWall(props, 'surf_library_wall', { x0: -W / 2, z0: -D / 2, x1: W / 2, z1: -D / 2, inward: { x: 0, z: 1 }, h: H - winTop, y0: winTop, rows: 1 });
  for (let i = 0; i < edges.length; i += 2) {
    const a = Math.max(-W / 2, edges[i]), b = Math.min(W / 2, edges[i + 1]);
    tileWall(props, 'surf_library_wall', { x0: a, z0: -D / 2, x1: b, z1: -D / 2, inward: { x: 0, z: 1 }, h: winTop - sill, y0: sill, rows: 2, piece: b - a });
  }
  const shaftMat = new THREE.MeshBasicMaterial({ map: shaftTexture(), color: 0x6f86b8, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (const x of winX) {
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(winW, winTop - sill), M.glass); gl.position.set(x, (sill + winTop) / 2, -D / 2 - 0.05); g.add(gl);
    box(g, winW + 0.3, 0.14, 0.7, M.wall, x, sill - 0.02, -D / 2 + 0.1);              // deep sill
    // carved lancet window (stone surround + leaded panes) set into the opening, facing the room
    props.place('library_window', new THREE.Vector3(x, sill - 0.1, -D / 2 - 0.1), { fit: { w: winW + 0.6, h: winTop - sill + 0.5, d: 0.35 }, castShadow: false, fallback: gl });
    // two crossed slabs make a volumetric-looking shaft
    for (const ry of [0, Math.PI / 2]) {
      const len = 9, sh = new THREE.Mesh(new THREE.PlaneGeometry(winW * 0.95, len), shaftMat);
      sh.position.set(x + 0.6, 3.6, -D / 2 + 3.2); sh.rotation.set(-0.95, ry * 0.25, 0); g.add(sh);
    }
  }

  // shelves. Every case against a wall stands in front of the stone facing (its back WR + 2 cm off the wall plane).
  const books = [], sd = 0.55, wallX = W / 2 - WR - 0.02 - sd / 2, wallZ = D / 2 - WR - 0.02 - sd / 2;
  const sideZ = [-12, -8, -4, 0, 4, 8, 12];                                   // 1 m gaps between them for the sconces
  const southX = [-15, -11.7, -8.4, -5.1, -1.8, 1.8, 5.1, 8.4, 11.7, 15];
  for (const z of sideZ) { shelfUnit(g, -wallX, z, Math.PI / 2, books, r); shelfUnit(g, wallX, z, -Math.PI / 2, books, r); }
  for (const x of southX) shelfUnit(g, x, wallZ, Math.PI, books, r);
  // free-standing stacks: two rows of back-to-back cases each side of a wide central nave, a walk under the windows
  for (const x of [-14.1, -10.8, -7.5, 7.5, 10.8, 14.1]) for (const z of [-5.6, -9.4]) { shelfUnit(g, x, z, 0, books, r); shelfUnit(g, x, z - 0.58, Math.PI, books, r); }
  // the gallery: an oak walkway at GAL round the east, west and south walls with a second tier of cases and a rail,
  // reached by a stone stair on each side (running up beside the gallery's edge from the south end of the nave)
  { const gd = 1.5, slab = 0.22, gx = W / 2 - WR, gz = D / 2 - WR, ge = gx - gd;   // ge: |x| of the gallery's inner edge
    const runs = [   // [x0, x1, z0, z1] of each walkway slab
      [-gx, -ge, -D / 2 + WR, gz], [ge, gx, -D / 2 + WR, gz], [-ge, ge, gz - gd, gz]];
    for (const [x0, x1, z0, z1] of runs) {
      box(g, x1 - x0, slab, z1 - z0, M.oak, (x0 + x1) / 2, GAL - slab / 2, (z0 + z1) / 2);
      camBlockers.push({ x0, x1, z0, z1, y0: GAL - slab, y1: GAL });
      floors.push({ x0, x1, z0, z1, y: GAL });
    }
    // fascia and rail on the open edges, brackets under the slab; the rail is a collider only up on the gallery
    const rail = (x0, z0, x1, z1, { fascia = true } = {}) => {
      const L = Math.hypot(x1 - x0, z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, along = Math.abs(x1 - x0) > Math.abs(z1 - z0);
      const bx = (w, h, y) => box(g, along ? L : w, h, along ? w : L, M.oakDark, cx, y, cz, { cast: false });
      if (fascia) bx(0.12, 0.32, GAL - 0.16);
      bx(0.09, 0.07, GAL + 1.0); bx(0.05, 0.04, GAL + 0.55);
      const n = Math.max(1, Math.round(L / 0.45));
      for (let i = 0; i <= n; i++) { const t = i / n; box(g, 0.05, 1.0, 0.05, M.oakDark, x0 + (x1 - x0) * t, GAL + 0.5, z0 + (z1 - z0) * t, { cast: false }); }
      if (fascia) { const nb = Math.round(L / 2); for (let i = 0; i <= nb; i++) { const t = i / nb; box(g, 0.16, 0.6, 0.16, M.oak, x0 + (x1 - x0) * t, GAL - 0.52, z0 + (z1 - z0) * t, { cast: false }); } }
      colliders.push({ x0: Math.min(x0, x1) - 0.05, x1: Math.max(x0, x1) + 0.05, z0: Math.min(z0, z1) - 0.05, z1: Math.max(z0, z1) + 0.05, y0: GAL - 0.4, y1: GAL + 1.1 });
    };
    // stairs: 1.4 m wide, bottom step at the south end (z = ST.z1), climbing north to a landing level with the gallery
    const ST = { w: 1.4, z1: 12.3, z0: 3.7, land: 1.4 }, risers = 29, run = (ST.z1 - ST.z0) / risers, rise = GAL / risers;
    for (const sx of [-1, 1]) {
      const xa = sx * (ge - 0.19), xb = xa - sx * ST.w, x0 = Math.min(xa, xb), x1 = Math.max(xa, xb), cx = (x0 + x1) / 2;   // stair x span (clear of the gallery posts)
      for (let i = 0; i < risers; i++) {   // open oak treads (riser block under each) between two sloped stringers
        const h = (i + 1) * rise, zc = ST.z1 - (i + 0.5) * run, th = Math.min(h, rise + 0.1);
        box(g, ST.w - 0.1, th, run + 0.01, M.oakDark, cx, h - th / 2, zc);
        box(g, ST.w - 0.06, 0.04, run + 0.04, M.oak, cx, h - 0.02, zc + 0.015, { cast: false });
      }
      const sl = Math.hypot(ST.z1 - ST.z0, GAL), ang = Math.atan2(GAL, ST.z1 - ST.z0);
      for (const ex of [x0 + 0.04, x1 - 0.04]) {
        const sg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, sl), M.oak);
        sg.position.set(ex, GAL / 2 - 0.05, (ST.z0 + ST.z1) / 2); sg.rotation.x = ang; sg.castShadow = sg.receiveShadow = true; g.add(sg);
      }
      // landing, from the stair top across to the gallery edge, on a stone pier
      const lx0 = sx < 0 ? -ge - 0.02 : x0, lx1 = sx < 0 ? x1 : ge + 0.02, lz0 = ST.z0 - ST.land;
      box(g, lx1 - lx0, 0.3, ST.land, M.oakDark, (lx0 + lx1) / 2, GAL - 0.15, (lz0 + ST.z0) / 2);
      for (const px of [lx0 + 0.12, lx1 - 0.12]) for (const pz of [lz0 + 0.12, ST.z0 - 0.12]) box(g, 0.2, GAL - 0.3, 0.2, M.oakDark, px, (GAL - 0.3) / 2, pz);
      for (const pz of [ST.z0 + 2.9, ST.z0 + 5.8]) for (const px of [x0 + 0.1, x1 - 0.1]) { const ph = GAL * (ST.z1 - pz) / (ST.z1 - ST.z0) - 0.35; box(g, 0.16, ph, 0.16, M.oakDark, px, ph / 2, pz); }
      box(g, lx1 - lx0 + 0.04, 0.05, ST.land + 0.02, M.oak, (lx0 + lx1) / 2, GAL - 0.025, (lz0 + ST.z0) / 2, { cast: false });
      floors.push({ x0: lx0, x1: lx1, z0: lz0, z1: ST.z0, y: GAL });
      ramps.push({ x0, x1, z0: ST.z0, z1: ST.z1 });
      navBlockers.push({ x0: Math.min(lx0, x0), x1: Math.max(lx1, x1), z0: lz0, z1: ST.z1 });
      // balustrade on the open (nave) side, rising with the steps, and a rail round the landing's open sides
      const xo = sx < 0 ? x1 : x0, xw = sx < 0 ? x0 : x1;   // open side, wall side
      const n = 22, rl = (ST.z1 - ST.z0);
      for (let i = 0; i <= n; i++) { const z = ST.z1 - (i / n) * rl, h = GAL * (i / n); box(g, 0.05, 0.95, 0.05, M.oakDark, xo, h + 0.48, z, { cast: false }); }
      const hr = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, Math.hypot(rl, GAL)), M.oakDark);
      hr.position.set(xo, GAL / 2 + 0.98, (ST.z0 + ST.z1) / 2); hr.rotation.x = Math.atan2(GAL, rl); g.add(hr);
      box(g, 0.14, 1.2, 0.14, M.oak, xo, 0.6, ST.z1 - 0.05);   // newel post
      // stair sides: walls for anyone on the floor, rails for whoever is on the steps
      colliders.push({ x0: xo - 0.06, x1: xo + 0.06, z0: lz0, z1: ST.z1, y1: GAL + 1.1 });
      colliders.push({ x0: xw - 0.06, x1: xw + 0.06, z0: ST.z0, z1: ST.z1, y1: GAL + 1.1 });
      colliders.push({ x0: Math.min(lx0, xw) - 0.06, x1: Math.max(lx1, xw) + 0.06, z0: lz0, z1: ST.z0, y1: GAL - 0.3 });   // the landing pier
      colliders.push({ x0: lx0, x1: lx1, z0: lz0 - 0.06, z1: lz0 + 0.06, y1: GAL + 1.1 });   // landing's north edge
      rail(xo, lz0, xo, ST.z0, { fascia: false }); rail(lx0, lz0, lx1, lz0, { fascia: false });
    }
    // gallery rails, with a gap where each landing meets the walkway
    const gapZ0 = ST.z0 - ST.land, gapZ1 = ST.z0;
    for (const sx of [-1, 1]) {
      rail(sx * ge, -D / 2 + WR + 0.05, sx * ge, gapZ0);
      rail(sx * ge, gapZ1, sx * ge, gz - gd);
    }
    rail(-ge, gz - gd, ge, gz - gd);
    // oak posts carrying the gallery down to the floor at its corners and between the cases
    for (const [x, z] of [[-ge, gz - gd], [ge, gz - gd], [-ge, -D / 2 + WR + 0.1], [ge, -D / 2 + WR + 0.1], [-ge, -2], [ge, -2], [-ge, 6], [ge, 6]])
      box(g, 0.26, GAL - 0.22, 0.26, M.oakDark, x, (GAL - 0.22) / 2, z, { collide: true });
    for (const z of sideZ) { shelfUnit(g, -wallX, z, Math.PI / 2, books, r, GAL); shelfUnit(g, wallX, z, -Math.PI / 2, books, r, GAL); }
    for (const x of southX) shelfUnit(g, x, wallZ, Math.PI, books, r, GAL);
  }
  const nBooks = flushBooks(g, books);

  // tables
  const TABLES = [[-3.2, 2.6], [3.2, 2.6], [-10.5, 3.4], [10.5, 3.4], [-10.5, 9.2], [10.5, 9.2]];
  for (const [x, z] of TABLES) readingTable(g, x, z, flames, r);
  // sconces on the side walls between cases
  for (const z of [-10, -6, -2, 2, 6, 10]) { sconce(g, -W / 2 + WR + 0.02, 2.6, z, Math.PI / 2, flames); sconce(g, W / 2 - WR - 0.02, 2.6, z, -Math.PI / 2, flames); }

  // flames: one additive sprite each (cheap), lights only for groups (fixed count, no shader recompiles)
  const flameTex = canvasTex(64, 128, (ctx, w, h) => {
    const gr = ctx.createRadialGradient(w / 2, h * 0.62, 1, w / 2, h * 0.55, w * 0.5);
    gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(0.3, 'rgba(255,190,90,0.9)'); gr.addColorStop(1, 'rgba(255,120,30,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(w / 2, h * 0.58, w * 0.42, h * 0.42, 0, 0, 7); ctx.fill();
  }, { srgb: true });
  const glowTex = canvasTex(64, 64, (ctx, w, h) => {
    const gr = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,200,120,0.6)'); gr.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
  });
  const sprites = [];
  const addFlame = p => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xffffff }));
    s.position.copy(p); s.scale.set(0.035, 0.07, 1); g.add(s);
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55 }));
    gl.position.copy(p); gl.scale.set(0.5, 0.5, 1); g.add(gl);
    sprites.push({ s, gl, ph: Math.random() * 100 });
  };
  for (const p of flames) addFlame(p);
  // the candelabra models: move the three flames onto the model's own candle tips, and light the other two
  for (const c of candelabras) props.place('library_candelabra', new THREE.Vector3(c.x, c.y, c.z), { rotY: Math.random() * 6.28, fit: { h: 0.58 }, fallback: c.parts, instanced: false, onLoad: (grp, inst) => {
    const tips = candleTips(inst, 5).map(p => p.add(new THREE.Vector3(0, 0.028, 0)));
    tips.forEach((p, k) => {
      if (k < c.flames.length) { const sp = sprites[c.flames[k]]; sp.s.position.copy(p); sp.gl.position.copy(p); }
      else addFlame(p);
    });
  } });
  // the brass sconce models: back plate on the wall, candle out front; the flame moves to the model's candle tip
  for (const c of sconces) {
    const at = new THREE.Vector3(c.x + Math.sin(c.rotY) * 0.13, c.y - 0.2, c.z + Math.cos(c.rotY) * 0.13);
    props.place('library_sconce', at, { rotY: c.rotY, fit: { h: 0.42 }, fallback: c.parts, instanced: false, onLoad: (grp, inst) => {
      const tip = candleTips(inst, 1)[0]; if (!tip) return;
      tip.y += 0.028; const sp = sprites[c.flame]; sp.s.position.copy(tip); sp.gl.position.copy(tip);
    } });
  }

  // ---------------- lights
  const lights = [];
  const moon = new THREE.DirectionalLight(0x9db4ff, 2.2);
  moon.position.set(6, 18, -30); moon.target.position.set(0, 0, 0); moon.castShadow = true;
  moon.shadow.mapSize.set(4096, 4096); moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.03;
  const sc = moon.shadow.camera; sc.left = -24; sc.right = 24; sc.top = 22; sc.bottom = -22; sc.far = 80; sc.near = 1; sc.far = 60;
  g.add(moon, moon.target);
  const hemi = new THREE.HemisphereLight(0x3a4466, 0x2a1a10, 0.35); g.add(hemi);
  const warm = (x, y, z, i, d) => { const l = new THREE.PointLight(0xffa458, i, d, 2); l.position.set(x, y, z); g.add(l); lights.push({ l, base: i, ph: Math.random() * 10 }); return l; };
  for (const [x, z] of TABLES.slice(0, 2)) for (const dx of [-1.4, 1.4]) warm(x + dx, 1.45, z, 2.6, 7);
  for (const [x, z] of TABLES.slice(2)) warm(x, 1.45, z, 3.2, 8);
  for (const z of [-6, 2, 10]) { warm(-W / 2 + 1.2, 2.75, z, 3.0, 9); warm(W / 2 - 1.2, 2.75, z, 3.0, 9); }
  warm(0, GAL + 1.6, D / 2 - 1.6, 2.2, 12);   // a lantern over the south gallery
  // one shadow-casting warm key over the tables so the characters ground themselves
  const key = new THREE.SpotLight(0xffb46a, 22, 16, 0.75, 0.6, 2);
  key.position.set(0, 6.5, 4.5); key.target.position.set(0, 0, 1.6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0005;
  g.add(key, key.target);

  // ---------------- dust motes (drift, brighter inside the moon shafts)
  const N = 4200, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos[i * 3] = (r() - 0.5) * W; pos[i * 3 + 1] = r() * 6; pos[i * 3 + 2] = (r() - 0.5) * D; seed[i] = r(); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); dg.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const dust = new THREE.Points(dg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uWin: { value: winX.map(x => x + 0.6) } },
    vertexShader: `attribute float seed; uniform float uTime; uniform float uWin[6]; varying float vA;
      void main(){ vec3 p = position;
        p.x += sin(uTime*0.07 + seed*40.0)*0.6; p.y = mod(p.y + uTime*0.03*(0.3+seed), 6.0); p.z += cos(uTime*0.05 + seed*30.0)*0.6;
        float shaft = 0.0; for(int i=0;i<6;i++){ float cx = uWin[i];
          shaft = max(shaft, smoothstep(1.2, 0.3, abs(p.x - cx)) * smoothstep(8.0, 2.0, p.z + ${(D / 2).toFixed(1)}) ); }
        vA = (0.12 + 0.88*shaft) * (0.4 + 0.6*fract(seed*13.0));
        vec4 mv = modelViewMatrix * vec4(p,1.0); gl_PointSize = (1.6 + 2.0*seed) * (300.0 / -mv.z) * 0.02; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor = vec4(0.85,0.88,1.0, vA*(1.0-d*2.0)); }`,
  }));
  g.add(dust);

  scene.fog = new THREE.FogExp2(0x0d0b10, 0.026);

  // moods: night (default), boss (candles gutter, violet moon), dawn (golden light floods through the windows)
  const MOODS = {
    night: { warm: 1, moon: new THREE.Color(0x9db4ff), moonI: 2.2, shaft: new THREE.Color(0x6f86b8), shaftO: 0.16, hemiI: 0.35, fog: new THREE.Color(0x0d0b10), glass: new THREE.Color(0xffffff), key: 22 },
    boss:  { warm: 0.35, moon: new THREE.Color(0x8a6cff), moonI: 1.6, shaft: new THREE.Color(0x6a4cc0), shaftO: 0.2, hemiI: 0.22, fog: new THREE.Color(0x0c0814), glass: new THREE.Color(0xb090ff), key: 8 },
    dawn:  { warm: 0.6, moon: new THREE.Color(0xffc98a), moonI: 5.0, shaft: new THREE.Color(0xffc070), shaftO: 0.32, hemiI: 0.8, fog: new THREE.Color(0x2a1c12), glass: new THREE.Color(0xffd9a0), key: 26 },
  };
  const cur = { ...MOODS.night, moon: MOODS.night.moon.clone(), shaft: MOODS.night.shaft.clone(), fog: MOODS.night.fog.clone(), glass: MOODS.night.glass.clone() };
  let target = MOODS.night, rate = 0.5;

  console.info(`[library] ${nBooks} books, ${flames.length} candles, ${colliders.length} colliders`);
  return {
    colliders, camBlockers, navBlockers,
    // height of the floor under (x, z) for someone at height y: the gallery and landings, the stair ramps, else the stone
    // floor. Only surfaces no more than a step above y count, so walking under the gallery stays on the ground.
    groundAt(x, z, y) {
      let h = 0;
      for (const f of floors) if (x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1 && f.y <= y + 0.6) h = Math.max(h, f.y);
      for (const s of ramps) if (x >= s.x0 - 0.1 && x <= s.x1 + 0.1 && z >= s.z0 && z <= s.z1) { const sh = GAL * (s.z1 - z) / (s.z1 - s.z0); if (sh <= y + 0.6) h = Math.max(h, sh); }
      return h;
    },
    bounds: { x0: -W / 2 + WR + 0.1, x1: W / 2 - WR - 0.1, z0: -D / 2 + WR + 0.1, z1: D / 2 - WR - 0.1 },
    spawn: new THREE.Vector3(0, 0, 6.5),
    tables: TABLES.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    setMood(name, seconds = 2) { target = MOODS[name]; rate = 1 / Math.max(0.1, seconds); },
    // late-night readers (crowd.js): they bolt for the corners or cower when the wyrm rises
    npc: {
      agents: [
        { kind: 'npc_student_a', mode: 'read', at: new THREE.Vector3(-9.2, 0, -4.1), face: Math.PI },
        { kind: 'npc_student_d', mode: 'read', at: new THREE.Vector3(10.9, 0, -4.0), face: Math.PI },
        { kind: 'npc_student_c', mode: 'read', at: new THREE.Vector3(-17.6, 0, 0.2), face: -Math.PI / 2 },
        { kind: 'npc_student_b', mode: 'read', at: new THREE.Vector3(17.6, 0, 4.2), face: Math.PI / 2 },
        { kind: 'npc_student_d', mode: 'chat', at: new THREE.Vector3(-6.6, 0, 8.9), partner: 5 },
        { kind: 'npc_student_a', mode: 'chat', at: new THREE.Vector3(-6.0, 0, 9.5), partner: 4 },
        { kind: 'npc_student_b', mode: 'read', at: new THREE.Vector3(-13.0, 0, -7.6), face: Math.PI },
        { kind: 'npc_student_c', mode: 'read', at: new THREE.Vector3(8.0, 0, -7.6), face: Math.PI },
        { kind: 'npc_student_a', mode: 'read', at: new THREE.Vector3(4.8, 0, 13.0), face: 0 },
        { kind: 'npc_student_d', mode: 'chat', at: new THREE.Vector3(14.2, 0, 12.0), partner: 10 },
        { kind: 'npc_student_c', mode: 'chat', at: new THREE.Vector3(14.8, 0, 11.4), partner: 9 },
      ],
      exits: [new THREE.Vector3(-17.5, 0, 12.5), new THREE.Vector3(17.5, 0, 12.5)],
    },
    update(time, dt = 1 / 60) {
      const k = 1 - Math.exp(-dt * rate * 3);
      for (const key of ['warm', 'moonI', 'shaftO', 'hemiI', 'key']) cur[key] += (target[key] - cur[key]) * k;
      for (const key of ['moon', 'shaft', 'fog', 'glass']) cur[key].lerp(target[key], k);
      moon.color.copy(cur.moon); moon.intensity = cur.moonI; shaftMat.color.copy(cur.shaft); shaftMat.opacity = cur.shaftO;
      hemi.intensity = cur.hemiI; scene.fog.color.copy(cur.fog); M.glass.color.copy(cur.glass); key.intensity = cur.key;
      const gutter = target === MOODS.boss ? 0.75 + 0.25 * Math.sin(time * 17) * Math.sin(time * 3.1) : 1;
      for (const L of lights) L.l.intensity = cur.warm * gutter * L.base * (0.86 + 0.08 * Math.sin(time * 9 + L.ph) + 0.06 * Math.sin(time * 23.7 + L.ph * 2));
      for (const f of sprites) { const k = (0.85 + 0.15 * Math.sin(time * 14 + f.ph) * Math.sin(time * 5.3 + f.ph)) * (0.5 + 0.5 * cur.warm); f.s.scale.set(0.035 * k, 0.075 * (0.9 + 0.2 * k), 1); f.gl.material.opacity = (0.42 + 0.15 * k) * cur.warm; }
      dust.material.uniforms.uTime.value = time;
    },
  };
}
