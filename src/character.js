// A skinned hero from art/characters/<name>.glb (retarget_kimodo.py output): idle / walk / run blended by speed,
// root motion removed (game code moves the character), seamless walk/run loops found by pose matching,
// one-shot gestures layered on top.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createFace } from './face.js';
import { setupEyes } from './eyes.js';
import { fixNeutralWeights } from './skinfix.js';

const FPS = 30;
const loader = new GLTFLoader();

// Strip horizontal root travel; return the clip's measured travel speed (m/s, in world units via `unit`).
// The hips are pinned to their bind-pose x/z (`rest`), not to the clip's first frame: a loop cut from the middle of
// a walk starts metres from the origin, which used to leave the body drawn far from where the game moves it.
function makeInPlace(clip, rest, unit = 1) {
  const tr = clip.tracks.find(t => /Hips\.position$/.test(t.name));
  if (!tr) return 0;
  const v = tr.values, n = v.length / 3;
  const speed = unit * Math.hypot(v[(n - 1) * 3] - v[0], v[(n - 1) * 3 + 2] - v[2]) / Math.max(1e-3, tr.times[n - 1] - tr.times[0]);
  const x0 = rest ? rest.x : v[0], z0 = rest ? rest.z : v[2];
  for (let i = 0; i < n; i++) { v[i * 3] = x0; v[i * 3 + 2] = z0; }
  return speed;
}

// Remove the hips' turn about the vertical from a clip (turn-in-place steps): the feet still step round, the body
// keeps its starting heading, and the game turns the whole character at the clip's pace instead. Returns the total
// turn the clip made (radians, + = to the left).
function stripYaw(clip) {
  const tr = clip.tracks.find(t => /Hips\.quaternion$/.test(t.name)); if (!tr) return 0;
  const v = tr.values, n = v.length / 4, q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), f = new THREE.Vector3();
  const yawOf = qq => { f.set(0, 0, 1).applyQuaternion(qq); return Math.atan2(f.x, f.z); };
  q.fromArray(v, 0); const y0 = yawOf(q); let last = y0, acc = 0;
  for (let i = 0; i < n; i++) {
    q.fromArray(v, i * 4); const y = yawOf(q);
    let d = y - last; d = Math.atan2(Math.sin(d), Math.cos(d)); acc += d; last = y;
    q.premultiply(new THREE.Quaternion().setFromAxisAngle(up, -acc)).toArray(v, i * 4);
  }
  return acc;
}

// Frames [a, b] whose poses and pose velocities match best, for a seamless loop.
export function findLoop(mixer, model, clip, { from, to, minLen, maxLen }) {
  const names = ['Hips', 'Spine', 'Spine2', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm'];
  const bones = names.map(n => model.getObjectByName('mixamorig' + n)).filter(Boolean);
  const act = mixer.clipAction(clip); act.play();
  const f0 = Math.round(from * FPS), f1 = Math.min(Math.round(to * FPS), Math.floor(clip.duration * FPS) - 1);
  const poses = [];
  for (let f = f0; f <= f1; f++) { act.time = f / FPS; mixer.update(0); poses.push(bones.map(b => b.quaternion.clone())); }
  act.stop(); mixer.uncacheAction(clip);
  const dist = (i, j) => { let s = 0; for (let k = 0; k < bones.length; k++) s += 1 - Math.abs(poses[i][k].dot(poses[j][k])); return s; };
  let best = [f0, f1], bestCost = Infinity;
  for (let i = 1; i < poses.length - 1; i++)
    for (let j = i + Math.round(minLen * FPS); j < Math.min(poses.length - 1, i + Math.round(maxLen * FPS)); j++) {
      const c = dist(i, j) + 0.5 * (dist(i + 1, j + 1) + dist(i - 1, j - 1));
      if (c < bestCost) { bestCost = c; best = [f0 + i, f0 + j]; }
    }
  console.info(`[char] ${clip.name} loop ${best[0]}-${best[1]} (${((best[1] - best[0]) / FPS).toFixed(2)} s) seam ${bestCost.toFixed(4)}`);
  return best;
}

// A loop clip from frames [a, b) of `clip`, resampled at FPS, that closes exactly: the key at the end time is frame
// a again, and whatever mismatch remains between frame b and frame a is spread over the loop so the wrap is seamless.
// (AnimationUtils.subclip dropped the last frames and wrapped with no time between them: a visible pop per cycle.)
export function makeLoop(clip, name, a, b) {
  const n = b - a, tracks = [];
  for (const tr of clip.tracks) {
    const it = tr.createInterpolant(), sz = tr.getValueSize(), quat = /quaternion$/.test(tr.name);
    const at = f => Array.from(it.evaluate(f / FPS)).slice(0, sz);
    const first = at(a), end = at(b);
    if (quat && first.reduce((s, v, i) => s + v * end[i], 0) < 0) for (let i = 0; i < sz; i++) end[i] = -end[i];
    const times = [], values = [];
    for (let i = 0; i <= n; i++) {
      let v = i === n ? first.slice() : at(a + i);
      if (quat && i < n && v.reduce((s, x, k) => s + x * first[k], 0) < 0) v = v.map(x => -x);
      if (i < n) v = v.map((x, k) => x + (first[k] - end[k]) * (i / n));
      if (quat) { const l = Math.hypot(...v) || 1; v = v.map(x => x / l); }
      times.push(i / FPS); values.push(...v);
    }
    tracks.push(new tr.constructor(tr.name, times, values));
  }
  const loop = new THREE.AnimationClip(name, n / FPS, tracks);
  // travel speed of the source over [a, b] (the closed loop itself no longer travels)
  const hp = clip.tracks.find(t => /Hips\.position$/.test(t.name));
  if (hp) { const it = hp.createInterpolant(), p = Array.from(it.evaluate(a / FPS)), q = Array.from(it.evaluate(b / FPS)); loop.userData = { speed: Math.hypot(q[0] - p[0], q[2] - p[2]) / (n / FPS) }; }
  return loop;
}

// Ground speed of an in-place loop as its feet see it: how fast a planted foot slides back under the body (median
// over the contact frames). Hip travel overstates it by ~15% on the NPC clips, which left their feet gliding.
export function strideSpeed(mixer, model, clip) {
  const feet = ['LeftFoot', 'RightFoot'].map(n => model.getObjectByName('mixamorig' + n)).filter(Boolean);
  if (feet.length < 2) return 0;
  const act = mixer.clipAction(clip); act.play(); act.setEffectiveWeight(1);
  const steps = Math.round(clip.duration * FPS), track = feet.map(() => []);
  for (let f = 0; f <= steps; f++) {
    act.time = Math.min(f / FPS, clip.duration - 1e-4); mixer.update(0); model.updateMatrixWorld(true);
    feet.forEach((b, k) => track[k].push(b.getWorldPosition(new THREE.Vector3())));
  }
  act.stop(); mixer.uncacheAction(clip);
  const v = [];
  for (const t of track) {
    const floor = Math.min(...t.map(p => p.y));
    for (let i = 1; i < t.length; i++) if (t[i].y < floor + 0.02 && t[i - 1].y < floor + 0.02) v.push(-(t[i].z - t[i - 1].z) * FPS);
  }
  if (v.length < 4) return 0;
  v.sort((a, b) => a - b);
  return v[v.length >> 1];
}

// Normalised time (0..1) in a loop clip at which the left foot is furthest forward of the hips: lines up the
// walk and run cycles so blending them doesn't average a left-foot-forward pose with a right-foot-forward one.
function footPhase(mixer, model, clip) {
  const hips = model.getObjectByName('mixamorigHips'), lf = model.getObjectByName('mixamorigLeftFoot');
  if (!hips || !lf) return 0;
  const act = mixer.clipAction(clip); act.play(); act.setEffectiveWeight(1);
  let best = 0, bz = -Infinity; const steps = Math.round(clip.duration * FPS);
  for (let f = 0; f < steps; f++) {
    act.time = f / FPS; mixer.update(0); model.updateMatrixWorld(true);
    const z = lf.getWorldPosition(new THREE.Vector3()).z - hips.getWorldPosition(new THREE.Vector3()).z;
    if (z > bz) { bz = z; best = f / steps; }
  }
  act.stop(); mixer.uncacheAction(clip);
  return best;
}

export async function loadCharacter(url, { idle = ['idle_calm', 'look_around'], walk = ['walk_easy', 'trudge'], envIntensity = 0.55 } = {}) {
  const gltf = await loader.loadAsync(url);
  const model = gltf.scene;
  const root = new THREE.Group();
  root.add(model);
  fixNeutralWeights(model);
  // no separate hair: the strand-card "Hair" mesh (hair_cards.py) is dropped; the model's own sculpted hair stays
  { const drop = []; model.traverse(o => { if (o.isMesh && /^Hair/.test(o.name)) drop.push(o); }); for (const o of drop) { o.parent.remove(o); o.geometry.dispose(); } }
  model.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    const m = o.material;
    m.envMapIntensity = envIntensity;
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (m[k]) m[k].anisotropy = 8;
    if (m.normalMap) m.normalScale.set(1, 1);
  });
  // the bind pose faces +Z, level: remember which local axis of the head / chest bones points "forward" there,
  // so the living layer can measure where the face and chest really point in any clip pose
  model.updateMatrixWorld(true);
  const restFwd = {}, restSide = {};
  for (const n of ['Head', 'Spine2', 'Spine1']) {
    const b = model.getObjectByName('mixamorig' + n);
    if (b) restFwd[n] = new THREE.Vector3(0, 0, 1).applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion()).invert());
    if (b) restSide[n] = new THREE.Vector3(1, 0, 0).applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion()).invert());
  }
  const hipsRest = model.getObjectByName('mixamorigHips')?.position.clone() ?? null;
  const inPlace = c => makeInPlace(c, hipsRest);
  const mixer = new THREE.AnimationMixer(model);
  const clip = n => gltf.animations.find(c => c.name === n);
  const pick = names => [].concat(names).find(n => clip(n));   // first clip of a preference list that this build has
  console.info('[char]', url, 'clips', gltf.animations.map(c => c.name).join(', '));
  walk = pick(walk); idle = pick(idle);
  console.info(`[char] using idle '${idle}', walk '${walk}'`);

  // locomotion
  const [wa, wb] = findLoop(mixer, model, clip(walk), { from: 1.2, to: Math.min(7.6, clip(walk).duration - 0.3), minLen: 1.0, maxLen: 3.2 });
  const walkClip = makeLoop(clip(walk), 'walk', wa, wb);
  inPlace(walkClip); const walkSpeed = walkClip.userData?.speed || 1.1;
  // the steady part of the run is ~1.6-4.9 s (it slows to a stop after); one stride pair is ~0.8 s
  const [ra, rb] = findLoop(mixer, model, clip('run'), { from: 1.6, to: 4.6, minLen: 0.65, maxLen: 1.7 });
  const runClip = makeLoop(clip('run'), 'runloop', ra, rb);
  inPlace(runClip); const runSpeed = runClip.userData?.speed || 3.2;
  const phase0 = { walk: footPhase(mixer, model, walkClip), run: footPhase(mixer, model, runClip) };
  const idleClip = clip(idle).clone(); inPlace(idleClip);
  const acts = { idle: mixer.clipAction(idleClip), walk: mixer.clipAction(walkClip), run: mixer.clipAction(runClip) };
  for (const a of Object.values(acts)) { a.play(); a.setEffectiveWeight(0); }
  acts.idle.setEffectiveWeight(1);
  // the battle set (motion/clips_v6.csv) where this build has it: a guarded ready stance for the idle, a low fast run,
  // and sidesteps for moving while facing a target. setStyle('battle') eases them in over the calm set.
  const bat = {};
  { const bi = pick(['battle_idle_a', 'battle_idle_b']);
    if (bi) { const c = clip(bi).clone(); inPlace(c); bat.idle = mixer.clipAction(c); }
    if (clip('battle_run')) {
      const [a, b] = findLoop(mixer, model, clip('battle_run'), { from: 1.2, to: Math.min(5.2, clip('battle_run').duration - 0.3), minLen: 0.55, maxLen: 1.6 });
      bat.runClip = makeLoop(clip('battle_run'), 'brunloop', a, b); inPlace(bat.runClip);
      bat.runSpeed = bat.runClip.userData?.speed || runSpeed; bat.run = mixer.clipAction(bat.runClip); bat.runPhase = footPhase(mixer, model, bat.runClip);
    }
    for (const s of ['l', 'r']) if (clip('battle_strafe_' + s)) {
      const c = clip('battle_strafe_' + s), [a, b] = findLoop(mixer, model, c, { from: 1.0, to: Math.min(5.2, c.duration - 0.3), minLen: 0.6, maxLen: 2.0 });
      const lc = makeLoop(c, 'strafe' + s, a, b); inPlace(lc); bat['strafe_' + s] = mixer.clipAction(lc); bat['strafe_' + s].userData = { dur: lc.duration };
    }
    for (const k of ['idle', 'run', 'strafe_l', 'strafe_r']) if (bat[k]) { bat[k].play(); bat[k].setEffectiveWeight(0); }
  }
  let styleW = 0, styleWant = 0, strafeW = 0;
  console.info(`[char] walk ${walkSpeed.toFixed(2)} m/s, run ${runSpeed.toFixed(2)} m/s`);

  const w = { idle: 1, walk: 0, run: 0 };
  let stride = 0;
  let oneShot = null, prevShot = null;
  const subCache = new Map();
  const face = createFace(model);
  const eyes = setupEyes({ model, root, face });   // real eyeballs (+ eyelid shells / lashes), if this build has them (bind pose here)
  console.info('[char]', url, face ? `face rig: ${Object.keys(face.mesh.morphTargetDictionary).length} expressions` : 'no face rig');
  const bone = n => model.getObjectByName('mixamorig' + n);

  // ---- wand grip: curl the right-hand fingers into a fist after the clip pose (Kimodo hands are open/relaxed).
  // Each finger segment turns about an axis perpendicular to the finger and the palm normal, applied in world
  // space and converted back to the bone's local rotation, one segment after the other.
  const R = n => bone('RightHand' + n);
  const fingers = ['Index', 'Middle', 'Ring', 'Pinky'].map(f => [1, 2, 3].map(i => R(f + i)).filter(Boolean)).filter(c => c.length === 3);
  const thumb = [1, 2, 3].map(i => R('Thumb' + i)).filter(Boolean);
  const hand = bone('RightHand');
  const CURL = [1.15, 1.45, 0.9], THUMB = [0.25, 0.55, 0.45];
  const V = () => new THREE.Vector3(), Qt = () => new THREE.Quaternion();
  const wp = o => o.getWorldPosition(V());
  function turnWorld(b, axis, ang) {
    const qw = b.getWorldQuaternion(Qt()), qp = b.parent.getWorldQuaternion(Qt());
    const qn = Qt().setFromAxisAngle(axis, ang).multiply(qw);
    b.quaternion.copy(qp.invert().multiply(qn));
    b.updateMatrixWorld(true);
  }
  function palmNormal() {
    // the side the fingers fold toward: perpendicular to (index->pinky) and (wrist->middle), flipped by gripSign
    const i1 = wp(R('Index1')), p1 = wp(R('Pinky1')), m1 = wp(R('Middle1')), h = wp(hand);
    return V().crossVectors(p1.sub(i1), m1.sub(h)).normalize().multiplyScalar(gripSign);
  }
  let gripSign = -1, gripAmount = 1;   // -1 verified on the Tripo/Mixamo rigs: fingers fold into the palm
  function applyGrip() {
    if (!hand || fingers.length < 4 || gripAmount <= 0) return;
    model.updateMatrixWorld(true);
    const n = palmNormal();
    for (const chain of fingers) chain.forEach((b, k) => {
      const child = chain[k + 1] || b.children.find(c => c.isBone);
      const dir = child ? wp(child).sub(wp(b)).normalize() : null;
      if (!dir) return;
      const axis = V().crossVectors(dir, n).normalize();
      turnWorld(b, axis, CURL[k] * gripAmount);
    });
    if (thumb.length === 3) thumb.forEach((b, k) => {
      const child = thumb[k + 1] || b.children.find(c => c.isBone);
      if (!child) return;
      const dir = wp(child).sub(wp(b)).normalize();
      turnWorld(b, V().crossVectors(dir, n).normalize(), THUMB[k] * gripAmount);
    });
  }
  // ---- living layer, applied after the clip pose (before the grip):
  // look-at (neck 40% / head 60%, smoothed, clamped), breathing, a damped spine spring that leans into turns and
  // tips with acceleration, and small nods/tilts while speaking.
  const neck = bone('Neck'), headB = bone('Head'), spine = bone('Spine'), spine1 = bone('Spine1'), spine2 = bone('Spine2');
  const live = { yaw: 0, pitch: 0, leanS: 0, leanSv: 0, leanF: 0, leanFv: 0, t: Math.random() * 10, talk: 0 };
  const UPv = new THREE.Vector3(0, 1, 0);
  function postPose(dt, ctx = {}) {
    if (!headB || !neck || window.__noLiving) return;
    live.t += dt;
    model.updateMatrixWorld(true);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(root.quaternion).setY(0).normalize();
    const right = new THREE.Vector3().crossVectors(UPv, fwd).normalize();   // character's left in three's frame; sign handled below
    // look-at target -> desired yaw/pitch relative to the body
    let wy = 0, wp = 0;
    if (ctx.lookAt) {
      const hp = wp_(headB), d = ctx.lookAt.clone().sub(hp);
      const flat = d.clone().setY(0);
      if (flat.lengthSq() > 1e-4) {
        flat.normalize();
        wy = Math.atan2(new THREE.Vector3().crossVectors(fwd, flat).y, fwd.dot(flat));
        wp = Math.atan2(d.y, Math.hypot(d.x, d.z));
      }
      // seated side by side the other is ~90 degrees round: turn that far (shoulders help, see below); standing, a
      // target that far behind gets only a glance
      const seat = !!oneShot?.hold, lim = seat ? 1.45 : 1.1;
      wy = THREE.MathUtils.clamp(wy, -lim, lim); wp = THREE.MathUtils.clamp(wp, -0.45, seat ? 0.15 : 0.4);
      if (!seat && Math.abs(wy) > 1.05) wy *= 0.6;   // too far behind: don't strain
    }
    const k = 1 - Math.exp(-dt * 5);
    live.yaw += (wy - live.yaw) * k; live.pitch += (wp - live.pitch) * k;
    // talking: a little nod/tilt rhythm
    live.talk += ((ctx.speaking ? 1 : 0) - live.talk) * (1 - Math.exp(-dt * 6));
    const nod = live.talk * (0.035 * Math.sin(live.t * 6.3) + 0.02 * Math.sin(live.t * 2.1 + 1));
    const tilt = live.talk * 0.03 * Math.sin(live.t * 1.7);
    // spine spring: lean sideways into turns (centripetal) and forward/back with acceleration
    const sTarget = THREE.MathUtils.clamp(-(ctx.turnRate || 0) * (ctx.speed || 0) * 0.035, -0.12, 0.12);
    const fTarget = THREE.MathUtils.clamp((ctx.accel || 0) * 0.025, -0.08, 0.1);
    const spring = (x, v, target, w = 9, z = 0.55) => { const a = -2 * z * w * v - w * w * (x - target); v += a * dt; x += v * dt; return [x, v]; };
    [live.leanS, live.leanSv] = spring(live.leanS, live.leanSv, sTarget);
    [live.leanF, live.leanFv] = spring(live.leanF, live.leanFv, fTarget, 7, 0.5);
    const breathe = 0.018 * Math.sin(live.t * (2 * Math.PI / (ctx.speed > 1.5 ? 1.6 : 4.2)));
    // apply, root to tip
    // (about +right a positive angle tips the top forward; about +forward a negative angle tips it to the character's left)
    if (spine) { turnWorld(spine, fwd, live.leanS * 0.5); turnWorld(spine, right, live.leanF * 0.5); }
    if (spine1) { turnWorld(spine1, fwd, live.leanS * 0.5); turnWorld(spine1, right, live.leanF * 0.5); }
    if (spine2) turnWorld(spine2, right, breathe);
    // posture correction: some retargeted clips (notably on the adult rigs) leave the chest/head tipped back.
    // Measure the chest (Spine2->Neck) and head (Head->HeadTop) tilt against the body's forward and pull most of it
    // back toward upright; gestures keep more of their own attitude.
    const keep = oneShot ? (oneShot.hold ? 0.2 : 0.55) : 0.25;   // fraction of the clip's tilt we keep (a seat: little, those clips gaze up)
    // pitch (radians, + = pointing up) of a bone's rest-forward axis in the current pose
    const pitchOf = n => { const b = bone(n); if (!b || !restFwd[n]) return 0; const f = restFwd[n].clone().applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion())); return Math.asin(THREE.MathUtils.clamp(f.y, -1, 1)); };
    // waist then chest: level a backward lean (only the part beyond ~3-4 degrees, so natural posture stays)
    const waistUp = pitchOf('Spine1');
    if (spine && waistUp > 0.05) { turnWorld(spine, right, (waistUp - 0.05) * (1 - keep)); model.updateMatrixWorld(true); }
    const chestUp = pitchOf('Spine2');
    if (spine2 && chestUp > 0.07) turnWorld(spine2, right, (chestUp - 0.07) * (1 - keep));
    // the turn toward the look target is shared out so the parts add up to it once: seated, the shoulders take a
    // quarter (it used to come to 125%, past the person they were looking at)
    const held = !!oneShot?.hold, ys = held ? 0.25 : 0, yn = held ? 0.35 : 0.4, yh = held ? 0.4 : 0.6;
    if (held && spine2) { turnWorld(spine2, UPv, live.yaw * ys); model.updateMatrixWorld(true); }   // turn the shoulders a little toward them
    // nods and tilts go about the turned head's own axes: about the body's, with the head turned ~90 degrees to a
    // seated partner, every up/down correction became a sideways tilt (the head lay over ~20 degrees, and lurched)
    let turned = live.yaw * ys;
    turnWorld(neck, UPv, live.yaw * yn); turned += live.yaw * yn;
    turnWorld(neck, right.clone().applyAxisAngle(UPv, turned), -live.pitch * 0.35);
    model.updateMatrixWorld(true);
    // head: level the face (look-at pitch is added on top), keep a fraction of the clip's own up/down
    const faceUp = pitchOf('Head');
    const headFix = faceUp * (1 - keep);
    turnWorld(headB, UPv, live.yaw * yh); turned += live.yaw * yh;
    turnWorld(headB, right.clone().applyAxisAngle(UPv, turned), headFix - (live.pitch * 0.65 + nod));
    turnWorld(headB, fwd.clone().applyAxisAngle(UPv, turned), tilt);
    // seated, the sitting clips also lay the head over to one side (~15 degrees): bring most of that back to level
    if (held && restSide.Head) {
      model.updateMatrixWorld(true);
      const sd = restSide.Head.clone().applyQuaternion(headB.getWorldQuaternion(new THREE.Quaternion()));
      const flat = sd.clone().setY(0); const ax = new THREE.Vector3().crossVectors(sd, flat);
      if (flat.lengthSq() > 1e-6 && ax.lengthSq() > 1e-10) turnWorld(headB, ax.normalize(), Math.abs(Math.asin(THREE.MathUtils.clamp(sd.y, -1, 1))) * 0.8);   // (the axis turns the side toward level)
    }
  }
  const wp_ = o => o.getWorldPosition(new THREE.Vector3());

  // ---- foot locking: a planted foot (low + slow in world space) is pinned where it landed; a two-bone IK
  // (UpLeg -> Leg -> Foot) keeps it there while the body moves over it. Blends in on plant, out on lift.
  const legs = ['Left', 'Right'].map(s => ({ up: bone(s + 'UpLeg'), knee: bone(s + 'Leg'), foot: bone(s + 'Foot'), lock: null, w: 0, prev: null })).filter(l => l.up && l.knee && l.foot);
  let footFloor = null;
  function footLock(dt, speed) {
    if (!legs.length || dt <= 0) return;
    model.updateMatrixWorld(true);
    const groundY = root.position.y;
    for (const L of legs) {
      const p = wp_(L.foot);
      const h = p.y - groundY;
      if (footFloor === null || h < footFloor) footFloor = footFloor === null ? h : footFloor + (h - footFloor) * 0.2;   // learn ankle height
      const v = L.prev ? Math.hypot(p.x - L.prev.x, p.z - L.prev.z) / dt : 0; L.prev = p.clone();
      // walking only: at a run the stance is short and the clip's own feet already match the ground speed, and
      // pinning them dragged the legs into bent, twisting poses
      const planted = speed > 0.08 && speed < walkSpeed * 1.3 && h < footFloor + 0.035 && v < 0.9;
      if (planted && !L.lock) L.lock = p.clone();
      if (!planted || (L.lock && L.lock.distanceTo(p) > 0.22)) L.lock = null;
      L.w += ((L.lock ? 1 : 0) - L.w) * (1 - Math.exp(-dt * (L.lock ? 30 : 14)));
      if (L.w < 0.01 || !L.lock) continue;
      // two-bone IK toward the locked spot (keep the clip's foot height)
      const a = wp_(L.up), b = wp_(L.knee), c = wp_(L.foot);
      const target = c.clone().lerp(new THREE.Vector3(L.lock.x, c.y, L.lock.z), L.w);
      const l1 = a.distanceTo(b), l2 = b.distanceTo(c);
      const d = Math.min(a.distanceTo(target), l1 + l2 - 1e-3);
      const bend = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(b));
      if (bend.lengthSq() < 1e-10) continue;
      bend.normalize();
      const cur = Math.acos(THREE.MathUtils.clamp(b.clone().sub(a).normalize().dot(c.clone().sub(b).normalize()), -1, 1));
      const want = Math.PI - Math.acos(THREE.MathUtils.clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
      turnWorld(L.knee, bend, want - cur);
      const c2 = wp_(L.foot);
      const from = c2.sub(a).normalize(), to = target.clone().sub(a).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(from, to);
      const axis = new THREE.Vector3(q.x, q.y, q.z); const s = axis.length();
      if (s > 1e-6) turnWorld(L.up, axis.divideScalar(s), 2 * Math.atan2(s, q.w));
    }
  }

  // where the wand sits: through the fist, along index->pinky (out the thumb side), tilted toward the fingers
  function gripFrame(side = 'Right') {
    const S = n => bone(side + 'Hand' + n), hb = bone(side + 'Hand');
    if (!S('Index1') || !S('Pinky1')) { const c = hb ? wp(hb) : wp(root); return { centre: c, dir: V().set(0, 1, 0) }; }
    const i1 = wp(S('Index1')), p1 = wp(S('Pinky1')), h = wp(hb), m1 = wp(S('Middle1'));
    const n = V().crossVectors(p1.clone().sub(i1), m1.clone().sub(h)).normalize().multiplyScalar(side === 'Right' ? gripSign : -gripSign);
    const along = i1.clone().sub(p1).normalize();
    const centre = i1.clone().add(p1).multiplyScalar(0.5).lerp(h, 0.35).addScaledVector(n, 0.025);
    return { centre, dir: along.addScaledVector(n, 0.25).normalize() };
  }

  // ---- arms: two-bone IK (Arm -> ForeArm -> Hand) for holding and reaching, blended over the clip pose.
  // modes per side: 'carry' (forearm forward at waist height, as when holding a mug), 'pour' (the arm out in front
  // over the ground, holding a watering can), 'reach' (the hand to a world point: picking something up).
  // Each holding hand also closes its fingers around the object (curl amount per mode).
  const arms = {};
  for (const s of ['Left', 'Right']) {
    const a = bone(s + 'Arm'), f = bone(s + 'ForeArm'), h = bone(s + 'Hand');
    if (!a || !f || !h) continue;
    const fing = ['Index', 'Middle', 'Ring', 'Pinky'].map(n => [1, 2, 3].map(i => bone(s + 'Hand' + n + i)).filter(Boolean)).filter(c => c.length === 3);
    const th = [1, 2, 3].map(i => bone(s + 'HandThumb' + i)).filter(Boolean);
    arms[s] = { a, f, h, fing, th, mode: null, point: null, w: 0, curl: 0, until: 0, after: null };
  }
  const fwdOf = () => V().set(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y));
  function armTarget(A, s) {
    const sh = wp(A.a), fwd = fwdOf(), right = V().crossVectors(fwd, V().set(0, 1, 0)).normalize();   // character's right
    const out = s === 'Right' ? 1 : -1;
    if (A.mode === 'carry') return sh.addScaledVector(fwd, 0.30).add(V().set(0, -0.30, 0)).addScaledVector(right, -out * 0.05);
    if (A.mode === 'pour') return sh.addScaledVector(fwd, 0.50).add(V().set(0, -0.36, 0)).addScaledVector(right, out * 0.04);
    if (A.mode === 'reach' && A.point) return A.point.clone();
    return null;
  }
  function armIK(A, s, target) {
    const a = wp(A.a), e = wp(A.f), h = wp(A.h);
    const l1 = a.distanceTo(e), l2 = e.distanceTo(h);
    const to = target.clone().sub(a); let d = to.length(); if (d < 1e-4) return;
    d = Math.min(d, (l1 + l2) * 0.995); const u = to.normalize();
    // elbow hangs down and a little out and back
    const out = s === 'Right' ? 1 : -1, fwd = fwdOf(), right = V().crossVectors(fwd, V().set(0, 1, 0)).normalize();
    const pole = V().set(0, -1, 0).addScaledVector(right, out * 0.45).addScaledVector(fwd, -0.3);
    const pn = pole.addScaledVector(u, -pole.dot(u)); if (pn.lengthSq() < 1e-6) return; pn.normalize();
    const cosA = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const elbow = a.clone().addScaledVector(u, l1 * cosA).addScaledVector(pn, l1 * Math.sqrt(1 - cosA * cosA));
    const rot = (b, from, toV) => { const q = new THREE.Quaternion().setFromUnitVectors(from.normalize(), toV.normalize()); const ax = V().set(q.x, q.y, q.z), sn = ax.length(); if (sn > 1e-6) turnWorld(b, ax.divideScalar(sn), 2 * Math.atan2(sn, q.w)); };
    rot(A.a, e.clone().sub(a), elbow.clone().sub(a));
    const e2 = wp(A.f), h2 = wp(A.h);
    rot(A.f, h2.clone().sub(e2), a.clone().addScaledVector(u, d).sub(e2));
  }
  function curlHand(A, s, amt) {
    if (amt <= 0.01 || A.fing.length < 4) return;
    const S = n => bone(s + 'Hand' + n);
    const i1 = wp(S('Index1')), p1 = wp(S('Pinky1')), m1 = wp(S('Middle1')), h = wp(A.h);
    const n = V().crossVectors(p1.sub(i1), m1.sub(h)).normalize().multiplyScalar(s === 'Right' ? gripSign : -gripSign);
    for (const chain of A.fing) chain.forEach((b, k) => {
      const child = chain[k + 1] || b.children.find(c => c.isBone); if (!child) return;
      turnWorld(b, V().crossVectors(wp(child).sub(wp(b)).normalize(), n).normalize(), CURL[k] * amt);
    });
    if (A.th.length === 3) A.th.forEach((b, k) => {
      const child = A.th[k + 1] || b.children.find(c => c.isBone); if (!child) return;
      turnWorld(b, V().crossVectors(wp(child).sub(wp(b)).normalize(), n).normalize(), THUMB[k] * amt);
    });
  }
  let armClock = 0;
  function armLayer(dt) {
    armClock += dt;
    if (!Object.keys(arms).length) return;
    model.updateMatrixWorld(true);
    for (const [s, A] of Object.entries(arms)) {
      if (A.mode === 'reach' && armClock > A.until) { A.mode = A.after; A.point = null; A.after = null; }
      const want = A.mode && A.mode !== 'hang' ? 1 : 0;   // 'hang': the arm as the clip has it, the hand closed (a can at the side)
      A.w += (want - A.w) * (1 - Math.exp(-dt * (A.mode === 'reach' ? 9 : 6)));
      const curlWant = A.mode === 'carry' ? 0.72 : A.mode === 'pour' || A.mode === 'hang' ? 0.85 : A.mode === 'reach' ? 0.25 : 0;
      A.curl += (curlWant - A.curl) * (1 - Math.exp(-dt * 8));
      if (A.w > 0.01) {
        const t = armTarget(A, s) || A.lastT;
        if (t) { A.lastT = t.clone(); armIK(A, s, wp(A.h).lerp(t, A.w)); model.updateMatrixWorld(true); }
      }
      curlHand(A, s, A.curl);
    }
  }

  return {
    root, model, mixer, walkSpeed, runSpeed, bone,
    speed: 0,
    // speed in m/s drives the blend; the clips play at a rate matched to it so feet don't skate
    update(dt, speed) {
      this.speed = speed;
      // below ~40% of the walk speed the walk fades out into the idle (a walk cycle played slower than that, or at a
      // floor rate while the body barely moves, is what makes feet skate on starts and stops)
      const ws = THREE.MathUtils.smoothstep(speed, 0.04, walkSpeed * 0.4);
      const tw = speed < 0.04 ? { idle: 1, walk: 0, run: 0 }
        : speed <= walkSpeed ? { idle: 1 - ws, walk: ws, run: 0 }
        : (() => { const k = Math.min(1, (speed - walkSpeed) / Math.max(0.1, runSpeed - walkSpeed)); return { idle: 0, walk: 1 - k, run: k }; })();
      const r = 1 - Math.exp(-dt * 5.5);   // a bit slower than before: softer starts and stops
      for (const k in w) w[k] += (tw[k] - w[k]) * r;
      const g = oneShot ? 1 - oneShot.w : 1;
      styleW += (styleWant - styleW) * (1 - Math.exp(-dt * 4));
      // sidestepping (battle, facing a target): ctx.strafe = -1 (left) .. 1 (right) replaces the walk
      const st = this.ctx.strafe ?? 0, sw = (bat.strafe_l && bat.strafe_r) ? styleW * THREE.MathUtils.smoothstep(Math.abs(st), 0.35, 0.75) : 0;
      strafeW += (sw - strafeW) * (1 - Math.exp(-dt * 8));
      const bi = bat.idle ? styleW : 0, br = bat.run ? styleW : 0;
      acts.idle.setEffectiveWeight(w.idle * g * (1 - bi)); bat.idle?.setEffectiveWeight(w.idle * g * bi);
      acts.walk.setEffectiveWeight(w.walk * g * (1 - strafeW));
      if (bat.strafe_l) { bat.strafe_l.setEffectiveWeight(w.walk * g * strafeW * (st < 0 ? 1 : 0)); bat.strafe_r.setEffectiveWeight(w.walk * g * strafeW * (st >= 0 ? 1 : 0));
        for (const a of [bat.strafe_l, bat.strafe_r]) a.timeScale = THREE.MathUtils.clamp(speed / walkSpeed, 0.5, 1.5); }
      acts.run.setEffectiveWeight(w.run * g * (1 - br)); bat.run?.setEffectiveWeight(w.run * g * br);
      // one shared stride phase drives both loops (each offset so phase 0 is "left foot forward" in both), advancing
      // at the weight-blended cadence: walk and run then always blend in step
      const wr = THREE.MathUtils.clamp(speed / walkSpeed, 0.4, 1.6) / walkClip.duration, rr = THREE.MathUtils.clamp(speed / runSpeed, 0.7, 1.3) / runClip.duration;
      const lw = w.walk + w.run;
      if (lw > 1e-3) stride = (stride + dt * (w.walk * wr + w.run * rr) / lw) % 1;
      acts.walk.timeScale = 0; acts.run.timeScale = 0;
      acts.walk.time = ((stride + phase0.walk) % 1) * walkClip.duration;
      acts.run.time = ((stride + phase0.run) % 1) * runClip.duration;
      if (bat.run) { bat.run.timeScale = 0; bat.run.time = ((stride + bat.runPhase) % 1) * bat.runClip.duration; }
      if (prevShot) {   // the gesture a new one replaced: fades out under it instead of popping off
        prevShot.w -= dt / 0.3; prevShot.act.setEffectiveWeight(Math.max(0, prevShot.w) * (oneShot ? 1 - oneShot.w : 1));
        if (prevShot.w <= 0) { prevShot.act.stop(); prevShot = null; }
      }
      if (oneShot) {
        const o = oneShot; o.t += dt;
        // eased (smoothstep) blend in/out so gestures settle in and out of the base motion instead of popping;
        // a held gesture (sitting, carrying) stays at full weight until release()
        const ease = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
        const fadeIn = ease((o.t + o.w0 * 0.38) / 0.38), fadeOut = o.hold ? 1 : ease((o.end - o.t) / 0.5);
        o.w = Math.min(fadeIn, fadeOut);
        o.act.setEffectiveWeight(o.w);
        if (!o.hold && o.t >= o.end) { o.act.stop(); oneShot = null; }
        // a held one-shot that reached its last frame stays live there (not paused by the clamp): a paused action
        // stops re-applying its pose, and the posture layer's corrections then piled up frame after frame (the head
        // of a seated character swung to and fro by up to 50 degrees)
        else if (o.hold && o.act.loop === THREE.LoopOnce) {
          const d = o.act.getClip().duration;
          if (o.act.paused || o.act.time >= d - 1 / 60) { o.act.paused = false; o.act.enabled = true; o.act.timeScale = 0; o.act.time = d - 1 / 60; }
        }
      }
      mixer.update(dt);
      postPose(dt, this.ctx);
      if (!window.__noFootLock) footLock(dt, speed);
      armLayer(dt);
      applyGrip();
      face?.update(dt, this.ctx);
      if (headB) { model.updateMatrixWorld(true); eyes?.update(dt, this.ctx, headB); }
    },
    get face() { return face; },
    ctx: {},   // { lookAt: Vector3|null, speaking, turnRate (rad/s), speed (m/s), accel (m/s^2) } set by the game each frame
    gripFrame,
    setGrip(amount, sign) { gripAmount = amount; if (sign) gripSign = sign; },
    // arm holds: arm(side, 'carry' | 'pour' | null); reach(side, worldPoint, secs, then) moves the hand to a point and
    // goes on to `then` ('carry' ...) after secs
    arm(side, mode) { const A = arms[side]; if (A) { A.mode = mode; A.point = null; A.after = null; } },
    reach(side, point, secs = 0.6, then = null) { const A = arms[side]; if (A) { A.mode = 'reach'; A.point = point.clone(); A.until = armClock + secs; A.after = then; } },
    armMode: side => arms[side]?.mode ?? null,
    // play part of a clip once, layered over locomotion
    has: n => !!clip(n),
    // hold: stay in the gesture's last pose (or loop it, with loop) until release(); for sitting, carrying, cowering
    gesture(name, { from = 0, to = null, rate = 1, hold = false, loop = false } = {}) {
      const c = clip(pick(name) || ''); if (!c) return null;
      name = c.name;
      const key = `${name}_g_${from}_${to}`;
      const sub = subCache.get(key) ?? (() => { const s = THREE.AnimationUtils.subclip(c, key, Math.round(from * FPS), Math.round((to ?? c.duration) * FPS), FPS); inPlace(s); subCache.set(key, s); return s; })();
      let w0 = 0;
      if (oneShot) { if (prevShot) prevShot.act.stop(); prevShot = oneShot; w0 = oneShot.w * 0.6; }
      const act = mixer.clipAction(sub); act.reset(); act.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1); act.clampWhenFinished = true; act.timeScale = rate; act.play();
      oneShot = { act, t: 0, end: sub.duration / rate, w: 0, w0, hold, name };
      return oneShot;
    },
    // 'calm' or 'battle' locomotion
    setStyle(name) { styleWant = name === 'battle' && (bat.idle || bat.run) ? 1 : 0; },
    get style() { return styleWant ? 'battle' : 'calm'; },
    // turn on the spot with stepping feet: plays the turn clip (its body turn removed) and returns { secs, angle } so
    // the caller turns the root by `angle` over `secs`; null if this build has no turn clips or is busy
    turnStep(delta, rate = 1.15) {
      if (oneShot) return null;
      const name = Math.abs(delta) > 2.2 ? 'turn_180' : delta > 0 ? 'turn_l90' : 'turn_r90';
      const c = clip(name); if (!c) return null;
      const key = name + '_noyaw';
      if (!subCache.has(key)) { const s2 = c.clone(); s2.name = key; inPlace(s2); s2.userData = { turn: stripYaw(s2) }; subCache.set(key, s2); }
      const sub = subCache.get(key);
      const act = mixer.clipAction(sub); act.reset(); act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; act.timeScale = rate; act.play();
      oneShot = { act, t: 0, end: sub.duration / rate, w: 0, w0: 0, hold: false, name: key };
      return { secs: sub.duration / rate, angle: delta };
    },
    // let a held gesture go: it fades back into locomotion over half a second
    release() { if (oneShot?.hold) { oneShot.hold = false; oneShot.end = oneShot.t + 0.5; } },
    get gestureName() { return oneShot?.name ?? null; },
    get busy() { return !!oneShot; },
    // attach an object to a hand bone (a mug, a watering can); null detaches
    holdProp(obj, side = 'Right') {
      const h = bone(side + 'Hand'); if (!h) return;
      for (const o of [...(h.userData.held ?? [])]) h.remove(o);
      h.userData.held = [];
      if (obj) { h.add(obj); h.userData.held.push(obj); }
    },
  };
}
