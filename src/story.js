// ------------------------------------------------------------------ opening: the school cloister at sunset
// A short establishing shot, then you walk the cloister; Draco waits by the fountain. Walking up to her (or E)
// plays the conversation as a cinematic, then it fades to the library.
export function createSchoolStory(g) {
  const { ui, harry, draco, dracoAI } = g;
  const S = { inFight: false, locked: true };
  const dist = () => harry.root.position.distanceTo(draco.root.position);
  let ch = 'intro', talked = false, wandsOut = false, spotLock = false;
  const lines = arr => { let tt = 0; for (const [w, x, secs = 2.8] of arr) { setTimeout(() => ui.say(w, x, secs), tt * 1000); tt += secs + 0.3; } };
  // things to do in the cloister before you find Draco (spots.js): look into the fountain, sit on a bench
  const spots = createSpots(g, [
    { at: new THREE.Vector3(0, 0, 2.75), face: Math.PI, label: 'Look', clip: 'look_window', from: 0.5, to: 5.5,
      solo: [['Harry', 'Still no toad in there. Good.', 2.4]] },
    { at: new THREE.Vector3(-4.2, 0, 13.36), face: Math.PI, label: 'Sit', sit: true, reach: 1.5,
      solo: [['Harry', 'Five minutes before she finds me.', 2.6]] },
  ], { lines, ok: () => ch === 'roam' && !g.cinema.active });
  Object.defineProperty(S, 'spotSeat', { get: () => spots.seated });
  function talk() {
    if (talked) return; talked = true; ch = 'talk'; S.locked = true;
    if (wandsOut) { wandsOut = false; g.setWands(false); }   // away for the conversation (they were out if you cast while roaming)
    g.hc && (g.hc.t = -1);
    ui.objective(''); ui.prompt(''); ui.mark(null);
    dracoAI.mode = 'goto';
    dracoAI.goal.copy(harry.root.position).add(draco.root.position.clone().sub(harry.root.position).setY(0).setLength(1.3));
    g.cinema.play([
        { shot: 'two', on: 'Draco', wait: () => dist() < 1.8, max: 4 },
        { who: 'Draco', text: 'Potter.', face: 'smirk', secs: 1.8, shot: 'ots' },
        { who: 'Harry', text: 'Malfoy.', secs: 1.6, shot: 'ots' },
        { who: 'Draco', text: 'Heard about Charms.', face: 'smirk', react: 'worried', secs: 2.6 },
        { who: 'Harry', text: 'Everyone\'s heard about Charms.', face: 'frown', secs: 2.8, gesture: 'talk_hands' },
        { who: 'Draco', text: 'You set a desk on fire, Potter.', face: 'smirk', secs: 2.4, shot: 'close' },
        { who: 'Harry', text: 'It was a small fire.', face: 'smile', secs: 2.4, shot: 'close' },
        { who: 'Draco', text: 'It was a large desk.', face: 'smirk', react: 'smile', secs: 2.6, gesture: 'arms_folded', shot: 'two' },
        { who: 'Draco', text: 'Look. Your wand work\'s a mess. All wrist, no... thought.', face: 'soft', react: 'surprised', secs: 3.6, gesture: 'talk_hands', shot: 'close' },
        { who: 'Harry', text: 'Is this you offering to help?', face: 'surprised', secs: 2.4, shot: 'ots' },
        { who: 'Draco', text: 'Library. Midnight. Don\'t make me wait.', face: 'smirk', react: 'surprised', secs: 3.2, shot: 'close' },
        { secs: 3.4, shot: 'wide', on: 'Harry', action: () => { dracoAI.goal.set(-9, 0, 12.5); } },
        { who: 'Harry', text: '...I\'m definitely going to be late.', face: 'smile', secs: 2.8, shot: 'close' },
        { secs: 2.2, action: () => g.fadeTo(1, 2.0), shot: 'two' },
      ]).then(() => { location.search = '?level=library'; });
  }
  return Object.assign(S, {
    start() {
      g.setWands(false); ui.objective(''); g.fade(1);
      harry.root.rotation.y = Math.PI * 0.85;
      dracoAI.mode = 'hold';
      draco.root.position.set(2.8, 0, -2.9); draco.root.rotation.y = -Math.PI * 0.75;
      // establishing shot, then hand control to the player
      g.cinema.play([
        { secs: 3.2, shot: 'crane', on: 'Harry', action: () => g.fadeTo(0, 2.5) },
      ]).then(() => {
        ch = 'roam'; S.locked = false;
        ui.objective('Find Draco'); ui.mark(() => draco.root.position.clone().setY(2.05));
      });
    },
    // free casting while you roam the cloister (the wands come out with the first spell): the students can be hit
    canCast() { return ch === 'roam'; },
    onCast() { if (!wandsOut) { wandsOut = true; g.setWands(true); } },
    onUnite() {}, onKnocked() {}, onRecovered() {},
    onTalk() { if (ch === 'roam' && dist() < 3) { if (spots.busy) { harry.release(); } talk(); return; } spots.use(); },
    scoreText() { return ''; },
    update(dt) {
      const sp = spots.prompt(dt ?? 1 / 60);
      if (spots.busy) { S.locked = true; spotLock = true; } else if (spotLock) { S.locked = false; spotLock = false; }
      if (ch !== 'roam') return;
      const d = dist();
      ui.prompt(d < 3 ? '<b>E</b> Talk' : sp);
      if (d < 1.9) talk();
    },
  });
}

// ------------------------------------------------------------------ epilogue: the cottage, years later
// An ordinary morning, no magic: the wands stay on the windowsill. tea (carry two mugs out) -> garden (talk) ->
// water (Harry waters the three beds by the wall, Draco the other three) -> bench (sit together, last talk) -> end.
export function createCottageStory(g) {
  const { ui, lib, magic, harry, draco, dracoAI } = g;
  let ch = 'wake', t = 0, queue = [], qT = 0, looked = false;
  const S = { inFight: false, locked: false, seatH: false, seatD: false };   // seated characters skip collision and turning
  function lines(arr) { queue = arr.slice(); qT = 0; }
  function stepQueue(dt) {
    if (!queue.length) return; qT -= dt; if (qT > 0) return;
    const [who, text, secs = 3.2, gesture] = queue.shift();
    qT = ui.say(who, text, secs); if (gesture) (who === 'Draco' ? draco : harry).gesture(gesture);
  }
  const near = (a, b, d) => a.distanceTo(b) < d;
  const hp = () => harry.root.position, dp = () => draco.root.position;

  // ---- the house is lived in: things to do between the jobs. Walk up to one and press E; Harry does it with its
  // own motion (motion/clips_v6.csv), and if Draco is near they talk about it. When Harry stands about, Draco wanders
  // off to one of them herself.
  const V3 = (x, z) => new THREE.Vector3(x, 0, z);
  const armFront = new THREE.Vector3(0.67, 0, 0.74);   // the way the armchair's seat faces (measured in game)
  const SPOTS = [
    { id: 'books', at: V3(-3.5, 1.6), face: -Math.PI / 2, label: 'Browse', clip: 'browse_shelf', from: 0.2, to: 4.8,
      solo: [['Harry', 'Half of these are hers. The other half are also hers.', 3.2]],
      both: [['Draco', 'That\'s my book. Don\'t lose my page.', 2.6], ['Harry', 'You\'ve read it four times.', 2.4], ['Draco', 'And I\'ll read it five.', 2.2]] },
    { id: 'window', at: V3(1.9, 3.3), face: 0, label: 'Look out', clip: 'look_window', from: 0.5, to: 6.5,
      solo: [['Harry', 'Mist\'s lifting off the fields.', 2.6]],
      both: [['Harry', 'Mist\'s lifting off the fields.', 2.4], ['Draco', 'Told you. Sun by ten.', 2.2]] },
    { id: 'armchair', at: V3(2.4, -2.2).addScaledVector(armFront, 0.12), reach: 1.6, face: Math.atan2(armFront.x, armFront.z), label: 'Sit', sit: true,
      solo: [['Harry', 'Five minutes.', 1.8]],
      both: [['Harry', 'Five minutes.', 1.8], ['Draco', 'You said that yesterday. And the day before.', 2.8]] },
  ];
  let pushed = false, spotLock = false;
  const spots = createSpots(g, SPOTS, { lines, ambient: true, ok: () => !S.locked && !g.cinema.active && !watering && !queue.length });
  Object.defineProperty(S, 'spotSeat', { get: () => spots.seated });
  // the door: whoever walks up to it puts a hand out to push it as it swings
  function updateDoor() {
    const dm = lib.door?.mid; if (!dm) return;
    const d = Math.hypot(hp().x - dm.x, hp().z - dm.z);
    if (d < 1.9 && d > 0.9 && harry.speed > 0.4 && !harry.busy && !pushed) {
      const to = dm.clone().sub(hp()).setY(0).normalize(), f = new THREE.Vector3(Math.sin(harry.root.rotation.y), 0, Math.cos(harry.root.rotation.y));
      if (to.dot(f) > 0.6) { pushed = true; harry.gesture('door_push', { from: 0.7, to: 1.9, rate: 1.25 }); }
    }
    if (d > 3) pushed = false;
  }

  // ---- things held in the hands: follow the hand bone, kept upright, turned with the body (tilted when pouring)
  const held = [];   // { ch, obj, side, pour }
  // A held thing sits in the closed hand (character.gripFrame): a mug by its handle at the side of the fist, the
  // watering can hanging from its top handle and pivoting about it when poured. The arm layer gives the pose:
  // mugs 'carry' (forearms forward), the can 'hang' at the side and 'pour' out in front over a bed.
  async function hold(ch, name, h, side = 'Right') {
    let obj = await lib.handProp(name, h); if (!obj) return null;
    obj.rotation.set(0, 0, 0); obj.position.set(0, 0, 0); obj.updateMatrixWorld(true);
    if (name === 'watering_can') {
      // turn the model so its spout (the vertex farthest out from the can's vertical axis) faces +Z, inside a wrapper,
      // so "forward" and the pour tilt about X send the water where the character faces
      const b0 = new THREE.Box3().setFromObject(obj), cx = (b0.min.x + b0.max.x) / 2, cz = (b0.min.z + b0.max.z) / 2;
      let far = null, fd = 0; const v = new THREE.Vector3();
      obj.traverse(o => { if (!o.isMesh) return; const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i += 5) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); const d = Math.hypot(v.x - cx, v.z - cz); if (d > fd) { fd = d; far = v.clone(); } } });
      const wrap = new THREE.Group(); wrap.add(obj);
      if (far) obj.rotation.y = -Math.atan2(far.x - cx, far.z - cz);
      obj.position.set(0, 0, 0); obj = wrap; obj.updateMatrixWorld(true);
    }
    let handle = 0;
    if (name === 'cottage_mug') {
      // find the handle (the vertices farthest from the cup's vertical axis, around mid height) and turn the mug in a
      // wrapper so the handle points back toward the body (local -Z) with the cup out in front of the fist, and
      // the handle grip at the wrapper's origin
      const b0 = new THREE.Box3().setFromObject(obj), cx = (b0.min.x + b0.max.x) / 2, cz = (b0.min.z + b0.max.z) / 2, h0 = b0.max.y - b0.min.y;
      let far = null, fd = 0; const v = new THREE.Vector3();
      obj.traverse(o => { if (!o.isMesh) return; const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i += 3) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); if (v.y < b0.min.y + h0 * 0.25 || v.y > b0.max.y - h0 * 0.2) continue; const d = Math.hypot(v.x - cx, v.z - cz); if (d > fd) { fd = d; far = v.clone(); } } });
      const inner = new THREE.Group(); inner.add(obj);
      const want = Math.PI / 2;   // handle along -Z: back toward the body, the cup out in front of the fist
      if (far) inner.rotation.y = want - Math.atan2(-(far.z - cz), far.x - cx);
      inner.updateMatrixWorld(true);
      const hw = far ? far.clone().applyMatrix4(new THREE.Matrix4().makeRotationY(inner.rotation.y)) : new THREE.Vector3();
      const wrap = new THREE.Group(); wrap.add(inner); inner.position.set(-hw.x, 0, -hw.z);   // handle grip at the wrapper origin
      obj = wrap; obj.updateMatrixWorld(true); handle = fd;
    }
    const box = new THREE.Box3().setFromObject(obj);
    g.scene.add(obj); const it = { ch, obj, side, pour: 0, name, box, can: name === 'watering_can', handle }; held.push(it);
    const mode = it.can ? 'hang' : 'carry';
    if (ch.armMode(side) !== 'reach') ch.arm(side, mode);   // (a reach in progress goes on to carry by itself)
    return it;
  }
  function drop(it) { if (!it) return; it.obj.parent?.remove(it.obj); held.splice(held.indexOf(it), 1); it.ch.arm(it.side, null); }
  const tmpE = new THREE.Euler(0, 0, 0, 'YXZ');
  function updateHeld(dt) {
    for (const it of held) {
      if (!it.ch.bone(it.side + 'Hand')) continue;
      const c = it.ch.gripFrame(it.side).centre;
      const yaw = it.ch.root.rotation.y, fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      it.pourT = (it.pourT ?? 0) + (it.pour - (it.pourT ?? 0)) * (1 - Math.exp(-dt * 4));
      tmpE.set(it.pourT * 0.75, yaw, 0); it.obj.rotation.copy(tmpE);
      if (it.can) {
        // the handle (top of the can) is in the fist: hang the can below it and tip it forward about the handle
        const off = new THREE.Vector3(0, -(it.box.max.y - it.box.min.y) * 0.9, 0).applyEuler(tmpE);
        it.obj.position.copy(c).add(off);
      } else {
        // a mug: its handle in the fist (the wrapper's origin), the cup out in front, upright
        it.obj.position.copy(c).add(new THREE.Vector3(0, -0.05, 0));
      }
    }
  }
  // water from a can's spout onto a bed: small, solid (not glowing) droplets
  function pourFx(it, bed) {
    const yaw = it.ch.root.rotation.y, fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const sp = new THREE.Vector3(0, (it.box.max.y - it.box.min.y) * 0.55, it.box.max.z * 0.95).applyEuler(new THREE.Euler(it.pourT * 0.75, yaw, 0, 'YXZ'));
    const spout = it.obj.position.clone().add(sp);
    const col = new THREE.Color(0xbfd8e8);
    for (let i = 0; i < 6; i++) magic.P.emit(spout, fwd.clone().multiplyScalar(0.8 + Math.random() * 0.4).add(new THREE.Vector3((Math.random() - 0.5) * 0.4, -0.2, (Math.random() - 0.5) * 0.4)), col, { life: 0.6, size: 0.012 + Math.random() * 0.01, drag: 0.4, grav: -9, ink: true });
  }

  const harryBeds = () => lib.beds.filter((b, i) => i >= 3), dracoBeds = () => lib.beds.filter((b, i) => i < 3);
  let hCan = null, dCan = null, mugH = null, mugD = null, watering = null, dracoTask = null;

  const ENTER = {
    wake() {
      dracoAI.mode = 'hold'; g.setWands(false); g.fade(1);
      draco.root.position.copy(dracoBeds()[1].pos).add(new THREE.Vector3(0.9, 0, 0.6));
      ui.objective('Make the tea'); ui.mark(() => (lib.mugs[0]?.position ?? lib.sillPos).clone().setY(1.15));
      hold(draco, 'watering_can', 0.42).then(it => { dCan = it; });
      setTimeout(() => lines([['Draco', '(from the garden) Harry? Tea\'s on the table. Bring it out, would you? It\'s gorgeous out here.', 4.6]]), 3000);
    },
    out() {
      ui.objective('Tea for Draco'); ui.mark(() => draco.root.position.clone().setY(2.0));
      lines([['Harry', 'Coming!', 1.6]]);
    },
    talk() {
      ui.objective(''); S.locked = true; dracoAI.mode = 'hold';
      g.cinema.play([
        { who: 'Draco', text: 'Oh, you\'re a lifesaver.', face: 'smile', secs: 2.2, shot: 'two', action: () => { drop(mugD); drop(dCan); dCan = null; hold(draco, 'cottage_mug', 0.11, 'Left').then(it => mugD = it); setTimeout(() => draco.gesture('drink_tea', { from: 0.4, to: 4.4 }), 1400); } },   // (she sets the can down to take the tea)
        { who: 'Harry', text: 'You\'ve been up since six, haven\'t you?', face: 'smile', secs: 2.8, shot: 'ots' },
        { who: 'Draco', text: 'Half five. The roses don\'t water themselves.', face: 'smirk', react: 'smile', secs: 3.2, gesture: 'talk_hands' },
        { who: 'Harry', text: 'They might. If you asked them nicely.', face: 'smirk', secs: 2.8, shot: 'close' },
        { who: 'Draco', text: 'Don\'t start. We agreed. No wands before breakfast.', face: 'smile', react: 'smile', secs: 3.4, gesture: 'laugh', shot: 'close' },
        { who: 'Harry', text: 'You agreed.', face: 'smile', secs: 1.8, shot: 'ots' },
        { who: 'Draco', text: 'And I was right. Can\'s by the door. You take the three by the wall, I\'ll finish these.', face: 'soft', secs: 4.2, gesture: 'point', shot: 'two' },
      ]).then(() => { S.locked = false; go('water'); });
    },
    water() {
      ui.objective('Get the watering can'); ui.mark(lib.canSpot.clone().setY(0.8));
      // the mugs go on the bench for later
      drop(mugH); drop(mugD); mugH = mugD = null;
      if (!dCan) hold(draco, 'watering_can', 0.42).then(it => { dCan = it; });   // she picks her can back up
      dracoTask = { i: 0, t: 0 };
    },
    bench() {
      ui.objective('Sit with Draco'); ui.mark(lib.bench.pos.clone().setY(1.2));
      drop(hCan); drop(dCan); hCan = dCan = null;
      lines([['Draco', 'That\'s the lot. Come and sit, before your tea\'s stone cold.', 3.4]]);
      const seat = lib.bench.pos.clone().add(new THREE.Vector3(0.38, 0, -0.18));
      dracoAI.mode = 'goto'; dracoAI.goal.copy(seat);
      dracoTask = { sit: seat };
    },
    final() {
      ui.objective(''); S.locked = true; S.seatH = true;
      // Harry sat down first: Draco takes her seat now instead of walking over during the scene
      if (dracoTask?.sit && !dracoTask.seated) {
        dracoTask.seated = true; dracoAI.mode = 'hold'; S.seatD = true;
        draco.root.position.copy(dracoTask.sit); draco.root.rotation.y = lib.bench.rotY;
        draco.gesture('sit_talk_a', { hold: true, loop: true });
      }
      const seatH = lib.bench.pos.clone().add(new THREE.Vector3(-0.38, 0, -0.18));
      harry.root.position.copy(seatH); harry.root.rotation.y = lib.bench.rotY;
      harry.gesture('sit_down_a', { hold: true });
      setTimeout(() => harry.gesture('sit_talk_a', { hold: true, loop: true }), 3200);
      g.cinema.play([
        { secs: 3.0, shot: 'two', on: 'Harry' },
        { who: 'Draco', text: 'Listen.', face: 'soft', secs: 2.0, shot: 'close' },
        { who: 'Harry', text: 'I don\'t hear anything.', secs: 2.2, shot: 'ots' },
        { who: 'Draco', text: 'Exactly. No wyrms. No exams. Nobody shouting my name down a corridor.', face: 'smile', react: 'smile', secs: 4.4, shot: 'two' },
        { who: 'Harry', text: 'Just me. Late with the tea.', face: 'smirk', secs: 2.4, shot: 'close' },
        { who: 'Draco', text: 'Just you.', face: 'tender', react: 'tender', secs: 2.6, shot: 'close' },
        { who: 'Harry', text: 'Same time tomorrow?', face: 'tender', secs: 2.2, shot: 'ots' },
        { who: 'Draco', text: 'Every day, Harry.', face: 'tender', react: 'tender', secs: 3.0, shot: 'two' },
        { secs: 3.4, shot: 'crane', on: 'Harry', action: () => g.fade(0) },
      ]).then(() => { g.fade(0.85); go('end'); });
    },
    end() {
      S.locked = true;
      ui.card(`<p>No more spells to learn. A garden to water, tea going cold, and every morning, the two of them.</p>
        <div class="end">THE END</div><div class="small">press <b>R</b> to play again from the beginning</div>`);
      addEventListener('keydown', e => { if (e.code === 'KeyR') location.search = ''; });
    },
  };
  function go(name) { ch = name; t = 0; console.info('[cottage]', name); ENTER[name]?.(); }

  const nextHarryBed = () => harryBeds().filter(b => !b.watered).sort((a, b) => a.pos.distanceTo(hp()) - b.pos.distanceTo(hp()))[0];
  return Object.assign(S, {
    start() { go('wake'); },
    go,   // dev: __game.story.go('final')
    canCast() { return false; },
    onCast() {}, onUnite() {}, onKnocked() {}, onRecovered() {},
    onTalk() {
      if (ch === 'wake' && near(hp(), lib.sillPos, 1.5) && !looked) {
        looked = true; lines([['Harry', '(the two old wands on the sill) ...Haven\'t touched these in years.', 3.4]]); return;
      }
      if (ch === 'wake' && near(hp(), lib.mugs[0]?.position ?? lib.sillPos, 1.6)) {
        // reach for the two mugs (the nearer one with the right hand), lift them as the hands close, then carry them
        const ms = lib.mugs.slice(0, 2), yaw = harry.root.rotation.y, rgt = new THREE.Vector3(-Math.cos(yaw), 0, Math.sin(yaw));
        const byR = ms.slice().sort((a, b) => b.position.clone().sub(hp()).dot(rgt) - a.position.clone().sub(hp()).dot(rgt));
        const top = m => m.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.07, 0));
        if (byR[0]) harry.reach('Right', top(byR[0]), 0.55, 'carry');
        if (byR[1]) harry.reach('Left', top(byR[1] ?? byR[0]), 0.55, 'carry');
        S.locked = true;
        setTimeout(() => {
          for (const m of lib.mugs) m.visible = false;
          hold(harry, 'cottage_mug', 0.11, 'Right').then(it => mugH = it); hold(harry, 'cottage_mug', 0.11, 'Left').then(it => mugD = it);
          S.locked = false; go('out');
        }, 480);
        return;
      }
      if (ch === 'water' && !hCan && near(hp(), lib.canSpot, 1.6)) {
        if (lib.canProp) lib.canProp.visible = false;
        hold(harry, 'watering_can', 0.42).then(it => { hCan = it; });
        ui.objective('Water the flowers &nbsp;0 / 3'); ui.mark(() => nextHarryBed()?.pos.clone().setY(1.0) ?? null); return;
      }
      const bed = nextHarryBed();
      if (ch === 'water' && hCan && !watering && bed && near(hp(), bed.pos, 1.5)) {
        const d = bed.pos.clone().sub(hp()).setY(0).normalize(); harry.root.rotation.y = Math.atan2(d.x, d.z);
        harry.arm('Right', 'pour'); S.locked = true;   // arm out over the bed, can tipped about its handle (no clip)
        watering = { bed, t: 0 }; return;
      }
      if (ch === 'bench' && near(hp(), lib.bench.pos, 1.8)) { go('final'); return; }
      spots.use();
    },
    scoreText() { return ''; },
    update(dt) {
      t += dt; stepQueue(dt); updateHeld(dt);
      if (ch === 'wake') g.fade(Math.max(0, 1 - t / 2.5));
      // prompts
      let p = '';
      if (ch === 'wake') p = near(hp(), lib.sillPos, 1.5) && !looked ? '<b>E</b> Look' : near(hp(), lib.mugs[0]?.position ?? lib.sillPos, 1.6) ? '<b>E</b> Take' : '';
      if (ch === 'water' && !hCan && near(hp(), lib.canSpot, 1.6)) p = '<b>E</b> Take';
      if (ch === 'water' && hCan && !watering && nextHarryBed() && near(hp(), nextHarryBed().pos, 1.5)) p = '<b>E</b> Water';
      if (ch === 'bench' && near(hp(), lib.bench.pos, 1.8)) p = '<b>E</b> Sit';
      const sp = spots.prompt(dt);
      if (spots.busy) { S.locked = true; spotLock = true; } else if (spotLock) { S.locked = false; spotLock = false; }
      if (!p) p = sp;
      updateDoor();
      ui.prompt(p);
      if (ch === 'out' && near(hp(), dp(), 2.4)) go('talk');
      // Harry watering
      if (watering) {
        watering.t += dt; if (hCan) hCan.pour = watering.t > 0.6 && watering.t < 3.4 ? 1 : 0;
        if (hCan && watering.t > 0.7 && watering.t < 3.4) pourFx(hCan, watering.bed);
        if (watering.t > 1.5) watering.bed.watered = true;
        if (watering.t > 3.8) {
          watering = null; S.locked = false; if (hCan) harry.arm('Right', 'hang');
          const n = harryBeds().filter(b => b.watered).length;
          ui.objective(`Water the flowers &nbsp;${n} / 3`);
          const q = { 1: [['Draco', 'The soil, not the leaves.', 2.2]], 2: [['Harry', 'Since when do you know about soil?', 2.4], ['Draco', 'Since you drowned the tomatoes.', 2.4, 'laugh']], 3: [['Harry', 'That\'s mine done.', 1.8]] }[n];
          if (q) lines(q);
        }
      }
      // Draco works through her three beds: walk over, water, next
      if (ch === 'water' && dracoTask && dracoTask.i < 3) {
        const bed = dracoBeds()[dracoTask.i];
        const spot = bed.pos.clone().add(lib.gardenCentre.clone().sub(bed.pos).setY(0).normalize().multiplyScalar(0.95));
        if (!dracoTask.pouring) {
          dracoAI.mode = 'goto'; dracoAI.goal.copy(spot);
          if (near(dp(), spot, 0.45) || (dracoAI.arrived && near(dp(), spot, 1.2))) { dracoTask.pouring = true; dracoTask.t = 0; dracoAI.mode = 'hold'; const d = bed.pos.clone().sub(dp()).setY(0).normalize(); draco.root.rotation.y = Math.atan2(d.x, d.z); draco.arm('Right', 'pour'); }
        } else {
          dracoTask.t += dt; if (dCan) dCan.pour = dracoTask.t > 0.6 && dracoTask.t < 3.6 ? 1 : 0;
          if (dCan && dracoTask.t > 0.7 && dracoTask.t < 3.6) pourFx(dCan, bed);
          if (dracoTask.t > 1.6) bed.watered = true;
          if (dracoTask.t > 4.4) { dracoTask.i++; dracoTask.pouring = false; if (dCan) draco.arm('Right', 'hang'); }
        }
      }
      if (ch === 'water' && lib.beds.every(b => b.watered) && !watering) go('bench');
      // Draco sits down once she reaches the bench
      if (ch === 'bench' && dracoTask?.sit && !dracoTask.seated && (near(dp(), dracoTask.sit, 0.5) || (dracoAI.arrived && near(dp(), dracoTask.sit, 1.3)))) {
        dracoTask.seated = true; dracoAI.mode = 'hold'; S.seatD = true;
        draco.root.position.copy(dracoTask.sit); draco.root.rotation.y = lib.bench.rotY;
        draco.gesture('sit_down_a', { hold: true }); setTimeout(() => draco.gesture('sit_talk_a', { hold: true, loop: true }), 3200);
      }
    },
  });
}

// Chapter flow for the Night Library: intro -> demo -> practice (3 flick wisps) -> strong (great ring) -> praise ->
// rumble -> fight (shadow wyrm) -> finale (united spell, Q) -> dawn -> end card. All dialogue is original.
import * as THREE from 'three';
import { createSpots } from './spots.js';
import { SPELLS } from './magic.js';

export function createStory(g) {
  const { ui, lib, magic, wyrm, harry, draco, hc, dc, startCast, dracoAI } = g;
  let ch = 'intro', t = 0, queue = [], qT = 0, practiceHits = 0, bigRing = null, centerWisp = magic.wisps[magic.wisps.length - 1];
  let calloutCool = 0, united = false, talkIdx = 0;
  const S = { inFight: false, locked: false };

  // a dialogue queue: [who, text, seconds, gesture?]
  function lines(arr) { queue = arr.slice(); qT = 0; }
  function stepQueue(dt) {
    if (!queue.length) return;
    qT -= dt;
    if (qT > 0) return;
    const [who, text, secs = 3.4, gesture] = queue.shift();
    qT = ui.say(who, text, secs);   // waits for the recording if it runs longer
    const c = who === 'Draco' ? draco : harry;
    if (gesture) c.gesture(gesture);
  }
  const near = () => harry.root.position.distanceTo(draco.root.position) < 2.8;
  // things to do between the lessons (spots.js): the shelves, the stacks, the gallery rail, a book at a table
  const LV = (x, y, z) => new THREE.Vector3(x, y, z);
  const spots = createSpots(g, [
    { at: LV(-18.35, 0, 2), face: -Math.PI / 2, label: 'Browse', clip: 'browse_shelf', from: 0.2, to: 4.8,
      solo: [['Harry', 'Advanced Charm Theory. That explains a lot.', 2.8]],
      both: [['Harry', 'Advanced Charm Theory. That explains a lot.', 2.6], ['Draco', 'Put it back, Potter. You\'ll only set it on fire.', 2.8], ['Harry', 'Once. It was one time.', 2.0]] },
    { at: LV(-7.5, 0, -4.7), face: Math.PI, label: 'Browse', clip: 'browse_shelf', from: 0.2, to: 4.8,
      solo: [['Harry', 'Someone\'s written rude notes in the margins.', 2.8]],
      both: [['Harry', 'Someone\'s written rude notes in the margins.', 2.6], ['Draco', 'Those are mine. Keep reading.', 2.4]] },
    { at: LV(2, 5.2, 13.3), face: Math.PI, label: 'Look out', clip: 'look_window', from: 0.5, to: 6.5,
      solo: [['Harry', 'You can see the whole library from up here.', 2.8]] },
    { at: LV(-6.05, 0, 2.6), face: Math.PI / 2, label: 'Read', clip: 'read_book', from: 0.3, to: 7.8, loop: true, book: true,
      solo: [['Harry', 'Wand movements for beginners. Chapter one: don\'t.', 3.0]],
      both: [['Harry', 'Wand movements for beginners. Chapter one: don\'t.', 2.8], ['Draco', 'Honestly? Good advice.', 2.0]] },
  ], { lines, ok: () => (ch === 'practice' || ch === 'strong') && !g.cinema.active && !queue.length });
  Object.defineProperty(S, 'spotSeat', { get: () => spots.seated });
  let spotLock = false;

  const ENTER = {
    intro() {
      dracoAI.mode = 'hold'; ui.objective('');
      g.cinema.play([
        { secs: 2.4, shot: 'crane', on: 'Harry' },
        { who: 'Draco', text: 'You\'re late.', face: 'frown', secs: 3.0, gesture: 'arms_folded', shot: 'ots' },
        { who: 'Harry', text: 'It\'s two minutes past.', face: 'smile', secs: 2.4 },
        { who: 'Draco', text: 'So. Late.', face: 'smirk', secs: 2.2, shot: 'close' },
        { who: 'Draco', text: 'Right. Watch first. Try to keep up.', secs: 3.0, gesture: 'talk_hands', shot: 'two' },
      ]).then(() => go('demo'));
    },
    demo() {
      dracoAI.mode = 'hold'; ui.objective('');
      g.cinema.play([
        { who: 'Draco', text: 'Loose wrist. Small circle... then flick.', secs: 4.2, gesture: 'demo_wand', shot: 'two' },
        { who: 'Draco', text: 'And finish high. Like this.', secs: 2.2, shot: 'close' },
        { action: () => startCast(dc, 'flick', 'draco', () => centerWisp.g.position.clone()), shot: 'wide', on: 'Draco', secs: 3.0 },
        { who: 'Harry', text: '...Show-off.', face: 'smirk', react: 'smirk', secs: 1.8, shot: 'close' },
        { who: 'Draco', text: 'Your turn. Three wisps. Flick it, don\'t stab it.', secs: 3.2, gesture: 'talk_hands', shot: 'ots' },
      ]).then(() => go('practice'));
    },
    practice() {
      dracoAI.mode = 'follow'; practiceHits = 0;
      ui.objective('Hit the wisps &nbsp;<b>F</b>'); ui.mark(() => { const h = harry.root.position; const ws = magic.wisps.filter(w => w.alive && !w.needs); ws.sort((a, b) => a.g.position.distanceTo(h) - b.g.position.distanceTo(h)); return ws[0]?.g.position ?? null; });
    },
    strong() {
      bigRing = magic.addWisp(0, 2.7, -1.2, { size: 2.4, color: 0x7ab8ff, respawn: 0, needs: 'strong' });
      ui.objective('Break the ring &nbsp;<b>Shift</b>+<b>F</b>'); ui.mark(() => bigRing?.alive ? bigRing.g.position : null);
      lines([['Draco', 'Not bad. Now do it properly. Put your shoulder into it.', 3.6, 'talk_hands']]);
    },
    praise() {
      ui.objective(''); dracoAI.mode = 'hold';
      g.cinema.play([
        { who: 'Draco', text: '...Okay. That was actually good.', face: 'surprised', react: 'smile', secs: 2.8, shot: 'close' },
        { who: 'Harry', text: 'Was that a compliment?', face: 'smirk', secs: 2.4, gesture: 'talk_hands', shot: 'ots' },
        { who: 'Draco', text: 'Don\'t get used to it.', face: 'smirk', react: 'smile', secs: 2.6, gesture: 'arms_folded', shot: 'two' },
      ]).then(() => go('rumble'));
    },
    rumble() {
      S.locked = false;
      lib.setMood('boss', 2.5);
      for (const w of magic.wisps) { w.alive = false; w.g.visible = false; w.respawnTime = 0; }
      ui.objective('');
      lines([['Draco', 'Potter... do you feel that?', 2.8]]);
    },
    fight() {
      S.inFight = true; dracoAI.mode = 'fight'; dracoAI.castCool = 3;
      ui.bossBar(true, 1, 'THE SHADOW WYRM');
      ui.objective('Hit the glowing heart'); ui.mark(() => wyrm.S.heartOpen > 0.5 ? [...magic.targets][0].pos() : null);
      lines([['Draco', 'Stay with me! When its chest glows, hit it!', 3.0]]);
    },
    finale() {
      ui.objective('Together! &nbsp;<b>Q</b>'); ui.mark(() => [...magic.targets][0].pos());
      lines([['Draco', 'It\'s weakening! Together, on my mark!', 3.0]]);
    },
    dawn() {
      S.inFight = false; dracoAI.mode = 'goto';
      ui.bossBar(false); ui.objective('');
      lib.setMood('dawn', 5);
      const close = () => harry.root.position.distanceTo(draco.root.position) < 1.8;
      g.cinema.play([
        { shot: 'wide', on: 'Harry', wait: close, max: 7 },
        { who: 'Harry', text: 'We did it.', face: 'smile', secs: 2.4, shot: 'ots' },
        { who: 'Draco', text: 'We did.', face: 'soft', secs: 2.2, shot: 'close' },
        { who: 'Draco', text: 'You finished high.', face: 'tender', secs: 2.6, shot: 'two' },
        { who: 'Harry', text: 'Had a good teacher.', face: 'tender', secs: 2.4, shot: 'close' },
        { who: 'Draco', text: '...Yeah. You did.', face: 'tender', react: 'tender', secs: 3.0, shot: 'close' },
        { secs: 3.0, shot: 'crane', on: 'Harry', action: () => g.fade(0) },
      ]).then(() => { g.fade(1); go('end'); });
    },
    end() {
      // on to the playable epilogue: "years later", the cottage
      S.locked = true;
      ui.card('<div class="small">Years later</div>');
      setTimeout(() => { location.search = '?level=cottage'; }, 2600);
    },
  };
  function go(name) { ch = name; t = 0; console.info('[story]', name); ENTER[name]?.(); }

  magic.onWisp = w => {
    if (ch === 'practice' && w !== bigRing) {
      practiceHits++;
      const quips = ['Better.', 'There\'s the wrist. Good.', 'That. That\'s a flick.'];
      ui.say('Draco', quips[Math.min(practiceHits, 3) - 1], 2.2);
      if (practiceHits >= 3) setTimeout(() => go('strong'), 1800);
    }
    if (ch === 'strong' && w === bigRing) setTimeout(() => go('praise'), 900);
  };
  magic.onWrongSpell = (w, kind) => {
    if (w === bigRing) ui.say('Draco', 'Too soft. Shoulder, Potter. Hold Shift.', 2.4);
  };
  wyrm.S.onWeakened = () => go('finale');
  wyrm.S.onDefeated = () => go('dawn');

  return Object.assign(S, {
    start(name) {
      if (name !== 'intro') {   // dev shortcuts: ?chapter=practice|strong|rumble|fight
        if (['rumble', 'fight', 'finale'].includes(name)) { harry.root.position.set(0, 0, 4.5); draco.root.position.set(1.6, 0, 4.2); }
        if (name === 'fight' || name === 'finale') { go('rumble'); setTimeout(() => { wyrm.emerge(); go('fight'); }, 300); return; }
      }
      go(name);
    },
    canCast() { return !g.cinema.active && !['end', 'demo', 'intro', 'praise', 'dawn'].includes(ch) && !(ch === 'finale' && united); },
    onCast() {},
    onTalk() {
      if (S.inFight || g.cinema.active) return;
      if (spots.use()) return;
      if (!near()) return;
      const idle = [['Draco', 'Loose wrist. Finish high.'], ['Draco', 'Set the shelves on fire and I\'m telling the librarian.'], ['Draco', 'Stop staring. Practise.']];
      const [w, x] = idle[talkIdx++ % idle.length]; ui.say(w, x, 3);
    },
    onUnite() {
      if (ch !== 'finale' || united || hc.knocked || g.cinema.active) return;
      // Q wins over a cast already under way (mashing F when the wyrm weakens used to swallow Q and lock casting)
      hc.t = -1; dc.t = -1; hc.wand.charge = 0; dc.wand.charge = 0;
      const heartPos = () => [...magic.targets][0].pos();
      if (!startCast(hc, 'strong', 'united', heartPos, () => {
        // the two spells braid into one: launched between the wand tips, homing on the heart so the wyrm's sway can't dodge it
        const from = hc.wand.tipPos().lerp(dc.wand.tipPos(), 0.5);
        magic.fire('united', hc.wand, heartPos(), { from, assist: 0, home: heartPos });
        magic.burst(hc.wand.tipPos(), 'strong', 0.6); magic.burst(dc.wand.tipPos(), 'draco', 0.6);
      })) return;
      united = true;
      startCast(dc, 'strong', 'draco', heartPos, () => {});
      ui.objective('');
      ui.say('Draco', 'Now!', 1.6);
      // safety net: if the wyrm somehow survives (the spell cut short by a knock-down), Q works again
      setTimeout(() => { if (ch === 'finale' && wyrm.S.state === 'weakened') { united = false; ui.objective('Together! &nbsp;<b>Q</b>'); } }, 4500);
    },
    onKnocked() { ui.say('Draco', 'Potter, get up! I\'m not doing this alone!', 2.6); },
    onRecovered() { g.heal(); },
    scoreText() { return ch === 'practice' ? `wisps struck: ${practiceHits} / 3` : ''; },
    update(dt) {
      t += dt;
      stepQueue(dt);
      ui.prompt(spots.prompt(dt));
      if (spots.busy) { S.locked = true; spotLock = true; } else if (spotLock) { S.locked = false; spotLock = false; }
      if (ch === 'rumble') {
        if (Math.random() < dt * 6) magic.addShake(0.05 + 0.1 * Math.min(1, t / 2.5));
        if (t > 2.6 && !S._emerged) { S._emerged = true; wyrm.emerge(); magic.addShake(0.35); }
        if (t > 4.2) go('fight');
      }
      if (S.inFight) ui.bossBar(true, wyrm.hp / wyrm.maxHp);
      if (ch === 'fight') {
        calloutCool -= dt;
        if (calloutCool <= 0 && wyrm.S.heartOpen > 0.8) { ui.say('Draco', ['Now! The chest!', 'It\'s open, go!', 'Hit it, now!'][Math.floor(Math.random() * 3)], 1.8); calloutCool = 9; }
        if (calloutCool <= 0 && wyrm.S.state === 'slam' && wyrm.S.t < 0.4) { ui.say('Draco', 'Move! Get clear!', 1.4); calloutCool = 9; }
      }
      if (ch === 'dawn') dracoAI.goal.copy(harry.root.position).add(new THREE.Vector3(0.9, 0, 0.3));
    },
  });
}
