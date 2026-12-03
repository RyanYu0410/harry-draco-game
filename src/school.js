// The school cloister at sunset: an original courtyard for the opening talk scene. A square garth with a central
// fountain, a stone arcade (columns + arches) on all four sides, lanterns, ivy, grass beds, and towers with conical
// roofs rising beyond the walls against an orange-violet sky. The low sun is the shadow-casting light.
import * as THREE from 'three';
import { createProps, tileWall, tileFloor } from './props.js';
import { createSky } from './sky.js';

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function canvasTex(w, h, draw, { repeat = [1, 1], srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildSchool(scene) {
  const g = new THREE.Group(); scene.add(g);
  const r = rng(21);
  const colliders = [];
  const S = 11;   // garth half-size; arcade from S to S + 3
  const props = createProps(g, { envIntensity: 0.45 });   // detailed models replace the primitives as they load

  // stone tinted down (the textures are bright): light and shade need room to separate
  const flag = new THREE.MeshStandardMaterial({ color: 0x9a9088, roughness: 0.92, map: canvasTex(512, 512, (c, w, h) => {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = 140 + r() * 35; c.fillStyle = `rgb(${v + 10},${v},${v - 18})`; c.fillRect(x * 64 + 2, y * 64 + 2, 60, 60); }
  }, { repeat: [14, 14] }) });
  const ashlar = new THREE.MeshStandardMaterial({ color: 0xa09080, roughness: 0.95, map: canvasTex(512, 256, (c, w, h) => {
    c.fillStyle = '#6d6252'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < 6; y++) for (let x = -1; x < 6; x++) { const v = 150 + r() * 40; c.fillStyle = `rgb(${v + 12},${v},${v - 20})`; c.fillRect(x * 96 + (y % 2) * 48 + 3, y * h / 6 + 3, 90, h / 6 - 6); }
  }, { repeat: [4, 2] }) });
  const stone = new THREE.MeshStandardMaterial({ color: 0xa89c86, roughness: 0.88 });
  const darkStone = new THREE.MeshStandardMaterial({ color: 0x8a7e6c, roughness: 0.9 });
  const slate = new THREE.MeshStandardMaterial({ color: 0x3a3a48, roughness: 0.7 });
  const grass = new THREE.MeshStandardMaterial({ color: 0x5f7f3a, roughness: 0.95 });
  const ivy = new THREE.MeshStandardMaterial({ color: 0x2f5a26, roughness: 0.9 });

  // ground
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), flag); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  // 3D-generated flagstones over the garth and the walks (the flat plane is only a stand-in)
  tileFloor(props, 'surf_school_floor', { x0: -S - 2.9, x1: S + 2.9, z0: -S - 2.9, z1: S + 2.9, fallback: floor });
  for (const [x, z] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) {
    const kerb = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.16, 6.8), darkStone); kerb.position.set(x, 0.08, z); kerb.receiveShadow = true; g.add(kerb);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.04, 6.5), grass); bed.position.set(x, 0.17, z); bed.receiveShadow = true; g.add(bed);
    props.place('school_planter', new THREE.Vector3(x, 0, z), { fit: { w: 6.8, d: 6.8, h: 0.2 }, castShadow: false, fallback: [kerb, bed] });
    for (let k = 0; k < 10; k++) {   // low shrubs
      const rad = 0.35 + r() * 0.35;
      const s = new THREE.Mesh(new THREE.SphereGeometry(rad, 10, 8), ivy); s.position.set(x + (r() - 0.5) * 5.5, 0.35, z + (r() - 0.5) * 5.5); s.scale.y = 0.8; s.castShadow = true; g.add(s);
      props.place('school_shrub', new THREE.Vector3(s.position.x, 0.19, s.position.z), { rotY: r() * 6.28, fit: { w: rad * 2.4 }, fallback: s });
    }
    colliders.push({ x0: x - 3.4, x1: x + 3.4, z0: z - 3.4, z1: z + 3.4, y1: 0.2 });
  }

  // fountain: octagonal basin, column, upper bowl, water + falling drops
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.15, 0.6, 8, 1, true), stone); basin.position.y = 0.3; basin.castShadow = true; basin.receiveShadow = true; g.add(basin);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.12, 6, 8), stone); rim.rotation.x = Math.PI / 2; rim.rotation.z = Math.PI / 8; rim.position.y = 0.6; g.add(rim);
  const water = new THREE.Mesh(new THREE.CircleGeometry(1.95, 8), new THREE.MeshStandardMaterial({ color: 0x2a4a5a, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.85 })); water.rotation.x = -Math.PI / 2; water.rotation.z = Math.PI / 8; water.position.y = 0.5; g.add(water);
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 1.8, 12), stone); col.position.y = 0.9; col.castShadow = true; g.add(col);
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), stone); bowl.position.y = 1.85; bowl.castShadow = true; g.add(bowl);
  colliders.push({ x0: -2.1, x1: 2.1, z0: -2.1, z1: 2.1, y1: 0.7 });
  // (the model has its own water and falling streams: the stand-in drops go too)
  const fountainParts = [basin, rim, col, bowl, water];
  props.place('school_fountain', new THREE.Vector3(0, 0, 0), { rotY: Math.PI / 8, fit: { w: 4.4 }, fallback: fountainParts });
  // stone benches under the arcades, two per side, facing the garth
  for (const [sx, sz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) for (const u of [-4.2, 4.2]) {
    const p = new THREE.Vector3(sx * (S + 2.55) + (sx === 0 ? u : 0), 0, sz * (S + 2.55) + (sz === 0 ? u : 0));
    props.place('school_bench', p, { rotY: Math.atan2(-sx, -sz), fit: { h: 0.5 } });
    const hw = sx === 0 ? 1.0 : 0.25, hd = sx === 0 ? 0.25 : 1.0;
    colliders.push({ x0: p.x - hw, x1: p.x + hw, z0: p.z - hd, z1: p.z + hd, y1: 0.48 });
  }
  const dropN = 400, dropP = new Float32Array(dropN * 3), dropV = new Float32Array(dropN * 3);
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dropP, 3));
  const drops = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xdff2ff, size: 0.03, transparent: true, opacity: 0.7 })); g.add(drops); fountainParts.push(drops);
  const resetDrop = i => { const a = Math.random() * 6.283; dropP[i * 3] = Math.cos(a) * 0.72; dropP[i * 3 + 1] = 1.85; dropP[i * 3 + 2] = Math.sin(a) * 0.72; dropV[i * 3] = Math.cos(a) * 0.25; dropV[i * 3 + 1] = 0; dropV[i * 3 + 2] = Math.sin(a) * 0.25; };
  for (let i = 0; i < dropN; i++) { resetDrop(i); dropP[i * 3 + 1] = 0.5 + Math.random() * 1.35; }

  // arcade on all four sides: columns, round arches (torus halves), a back wall, a slate pent roof
  const archR = 1.25, colH = 3.0, span = 2 * archR + 0.4;
  const sides = [[0, 1], [0, -1], [1, 0], [-1, 0]];
  const lanterns = [];
  for (const [sx, sz] of sides) {
    const along = sx === 0 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    const out = new THREE.Vector3(sx, 0, sz);
    const n = Math.floor((2 * S) / span);
    for (let i = 0; i <= n; i++) {
      const u = -S + i * (2 * S / n);
      const p = out.clone().multiplyScalar(S).addScaledVector(along, u);
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, colH, 12), stone); c.position.copy(p).setY(colH / 2); c.castShadow = true; c.receiveShadow = true; g.add(c);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.22, 0.62), darkStone); cap.position.copy(p).setY(colH + 0.11); cap.castShadow = true; g.add(cap);
      props.place('school_column', p.clone().setY(0), { rotY: Math.atan2(-sx, -sz), fit: { h: colH + 0.22 }, fallback: [c, cap] });
      colliders.push({ x0: p.x - 0.3, x1: p.x + 0.3, z0: p.z - 0.3, z1: p.z + 0.3, y1: colH });
      if (i < n) {
        const mid = out.clone().multiplyScalar(S).addScaledVector(along, u + S / n);
        const arch = new THREE.Mesh(new THREE.TorusGeometry((2 * S / n) / 2 - 0.12, 0.2, 8, 24, Math.PI), stone);
        arch.position.copy(mid).setY(colH + 0.2); if (sx !== 0) arch.rotation.y = Math.PI / 2; arch.castShadow = true; g.add(arch);
        // spandrel wall above the arches
        const span_ = new THREE.Mesh(new THREE.BoxGeometry(sx === 0 ? 2 * S / n : 0.4, 1.4, sx === 0 ? 0.4 : 2 * S / n), ashlar);
        span_.position.copy(mid).setY(colH + 1.65); span_.castShadow = true; g.add(span_);
        // the carved arch bay (piers, pointed arch, parapet): its piers sit on the columns
        props.place('school_arch', mid.clone().setY(0), { rotY: Math.atan2(-sx, -sz), fit: { w: 2 * S / n + 0.55, h: colH + 2.35, d: 0.5 }, fallback: [arch, span_] });
        if (i % 2 === 0) {   // a lantern hanging in every other arch
          const lp = mid.clone().setY(colH - 0.2);
          const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.3, 6), new THREE.MeshStandardMaterial({ color: 0x2a2018, metalness: 0.8, roughness: 0.4, emissive: 0xffa040, emissiveIntensity: 0.6 })); cage.position.copy(lp); g.add(cage);
          // the iron wall lantern model: wall plate (its -X end) on the walk's back wall, lamp hanging toward the garth
          const wp = mid.clone().addScaledVector(out, 2.62).setY(1.85);
          props.place('school_lantern', wp, { rotY: Math.atan2(out.z, -out.x), fit: { h: 0.8 }, fallback: cage, onLoad: () => { cage.position.copy(wp).addScaledVector(out, -0.12).setY(2.05); } });
          lanterns.push(wp.clone().addScaledVector(out, -0.12).setY(2.3));
        }
      }
    }
    // back wall of the walk and the pent roof
    const wallP = out.clone().multiplyScalar(S + 3.2);
    const wl = 2 * S + 6.8;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(sx === 0 ? wl : 0.6, 6, sx === 0 ? 0.6 : wl), ashlar); wall.position.copy(wallP).setY(3); wall.castShadow = true; wall.receiveShadow = true; g.add(wall);
    // 3D-generated ashlar over the walk's back wall (inner face at S + 2.9), facing the garth
    const inner = out.clone().multiplyScalar(S + 2.9), half = along.clone().multiplyScalar(S + 2.9);
    tileWall(props, 'surf_school_wall', { x0: inner.x - half.x, z0: inner.z - half.z, x1: inner.x + half.x, z1: inner.z + half.z, inward: { x: -sx, z: -sz }, h: 6 });
    colliders.push({ x0: wallP.x - (sx === 0 ? wl / 2 : 0.3), x1: wallP.x + (sx === 0 ? wl / 2 : 0.3), z0: wallP.z - (sx === 0 ? 0.3 : wl / 2), z1: wallP.z + (sx === 0 ? 0.3 : wl / 2), y1: 6 });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(sx === 0 ? wl : 3.9, 0.15, sx === 0 ? 3.9 : wl), slate);
    roof.position.copy(out.clone().multiplyScalar(S + 1.6)).setY(colH + 2.6); roof.rotation.set(sx === 0 ? -0.32 * sz : 0, 0, sx === 0 ? 0 : 0.32 * sx); roof.castShadow = true; g.add(roof);
    // slate pent-roof model in ~3 m sections: low eave (the model's +Z) toward the garth, high edge on the back wall
    { const nr = Math.round(wl / 3), rc = out.clone().multiplyScalar(S + 1.6);
      for (let i = 0; i < nr; i++) props.place('school_roof', rc.clone().addScaledVector(along, -wl / 2 + (i + 0.5) * wl / nr).setY(colH + 2.0), { rotY: Math.atan2(-sx, -sz), fit: { w: wl / nr + 0.03, d: 3.9, h: 1.3 }, fallback: roof }); }
    // ivy patches on the spandrels
    for (let k = 0; k < 14; k++) {
      const rad = 0.3 + r() * 0.4;
      const iv = new THREE.Mesh(new THREE.SphereGeometry(rad, 8, 6), ivy); iv.scale.set(1, 1.4, 0.35); iv.position.copy(out.clone().multiplyScalar(S - 0.15)).addScaledVector(along, (r() - 0.5) * 2 * S).setY(colH + 0.6 + r() * 1.6); if (sx !== 0) iv.rotation.y = Math.PI / 2; g.add(iv);
      // ivy model hung on the spandrel face (garth side), its back against the wall
      const ip = iv.position.clone().addScaledVector(out, -0.12).setY(iv.position.y - rad * 1.2);
      props.place('school_ivy', ip, { rotY: Math.atan2(-sx, -sz), fit: { w: rad * 3.2, h: rad * 2.6, d: 0.25 }, castShadow: false, fallback: iv });
    }
  }
  // towers beyond the walls
  for (const [x, z, h, rad] of [[-17, -16, 16, 2.4], [15, -18, 22, 2.0], [19, 10, 13, 2.6], [-20, 12, 18, 2.2], [3, -22, 26, 2.8]]) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.05, h, 16), ashlar); t.position.set(x, h / 2, z); t.castShadow = true; g.add(t);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(rad * 1.25, rad * 2.6, 16), slate); cone.position.set(x, h + rad * 1.3, z); g.add(cone);
    const tparts = [t, cone];
    for (let k = 0; k < 4; k++) { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 1.1), new THREE.MeshBasicMaterial({ color: 0xffc070 })); const a = r() * 6.283; w.position.set(x + Math.cos(a) * (rad + 0.02), h * (0.45 + r() * 0.4), z + Math.sin(a) * (rad + 0.02)); w.lookAt(x + Math.cos(a) * 10, w.position.y, z + Math.sin(a) * 10); g.add(w); tparts.push(w); }
    // the tower model has its own lit windows and slate cone
    props.place('school_tower', new THREE.Vector3(x, 0, z), { rotY: r() * 6.28, fit: { h: h + rad * 2.6, w: rad * 2.3, d: rad * 2.3 }, fallback: tparts });
  }

  // sky + sunset light
  // golden hour: a low, strong amber sun (long raking shadows), a cool dim fill from the other side and a violet
  // sky dome, so the shade reads blue against the warm light
  const SUN_DIR = new THREE.Vector3(-0.78, 0.25, 0.57).normalize();
  // physically scattered evening sky (sky.js): hazy and warm low down, deepening overhead, broken sunset cloud
  g.add(createSky({ sunDir: SUN_DIR, turbidity: 9, rayleigh: 2.4, mie: 0.0035, mieG: 0.88, exposure: 0.55, clouds: 0.68, cloudScale: 2.2,
    tint: 0xffe4ec, glow: 0xb04a20, haze: 0x9a6a5e, hazeAmount: 0.75, radius: 70 }));
  const sun = new THREE.DirectionalLight(0xffa24a, 6.2); sun.position.copy(SUN_DIR).multiplyScalar(40); sun.target.position.set(0, 0, 0); sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.04; sun.shadow.radius = 2;
  Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 18, bottom: -18, near: 5, far: 90 });
  g.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0x6a7ac8, 0.45); fill.position.set(15, 10, -12); g.add(fill);
  g.add(new THREE.HemisphereLight(0x7a6aa8, 0x3a2418, 0.28));
  scene.environmentIntensity = 0.18;
  // the sun itself, low over the west wall, and its haze
  const sunTex = canvasTex(256, 256, (c, w, h) => { const gr = c.createRadialGradient(128, 128, 0, 128, 128, 128); gr.addColorStop(0, 'rgba(255,250,230,1)'); gr.addColorStop(0.12, 'rgba(255,220,150,0.95)'); gr.addColorStop(0.35, 'rgba(255,160,80,0.35)'); gr.addColorStop(1, 'rgba(255,120,60,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
  const sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  sunDisc.position.copy(SUN_DIR).multiplyScalar(62); sunDisc.scale.setScalar(13); sunDisc.material.opacity = 0.6;   // the sky has its own sun and Mie glow now g.add(sunDisc);
  // light shafts: soft additive slabs raking in along the sun direction through the west arcade
  const shaftTex = canvasTex(64, 256, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
    const s = c.createLinearGradient(0, 0, w, 0); s.addColorStop(0, 'rgba(0,0,0,1)'); s.addColorStop(0.3, 'rgba(0,0,0,0)'); s.addColorStop(0.7, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,1)'); c.globalCompositeOperation = 'destination-out'; c.fillStyle = s; c.fillRect(0, 0, w, h); }, { srgb: false });
  const shaftMat = new THREE.MeshBasicMaterial({ map: shaftTex, color: 0xffa860, transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const quatAlongSun = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), SUN_DIR.clone().negate());
  for (let i = 0; i < 7; i++) {
    const z = -S + 2 + i * (2 * S - 4) / 6;
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 16), shaftMat);
    sh.quaternion.copy(quatAlongSun); sh.position.set(-S + 1.5, 1.8, z).addScaledVector(SUN_DIR, -4.5);
    sh.rotateY(Math.PI / 2 * (i % 2)); g.add(sh);
  }
  const lanternLights = lanterns.slice(0, 6).map(p => { const l = new THREE.PointLight(0xffa040, 1.6, 7, 2); l.position.copy(p).add(new THREE.Vector3(0, -0.2, 0)); g.add(l); return l; });
  scene.fog = new THREE.FogExp2(0x9a6a5e, 0.012);
  scene.background = new THREE.Color(0x9a6a5e);

  // floating gold motes in the low sun
  const N = 600, mp = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) { mp[i * 3] = (r() - 0.5) * 2 * S; mp[i * 3 + 1] = r() * 4; mp[i * 3 + 2] = (r() - 0.5) * 2 * S; seed[i] = r(); }
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3)); mg.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const motes = new THREE.Points(mg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 } },
    vertexShader: `attribute float seed; uniform float uTime; varying float vA; void main(){ vec3 p = position; p.x += sin(uTime*0.2+seed*30.)*0.4; p.y += sin(uTime*0.13+seed*20.)*0.3;
      vA = 0.3 + 0.5*fract(seed*7.); vec4 mv = modelViewMatrix*vec4(p,1.); gl_PointSize = (1.5+2.*seed)*(300./-mv.z)*0.02; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor = vec4(1.0,0.8,0.5, vA*(1.0-d*2.0)); }' }));
  g.add(motes);

  return {
    kind: 'school', colliders, wispSpots: [], tables: [],
    bounds: { x0: -S - 2.8, x1: S + 2.8, z0: -S - 2.8, z1: S + 2.8 },
    spawn: new THREE.Vector3(-0.5, 0, 7.5), dracoSpawn: new THREE.Vector3(2.8, 0, -2.9),
    // background students (crowd.js): walkers circling the arcade walks both ways, chatting pairs and a reader in the garth
    npc: (() => {
      // two lanes: one direction walks the garth side of the walk, the other the wall side (clear of the benches),
      // so walkers pass each other instead of meeting head-on
      const V = (x, z) => new THREE.Vector3(x, 0, z);
      const lane = dir => { const R = dir > 0 ? S + 0.85 : S + 1.75; return [V(R, R), V(0, R), V(-R, R), V(-R, 0), V(-R, -R), V(0, -R), V(R, -R), V(R, 0)]; };
      const from = (k, dir) => { const ring = lane(dir); return Array.from({ length: 8 }, (_, i) => ring[((k + dir * i) % 8 + 8) % 8]); };
      const Ra = S + 0.85, Rb = S + 1.75;
      return {
        agents: [
          { kind: 'npc_student_a', mode: 'wander', at: V(Ra, 4), path: from(0, 1) },
          { kind: 'npc_student_b', mode: 'wander', at: V(-4, -Rb), path: from(4, -1) },
          { kind: 'npc_student_c', mode: 'wander', at: V(-Ra, 5), path: from(2, 1) },
          { kind: 'npc_student_d', mode: 'wander', at: V(5, Rb), path: from(6, -1) },
          { kind: 'npc_student_b', mode: 'chat', at: V(8.4, 0.3), partner: 5 },
          { kind: 'npc_student_c', mode: 'chat', at: V(9.2, 0.9), partner: 4 },
          { kind: 'npc_student_d', mode: 'chat', at: V(-8.8, -0.6), partner: 7 },
          { kind: 'npc_student_a', mode: 'chat', at: V(-9.6, 0.1), partner: 6 },
          { kind: 'npc_student_d', mode: 'read', at: V(0.4, -9.4), face: Math.PI },
        ],
        exits: [],
      };
    })(),
    setMood() {},
    update(time, dt = 1 / 60) {
      motes.material.uniforms.uTime.value = time;
      lanternLights.forEach((l, i) => l.intensity = 1.5 + 0.25 * Math.sin(time * 8 + i * 1.7) * Math.sin(time * 3.1 + i));
      for (let i = 0; i < dropN; i++) {
        dropV[i * 3 + 1] -= 9.8 * dt;
        dropP[i * 3] += dropV[i * 3] * dt; dropP[i * 3 + 1] += dropV[i * 3 + 1] * dt; dropP[i * 3 + 2] += dropV[i * 3 + 2] * dt;
        if (dropP[i * 3 + 1] < 0.5) resetDrop(i);
      }
      dg.attributes.position.needsUpdate = true;
    },
  };
}
