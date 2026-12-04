// Spellcasting for any number of casters: wands posed from hand bones (charge glow at the tip), bolts that fly to an
// aim point (with a light trail), impacts (spark burst, shockwave ring, flash), floating practice wisps, and a target
// registry so other systems (the boss) can be hit. Also exposes the particle pool / burst / light helpers for enemies.
// All lights are created once (fixed count) so casting never triggers a shader recompile.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const SPELLS = {
  flick:  { core: 0xffd27a, glow: 0xffa040, speed: 16, size: 0.10, trail: 2.2, burst: 70,  ring: 1.4, flash: 9,  shake: 0.0,  dmg: 4 },
  strong: { core: 0xe6f2ff, glow: 0x5aa8ff, speed: 22, size: 0.18, trail: 4.0, burst: 160, ring: 3.2, flash: 22, shake: 0.12, dmg: 10 },
  draco:  { core: 0xd9ffe6, glow: 0x39d98a, speed: 18, size: 0.13, trail: 3.0, burst: 110, ring: 2.2, flash: 14, shake: 0.04, dmg: 5 },
  united: { core: 0xffffff, glow: 0xffe08a, speed: 26, size: 0.34, trail: 6.0, burst: 420, ring: 7.0, flash: 60, shake: 0.35, dmg: 999 },
};

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function ringTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 70, 128, 128, 128);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.85, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ------------------------------------------------------------------ particle pool (one draw call for everything)
class Particles {
  constructor(scene, n = 6000) {
    this.n = n; this.head = 0;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.c = new Float32Array(n * 3);
    this.life = new Float32Array(n); this.max = new Float32Array(n); this.size = new Float32Array(n); this.drag = new Float32Array(n); this.grav = new Float32Array(n);
    this.add = new Float32Array(n);   // 1 = additive glow, 0 = dark ink (drawn by the second, normal-blended points)
    const mk = (additive) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(this.p, 3));
      g.setAttribute('color', new THREE.BufferAttribute(this.c, 3));
      const a = new Float32Array(n); g.setAttribute('alpha', new THREE.BufferAttribute(a, 1));
      const s = new Float32Array(n); g.setAttribute('psize', new THREE.BufferAttribute(s, 1));
      const pts = new THREE.Points(g, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, vertexColors: true,
        uniforms: { uScale: { value: innerHeight / 2 } },
        vertexShader: `attribute float alpha; attribute float psize; varying float vA; varying vec3 vC; uniform float uScale;
          void main(){ vA = alpha; vC = color; vec4 mv = modelViewMatrix*vec4(position,1.0);
            gl_PointSize = psize * uScale / -mv.z; gl_Position = projectionMatrix*mv; }`,
        fragmentShader: additive
          ? `varying float vA; varying vec3 vC; void main(){ float d = length(gl_PointCoord-0.5)*2.0; if(d>1.0||vA<=0.0) discard;
              float core = exp(-d*d*6.0); gl_FragColor = vec4(vC*(0.6+1.6*core), vA*(1.0-d)); }`
          : `varying float vA; varying vec3 vC; void main(){ float d = length(gl_PointCoord-0.5)*2.0; if(d>1.0||vA<=0.0) discard;
              gl_FragColor = vec4(vC, vA*0.85*(1.0-d*d)); }`,
      }));
      pts.frustumCulled = false; pts.renderOrder = additive ? 3 : 2; scene.add(pts);
      return { g, a, s };
    };
    this.glow = mk(true); this.ink = mk(false);
  }
  emit(pos, vel, color, { life = 0.8, size = 0.04, drag = 1.5, grav = -1.5, ink = false } = {}) {
    const i = this.head = (this.head + 1) % this.n;
    this.p[i * 3] = pos.x; this.p[i * 3 + 1] = pos.y; this.p[i * 3 + 2] = pos.z;
    this.v[i * 3] = vel.x; this.v[i * 3 + 1] = vel.y; this.v[i * 3 + 2] = vel.z;
    this.c[i * 3] = color.r; this.c[i * 3 + 1] = color.g; this.c[i * 3 + 2] = color.b;
    this.life[i] = this.max[i] = life; this.size[i] = size; this.drag[i] = drag; this.grav[i] = grav; this.add[i] = ink ? 0 : 1;
  }
  update(dt) {
    const G = this.glow, K = this.ink;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { G.a[i] = 0; K.a[i] = 0; continue; }
      this.life[i] -= dt;
      const k = Math.exp(-this.drag[i] * dt);
      this.v[i * 3] *= k; this.v[i * 3 + 1] = this.v[i * 3 + 1] * k + this.grav[i] * dt; this.v[i * 3 + 2] *= k;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      if (this.p[i * 3 + 1] < 0.01) { this.p[i * 3 + 1] = 0.01; this.v[i * 3 + 1] *= -0.3; }
      const t = Math.max(0, this.life[i] / this.max[i]), s = this.size[i] * (this.add[i] ? 0.4 + 0.6 * t : 1.6 - 0.6 * t);
      if (this.add[i]) { G.a[i] = t; G.s[i] = s; K.a[i] = 0; } else { K.a[i] = t; K.s[i] = s; G.a[i] = 0; }
    }
    for (const L of [G, K]) for (const k of ['position', 'color', 'alpha', 'psize']) L.g.attributes[k].needsUpdate = true;
  }
}

const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
export const randDir = () => new THREE.Vector3(rnd(), rnd(), rnd()).normalize();

const wandLoader = new GLTFLoader();
export function createMagic(scene, { colliders, bounds, wispSpots }) {
  const P = new Particles(scene);
  const glowTex = glowTexture(), ringTex = ringTexture();
  const col = new THREE.Color();

  // ---------------- wands
  const wands = [];
  function makeWand({ wood = 0x3b2416, ringColor = 0xc9c9cf, glow = 0xffc070, model = null } = {}) {
    const wand = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.009, 0.3, 10), new THREE.MeshStandardMaterial({ color: wood, roughness: 0.45 }));
    shaft.position.y = 0.15; shaft.castShadow = true; wand.add(shaft);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.09, 10), new THREE.MeshStandardMaterial({ color: 0x2a170e, roughness: 0.6 })); wand.add(grip);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.008, 12), new THREE.MeshStandardMaterial({ color: ringColor, roughness: 0.25, metalness: 1 })); ring.position.y = 0.048; wand.add(ring);
    // the carved wand model (art/props/<model>.glb) replaces the cylinders once it loads: its long axis is found, the
    // thicker end (the handle) goes to the base, and it is scaled to 0.32 m with the tip at y = 0.3
    if (model) wandLoader.loadAsync(`art/props/${model}.glb`).then(g => {
      const m = g.scene; m.updateMatrixWorld(true);
      const pts = []; m.traverse(o => { if (o.isMesh) { const p = o.geometry.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i += 7) pts.push(v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).clone()); } });
      const box = new THREE.Box3().setFromPoints(pts), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      const ax = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z', len = size[ax];
      // thickness near each end decides which end is the handle
      const ends = [0, 0], cnt = [0, 0];
      for (const p of pts) { const u = (p[ax] - box.min[ax]) / len; const k = u < 0.12 ? 0 : u > 0.88 ? 1 : -1; if (k < 0) continue; const q = p.clone().sub(c); q[ax] = 0; ends[k] += q.length(); cnt[k]++; }
      const handleAtMin = ends[0] / Math.max(1, cnt[0]) > ends[1] / Math.max(1, cnt[1]);
      const dirAxis = new THREE.Vector3(ax === 'x' ? 1 : 0, ax === 'y' ? 1 : 0, ax === 'z' ? 1 : 0).multiplyScalar(handleAtMin ? 1 : -1);
      const holder = new THREE.Group();
      m.position.sub(c); holder.add(m);
      holder.quaternion.setFromUnitVectors(dirAxis, new THREE.Vector3(0, 1, 0));
      holder.scale.setScalar(0.32 / len); holder.position.y = 0.13;   // centre of a 0.32 m wand whose base is 3 cm below the grip
      m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.material.envMapIntensity = 0.9; } });
      wand.add(holder); shaft.visible = false; grip.visible = false; ring.visible = false;
    }).catch(() => {});
    const tip = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: glow, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
    tip.position.y = 0.30; tip.scale.setScalar(0.08); wand.add(tip);
    const light = new THREE.PointLight(glow, 0, 3.5, 2); scene.add(light);
    scene.add(wand);
    const w = {
      obj: wand, tip, light, charge: 0, kind: 'flick',
      tipPos() { return new THREE.Vector3(0, 0.3, 0).applyMatrix4(wand.matrixWorld); },
      // held in the fist: grip centre + direction from character.gripFrame(); the grip sits 8 cm up the shaft
      poseGrip({ centre, dir }) {
        wand.position.copy(centre).addScaledVector(dir, -0.08);
        wand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        wand.updateMatrixWorld(true);
      },
      // base in the palm, pointing along the hand toward the middle finger, tilted toward the caster's facing
      pose(hand, middle, forward) {
        const h = hand.getWorldPosition(new THREE.Vector3()), m = middle.getWorldPosition(new THREE.Vector3());
        const dir = m.clone().sub(h).normalize().multiplyScalar(0.55).add(forward.clone().multiplyScalar(0.45)).normalize();
        wand.position.copy(h.lerp(m, 0.75)); wand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); wand.updateMatrixWorld(true);
      },
    };
    wands.push(w); return w;
  }

  // ---------------- fixed light pool
  const boltLights = [0, 1, 2, 3, 4].map(() => { const l = new THREE.PointLight(0xffc070, 0, 7, 2); scene.add(l); return l; });
  const flashes = [0, 1].map(() => { const l = new THREE.PointLight(0xffffff, 0, 12, 2); scene.add(l); return l; });
  let flashI = 0;

  const bolts = [], rings = [];
  const targets = new Set();   // { pos: () => Vector3, radius, onHit(kind, point) }
  let shake = 0, hits = 0;

  // ---------------- practice wisps
  const armillary = wandLoader.loadAsync('art/props/practice_armillary.glb').then(g => { const m = g.scene; const b = new THREE.Box3().setFromObject(m), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3()); const h = new THREE.Group(); m.position.sub(c); h.add(m); h.scale.setScalar(0.5 / Math.max(sz.x, sz.y, sz.z)); m.traverse(o => { if (o.isMesh) o.material.envMapIntensity = 1.0; }); return h; }).catch(() => null);
  const wisps = [];
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a160, roughness: 0.3, metalness: 1 });
  function addWisp(x, y, z, { size = 1, color = 0x9fe0ff, respawn = 7, needs = null } = {}) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(size);
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.012, 8, 40), brass), r2 = r1.clone(); r2.rotation.x = Math.PI / 2;
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, depthWrite: false })); core.scale.setScalar(0.35);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), new THREE.MeshBasicMaterial({ color: 0xd8f4ff }));
    g.add(r1, r2, core, orb); scene.add(g);
    // the engraved brass armillary model replaces the two plain rings (spun as a whole in update)
    armillary.then(src => { if (!src) return; const m = src.clone(true); g.add(m); w.model = m; r1.visible = false; r2.visible = false; });
    const w = { g, r1, r2, core, base: new THREE.Vector3(x, y, z), alive: true, respawn: 0, respawnTime: respawn, size, color, needs, ph: Math.random() * 10, hits: 0 };
    wisps.push(w); return w;
  }
  for (const [x, y, z] of wispSpots ?? [[-6.5, 2.0, 5.5], [6.5, 2.2, 5.5], [-1.5, 2.6, -1.5], [2.0, 1.9, -4.0], [-4.5, 2.4, -7.2], [5.0, 2.8, -7.2], [0, 3.4, 0.8]]) addWisp(x, y, z);

  function blocked(p) {
    if (p.y < 0.02 || p.y > 8.8 || p.x < bounds.x0 - 0.2 || p.x > bounds.x1 + 0.2 || p.z < bounds.z0 - 0.2 || p.z > bounds.z1 + 0.2) return true;
    for (const c of colliders) if (p.x > c.x0 && p.x < c.x1 && p.z > c.z0 && p.z < c.z1 && p.y < (c.y1 ?? 4.8)) return true;
    return false;
  }
  function flashAt(at, color, intensity) {
    const f = flashes[flashI = (flashI + 1) % flashes.length];
    f.position.copy(at); f.color.set(color); f.intensity = Math.max(f.intensity, intensity);
  }
  function ringAt(at, color, size, dur = 0.45) {
    if (api.daylight) return;   // additive rings wash out to pale discs against a bright sky
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ringTex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.position.copy(at); scene.add(m); rings.push({ m, t: 0, size, dur });
  }
  function burst(at, kind, scale = 1) {
    const S = SPELLS[kind];
    for (let i = 0; i < S.burst * scale; i++) {
      col.set(Math.random() < 0.6 ? S.core : S.glow);
      P.emit(at, randDir().multiplyScalar(1 + Math.random() * 5 * scale), col, { life: 0.4 + Math.random() * 0.9, size: 0.02 + Math.random() * 0.05, drag: 2.2, grav: -3 });
    }
    for (let i = 0; i < 24 * scale; i++) {
      col.set(S.glow);
      P.emit(at, randDir().multiplyScalar(0.4).add(new THREE.Vector3(0, 0.5, 0)), col, { life: 1.5 + Math.random() * 1.5, size: 0.03, drag: 0.8, grav: 0.25 });
    }
    ringAt(at, S.glow, S.ring * scale);
    flashAt(at, S.glow, S.flash * scale);
    shake = Math.max(shake, S.shake * scale);
  }
  function shatter(w) {
    w.alive = false; w.g.visible = false; w.respawn = w.respawnTime; hits++; w.hits++;
    for (let i = 0; i < 120 * w.size; i++) {
      col.set(i % 3 ? w.color : 0xffcf80);
      P.emit(w.g.position, randDir().multiplyScalar((2 + Math.random() * 4) * w.size), col, { life: 0.8 + Math.random() * 1.2, size: 0.03 + Math.random() * 0.04, drag: 1.2, grav: -4 });
    }
    api.onWisp?.(w);
  }

  const api = {
    P, burst, flashAt, ringAt, makeWand, addWisp, wisps, targets,
    get hits() { return hits; },
    addShake(s) { shake = Math.max(shake, s); },
    // fire a spell from a wand toward aimPoint; a light aim-assist bends toward the nearest live wisp/target within 15 deg
    fire(kind, wand, aimPoint, { assist = 15, from = null, home = null } = {}) {   // home: () => Vector3, a point the bolt steers onto
      const S = SPELLS[kind];
      from = from || wand.tipPos();
      const dir = aimPoint.clone().sub(from).normalize();
      let best = null, bestDot = Math.cos(THREE.MathUtils.degToRad(assist));
      const consider = p => { const d = p.clone().sub(from).normalize(); const dot = d.dot(dir); if (dot > bestDot) { bestDot = dot; best = d; } };
      for (const w of wisps) if (w.alive && (!w.needs || w.needs === kind)) consider(w.g.position);
      for (const t of targets) if (t.active !== false && t.assist !== false) consider(t.pos());
      if (best) dir.copy(best);
      const light = boltLights.find(l => l.intensity === 0) || boltLights[0];
      light.color.set(S.glow); light.intensity = kind === 'united' ? 14 : 4;
      const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: S.core, blending: THREE.AdditiveBlending, depthWrite: false }));
      core.scale.setScalar(S.size * 3.2); core.position.copy(from); scene.add(core);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: S.glow, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7 }));
      halo.scale.setScalar(2.8); core.add(halo);
      bolts.push({ kind, pos: from.clone(), origin: from.clone(), vel: dir.multiplyScalar(S.speed), core, light, t: 0, home });
      for (let i = 0; i < 30; i++) { col.set(S.core); P.emit(from, randDir().multiplyScalar(1.5).addScaledVector(dir, 2), col, { life: 0.25 + Math.random() * 0.3, size: 0.025, drag: 4, grav: 0 }); }
      flashAt(from, S.glow, S.flash * 0.35);
    },
    update(dt, t, camera) {
      // wand charge glow + tip sparkle
      for (const w of wands) {
        const S = SPELLS[w.kind];
        w.tip.material.color.set(S.glow); w.tip.material.opacity = 0.15 + 0.85 * w.charge;
        w.tip.scale.setScalar(0.06 + 0.22 * w.charge * (0.85 + 0.15 * Math.sin(t * 40)));
        const tip = w.tipPos();
        w.light.position.copy(tip); w.light.color.set(S.glow); w.light.intensity = 0.25 + 3.5 * w.charge;
        if (w.charge > 0.05 && Math.random() < w.charge) { col.set(S.core); P.emit(tip, randDir().multiplyScalar(0.25 + w.charge * 0.6), col, { life: 0.35, size: 0.015 + 0.02 * w.charge, drag: 3, grav: 0.3 }); }
      }
      // bolts
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i], BS = SPELLS[b.kind];
        b.t += dt;
        const prev = b.pos.clone();
        if (b.home) { const want = b.home().sub(b.pos).normalize().multiplyScalar(b.vel.length()); b.vel.lerp(want, 1 - Math.exp(-dt * 10)); }   // a homing spell can't miss a moving target
        b.pos.addScaledVector(b.vel, dt);
        b.core.position.copy(b.pos); b.light.position.copy(b.pos);
        b.core.material.rotation += dt * 8;
        const seg = b.pos.clone().sub(prev), steps = Math.ceil(seg.length() / 0.05);
        for (let k = 0; k < steps; k++) {
          const p = prev.clone().addScaledVector(seg, k / steps);
          col.set(k % 2 ? BS.core : BS.glow);
          P.emit(p, randDir().multiplyScalar(b.kind === 'united' ? 0.6 : 0.15), col, { life: 0.12 + 0.28 * (BS.trail / 4) * Math.random(), size: BS.size * (0.35 + Math.random() * 0.4), drag: 3, grav: 0 });
          if (b.kind === 'united') {   // braided gold + green helix around the core
            const ang = (b.t * 30 + k * 0.6), r = 0.22, side = new THREE.Vector3(Math.cos(ang) * r, Math.sin(ang) * r, 0);
            col.set(0x39d98a); P.emit(p.clone().add(side), new THREE.Vector3(), col, { life: 0.5, size: 0.09, drag: 2, grav: 0 });
            col.set(0xffc040); P.emit(p.clone().sub(side), new THREE.Vector3(), col, { life: 0.5, size: 0.09, drag: 2, grav: 0 });
          }
        }
        let hitW = null, hitT = null;
        for (const w of wisps) if (w.alive && w.g.position.distanceTo(b.pos) < (0.3 * w.size) + BS.size) { hitW = w; break; }
        if (!hitW) for (const tg of targets) if (tg.active !== false && (tg.hitTest ? tg.hitTest(b.pos, BS.size) : tg.pos().distanceTo(b.pos) < tg.radius + BS.size)) { hitT = tg; break; }
        if (hitW || hitT || blocked(b.pos) || b.t > 3) {
          const at = hitW ? hitW.g.position.clone() : hitT ? b.pos.clone() : prev;
          burst(at, b.kind, hitW || hitT ? 1.2 : 1);
          if (hitW) { if (!hitW.needs || hitW.needs === b.kind) shatter(hitW); else api.onWrongSpell?.(hitW, b.kind); }
          if (hitT) hitT.onHit(b.kind, at, b.origin);
          scene.remove(b.core); b.core.material.dispose(); b.light.intensity = 0;
          bolts.splice(i, 1);
        }
      }
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i]; r.t += dt;
        const k = r.t / r.dur;
        r.m.quaternion.copy(camera.quaternion);
        r.m.scale.setScalar(0.1 + r.size * (1 - Math.pow(1 - Math.min(1, k), 3)));
        r.m.material.opacity = Math.max(0, 1 - k);
        if (k >= 1) { scene.remove(r.m); r.m.material.dispose(); rings.splice(i, 1); }
      }
      for (const f of flashes) f.intensity *= Math.exp(-dt * 9);
      for (const w of wisps) {
        if (!w.alive) {
          if (w.respawnTime > 0 && (w.respawn -= dt) <= 0) {
            w.alive = true; w.g.visible = true;
            for (let i = 0; i < 40; i++) { col.set(w.color); P.emit(w.base, randDir().multiplyScalar(0.6), col, { life: 0.8, size: 0.03, drag: 2, grav: 0 }); }
          }
          continue;
        }
        w.g.position.set(w.base.x, w.base.y + Math.sin(t * 1.3 + w.ph) * 0.12, w.base.z);
        w.r1.rotation.y += dt * 1.2; w.r2.rotation.z += dt * 0.9; if (w.model) { w.model.rotation.y += dt * 0.9; w.model.rotation.x = Math.sin(t * 0.7 + w.ph) * 0.3; }
        w.core.material.opacity = 0.65 + 0.35 * Math.sin(t * 3 + w.ph);
      }
      P.update(dt);
      shake *= Math.exp(-dt * 6);
      return shake;
    },
  };
  return api;
}
