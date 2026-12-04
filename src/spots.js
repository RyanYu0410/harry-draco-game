// Things to do around a level: walk up to one and press E. Harry does it with its own motion (motion/clips_v6.csv:
// browse_shelf, look_window, read_book, sitting); if Draco is near, the two talk about it, otherwise Harry says his
// own line. Reading puts an open book in his hands. Optionally Draco wanders off to one of them herself when Harry
// has been standing about. Used by every story (story.js).
//   const spots = createSpots(g, SPOTS, { lines, ambient: true, ok: () => bool })
//   spots.prompt(dt) -> '<b>E</b> label' or ''   (call every frame; also runs the current action)
//   spots.use() -> true if Harry started one       (from the story's E handler)
//   spots.busy                                      (true while Harry is doing one: the story keeps him locked)
// A spot: { at: Vector3 (feet), face: yaw, label, clip, from, to, sit?, book?, solo: [[who, text, secs]], both: [...] }
import * as THREE from 'three';

function makeBook() {
  const g = new THREE.Group(), cover = new THREE.MeshStandardMaterial({ color: 0x5a2a20, roughness: 0.6 });
  const paper = new THREE.MeshStandardMaterial({ color: 0xece0c6, roughness: 0.9 });
  for (const s of [-1, 1]) {
    const half = new THREE.Group(); half.rotation.z = s * 0.2;
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.007, 0.19), cover); c.position.x = s * 0.067;
    const pg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.016, 0.178), paper); pg.position.set(s * 0.064, 0.01, 0);
    half.add(c, pg); g.add(half);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.matrixAutoUpdate = false; return g;
}

export function createSpots(g, list, { lines, ambient = false, ok = () => true } = {}) {
  const { harry, draco, dracoAI } = g;
  const hp = () => harry.root.position, dp = () => draco.root.position;
  let doing = null, idleT = 0, dAmb = null, book = null;
  const nearest = () => list.find(s => s.at.distanceTo(hp()) < (s.reach ?? 1.3)) ?? null;
  function poseBook() {
    const lh = harry.bone('LeftHand'), rh = harry.bone('RightHand'), hd = harry.bone('Head'); if (!lh || !rh || !hd) return;
    const a = lh.getWorldPosition(new THREE.Vector3()), b = rh.getWorldPosition(new THREE.Vector3()), h = hd.getWorldPosition(new THREE.Vector3());
    const mid = a.clone().add(b).multiplyScalar(0.5), ry = harry.root.rotation.y, across = new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry));
    const toFace = h.sub(mid).normalize(), up = toFace.clone().addScaledVector(across, -toFace.dot(across)).normalize();
    book.matrix.makeBasis(across, up, new THREE.Vector3().crossVectors(across, up)).setPosition(mid.addScaledVector(up, 0.03));
    book.matrixWorldNeedsUpdate = true;
  }
  return {
    get busy() { return !!doing; },
    get seated() { return !!doing?.sp.sit; },   // (main.js skips Harry's collision while he's in a seat)
    use() {
      const sp = doing ? null : nearest(); if (!sp || !ok()) return false;
      doing = { sp, t: 0 };
      if (sp.sit) harry.root.position.copy(sp.at); else harry.root.position.lerp(sp.at, 0.7);   // a seat is exact
      harry.root.rotation.y = sp.face;
      if (sp.sit) harry.gesture(['sit_down_a', 'sit_talk_a'], { from: 0.2, hold: true });
      else harry.gesture(sp.clip, { from: sp.from ?? 0, to: sp.to, loop: !!sp.loop });
      if (sp.book) { book ??= makeBook(); g.scene.add(book); book.visible = true; }
      const both = sp.both && dp().distanceTo(hp()) < 5 && Math.abs(dp().y - hp().y) < 0.5;
      lines(both ? sp.both : sp.solo);
      return true;
    },
    prompt(dt) {
      if (doing) {
        doing.t += dt;
        const sp = doing.sp, len = sp.sit || sp.loop ? Infinity : (sp.to - (sp.from ?? 0));
        const moving = ['KeyW', 'KeyA', 'KeyS', 'KeyD'].some(k => g.keyDown?.(k));
        if (book?.visible) poseBook();
        if (doing.t > len || ((sp.sit || sp.loop) && doing.t > 1.2 && moving)) {
          if (sp.sit || sp.loop) harry.release();
          if (book) book.visible = false;
          doing = null;
        }
        return '';
      }
      if (!ok()) { idleT = 0; return ''; }
      // Draco's own little things while Harry stands about (only where the story lets her roam: dracoAI 'follow')
      if (ambient) {
        idleT = harry.speed < 0.05 ? idleT + dt : 0;
        if (!dAmb && idleT > 7 && dracoAI.mode === 'follow' && Math.random() < dt * 0.3) {
          const opts = list.filter(x => !x.sit && !x.book && x.at.y < 0.3 && x.at.distanceTo(hp()) > 2);
          const pick = opts[Math.floor(Math.random() * opts.length)];
          if (pick) { dAmb = { sp: pick, t: 0, stage: 'go' }; dracoAI.mode = 'goto'; dracoAI.goal.copy(pick.at); }
        }
        if (dAmb) {
          const a = dAmb; a.t += dt;
          if (a.stage === 'go' && (dp().distanceTo(a.sp.at) < 0.5 || (dracoAI.arrived && a.t > 1))) { a.stage = 'do'; a.t = 0; dracoAI.mode = 'hold'; draco.root.rotation.y = a.sp.face; draco.gesture(a.sp.clip, { from: a.sp.from ?? 0, to: a.sp.to }); }
          else if ((a.stage === 'do' && a.t > a.sp.to - (a.sp.from ?? 0)) || (a.stage === 'go' && (a.t > 15 || harry.speed > 0.5))) { dAmb = null; dracoAI.mode = 'follow'; }
        }
      }
      const sp = nearest();
      return sp ? `<b>E</b> ${sp.label}` : '';
    },
    // the story takes Draco back (a scene starts): drop whatever she was doing on her own
    reset() { if (dAmb) { dAmb = null; } },
  };
}
