// Background students (NPCs): light skinned models from art/characters/npc_<x>.glb (Tripo rig + Kimodo clips via
// retarget_kimodo.py, no face rig), cloned per agent. Each agent has a small brain:
//   wander  - walk a loop of waypoints (the cloister walks), pausing now and then
//   chat    - stand at a spot facing a partner, idle-chat clip
//   read    - stand at a spot with a book (idle-read clip)
//   startle - a one-shot flinch when something terrible happens nearby, then flee or cower
//   flee    - run to the nearest exit and vanish there
//   cower   - crouch with arms over the head until the danger is gone; flinches again at each slam
//   hit     - struck by a spell: flinch, knocked back a step (or several, by a strong spell) with the upper body
//             snapping away from the blow, a dazed moment (a strong spell has them cower), then back to what they were
//             doing, glaring at whoever did it. Students nearby startle and look.
// Readers hold a book, and stand far enough off the shelves that their hands stay out of them.
// Agents steer around each other, the player characters and the level's box colliders.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { fixNeutralWeights } from './skinfix.js';
import { setupSkin } from './skin.js';
import { findLoop, makeLoop, strideSpeed } from './character.js';

const loader = new GLTFLoader();
const FPS = 30;

// strip the hips' horizontal travel; return the clip's speed (m/s). The hips are pinned to their bind-pose x/z
// (`rest`), not the clip's first frame: a loop cut from the middle of a walk starts metres from the origin, which
// drew walking students ~2.5 m ahead of where they really were (through columns and walls) and made them jump back
// when they stopped.
function inPlace(clip, rest) {
  const tr = clip.tracks.find(t => /Hips\.position$/.test(t.name)); if (!tr) return 0;
  const v = tr.values, n = v.length / 3;
  const sp = Math.hypot(v[(n - 1) * 3] - v[0], v[(n - 1) * 3 + 2] - v[2]) / Math.max(1e-3, tr.times[n - 1] - tr.times[0]);
  const x0 = rest ? rest.x : v[0], z0 = rest ? rest.z : v[2];
  for (let i = 0; i < n; i++) { v[i * 3] = x0; v[i * 3 + 2] = z0; }
  return sp;
}

// The students' retargeted clips carry the head tipped back (20-40° past the bind pose: chins up at the sky).
// Measure each clip's average head pitch against the bind pose once, so update() can take that offset back out.
const headOf = root => { let h = null; root.traverse(o => { if (o.isBone && /Head$/.test(o.name)) h = o; }); return h; };
const boneOf = (root, re) => { let h = null; root.traverse(o => { if (!h && o.isBone && re.test(o.name)) h = o; }); return h; };
const neckOf = root => { let h = null; root.traverse(o => { if (o.isBone && /Neck$/.test(o.name)) h = o; }); return h; };
function pitchOf(head, root) {
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()));
  return Math.asin(THREE.MathUtils.clamp(-up.dot(fwd), -1, 1));   // + = tipped back
}
function headTilt(model, clips) {
  const head = headOf(model); if (!head) return {};
  model.updateMatrixWorld(true);
  const rest = pitchOf(head, model), out = {};
  const mixer = new THREE.AnimationMixer(model);
  for (const [n, c] of Object.entries(clips)) {
    const a = mixer.clipAction(c); a.play(); let s = 0;
    for (let k = 0; k < 8; k++) { mixer.setTime(c.duration * (k + 0.5) / 8); model.updateMatrixWorld(true); s += pitchOf(head, model) - rest; }
    out[n] = s / 8; a.stop(); mixer.uncacheAction(c);
  }
  mixer.stopAllAction(); model.traverse(o => { if (o.isSkinnedMesh) o.skeleton.pose(); }); model.updateMatrixWorld(true);
  return out;
}
// tip the head (60%) and neck (40%) forward by `ang` (radians) about the axis that brings the face toward `fwd`
function levelHead(ag, ang) {
  if (Math.abs(ang) < 0.01) return;
  ag.root.updateMatrixWorld(true);
  const fwd = new THREE.Vector3(Math.sin(ag.root.rotation.y), 0, Math.cos(ag.root.rotation.y));
  for (const [b, k] of [[ag.neck, 0.4], [ag.head, 0.6]]) {
    if (!b) continue;
    const wq = b.getWorldQuaternion(new THREE.Quaternion());
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(wq);
    const axis = new THREE.Vector3().crossVectors(up, fwd); if (axis.lengthSq() < 1e-6) continue; axis.normalize();
    const pq = b.parent.getWorldQuaternion(new THREE.Quaternion());
    const nq = new THREE.Quaternion().setFromAxisAngle(axis, ang * k).multiply(wq);
    b.quaternion.copy(pq.invert().multiply(nq)); b.updateMatrixWorld(true);
  }
}

async function loadKind(url) {
  try {
    const g = await loader.loadAsync(url);
    fixNeutralWeights(g.scene);
    g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; o.material.envMapIntensity = 0.5; } });
    setupSkin({ model: g.scene }, { height: 1.7 });   // the same skin shading and micro detail as the heroes (shared by every clone)
    const clips = {}, speeds = {};
    let hipsRest = null; g.scene.traverse(o => { if (!hipsRest && o.isBone && /Hips$/.test(o.name)) hipsRest = o.position.clone(); });
    for (const c of g.animations) {
      let cl = c;
      // locomotion: a pose-matched loop from the steady middle stretch, closed exactly (no pop at the wrap)
      if (/walk|flee|run/.test(c.name) && c.duration > 3) {
        const mixer = new THREE.AnimationMixer(g.scene);
        const [a, b] = findLoop(mixer, g.scene, c, { from: 1.0, to: c.duration - 0.6, minLen: 0.6, maxLen: 2.4 });
        cl = makeLoop(c, c.name, a, b);
      }
      speeds[c.name] = inPlace(cl, hipsRest);
      if (cl.userData?.speed) {
        // the feet's own ground speed (the body is then moved exactly as fast as the planted foot slides back)
        const s = strideSpeed(new THREE.AnimationMixer(g.scene), g.scene, cl);
        speeds[c.name] = s > 0.3 && s < cl.userData.speed * 1.3 ? s : cl.userData.speed;
      }
      clips[c.name] = cl;
    }
    const tilt = headTilt(g.scene, clips);
    console.info('[crowd]', url, Object.entries(tilt).map(([n, v]) => `${n} ${(v * 57.3).toFixed(0)}°`).join(', '));
    return { scene: g.scene, clips, speeds, tilt };
  } catch { return null; }
}

export async function createCrowd(scene, lib, { kinds = null, art = 'art/characters/', talk = [], voice = null, pitch = {} } = {}) {
  const plan = lib.npc;   // { agents: [{ kind, mode, at, face?, path? }], exits: [Vector3] }
  const agents = [];
  if (!plan?.agents?.length) return { agents, update() {}, react() {}, bodies: () => [] };
  kinds ??= [...new Set(plan.agents.map(a => a.kind))];   // only the models this level uses (students, villagers)
  const loaded = {};
  await Promise.all(kinds.map(async k => { loaded[k] = await loadKind(`${art}${k}.glb`); }));
  const avail = kinds.filter(k => loaded[k]);
  if (!avail.length) { console.info('[crowd] no NPC models yet'); return { agents, update() {}, react() {}, bodies: () => [] }; }

  plan.agents.forEach((a, i) => {
    const K = loaded[a.kind] ?? loaded[avail[i % avail.length]];
    const model = skClone(K.scene), root = new THREE.Group(); root.add(model); scene.add(root);
    root.position.copy(a.at); root.rotation.y = a.face ?? Math.random() * 6.28;
    const mixer = new THREE.AnimationMixer(model);
    const act = n => K.clips[n] ? mixer.clipAction(K.clips[n]) : null;
    const ag = { root, mixer, K, act, mode: a.mode, home: a.mode, path: a.path, pi: 0, wait: Math.random() * 3, speed: 0, cur: null, t: 0, fear: 0,
      at: a.at.clone(), face: a.face, gone: false, partner: a.partner };
    ag.rate = 0.9 + Math.random() * 0.2;
    // each person their own walk (whichever of the walk cycles their model carries) and their own talking manner
    const walks = ['npc_walk_a', 'npc_walk_b', 'npc_walk_c', 'npc_walk_d'].filter(n => K.clips[n]);
    ag.walkName = walks[Math.floor(Math.random() * walks.length)] ?? 'npc_walk_a';
    ag.kind = a.kind; ag.talkT = 4 + Math.random() * 10;
    ag.readName = K.clips.read_book && Math.random() < 0.5 ? 'read_book' : 'npc_idle_read_a'; ag.shelfT = 8 + Math.random() * 20;
    // a resident starts at home (hidden) and comes out of their front door after a while (see update)
    if (a.resident) { ag.res = { ...a.resident, state: 'inside', t: a.resident.wait }; ag.gone = true; root.visible = false; ag.path = a.resident.path; }
    ag.head = headOf(model); ag.neck = neckOf(model); ag.tiltNow = 0;
    ag.spine = boneOf(model, /Spine1?$/); ag.chestB = boneOf(model, /Spine2$/) ?? ag.spine;
    ag.lh = boneOf(model, /LeftHand$/); ag.rh = boneOf(model, /RightHand$/);
    if (ag.mode !== 'wander') standClear(root);
    ag.at.copy(root.position);
    if (ag.mode === 'read' && ag.lh && ag.rh) { ag.book = makeBook(); scene.add(ag.book); }
    play(ag, baseClip(ag), 0);
    if (ag.cur) ag.cur.time = Math.random() * ag.cur.getClip().duration;   // not everyone in step
    agents.push(ag);
  });

  // step a standing student back from shelves / walls until a reach in front of them is clear
  function nextLine(ag, o) {
    if (ag.li >= ag.conv.lines.length) { ag.conv = null; ag.talkT = 9 + Math.random() * 14; play(ag, 'npc_idle_chat_a', 0.6); play(o, 'npc_idle_chat_b', 0.6); return; }
    const [who, text] = ag.conv.lines[ag.li++], sp = who ? o : ag, li = who ? ag : o;
    const heard = voice?.speakAt(sp.kind, text, sp.root.position, pitch[sp.kind] ?? 1) || 0;
    play(sp, 'npc_idle_chat_c', 0.45); play(li, 'npc_idle_chat_d', 0.6);
    ag.lineT = (heard || 0.9 + text.length * 0.055) + 0.35 + Math.random() * 0.4;
  }
  function standClear(root) {
    const fwd = new THREE.Vector3(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y)), p = root.position;
    const inBox = q => lib.colliders.some(c => (c.y1 ?? 5) > 0.7 && !(c.y0 > 1) && q.x > c.x0 - 0.1 && q.x < c.x1 + 0.1 && q.z > c.z0 - 0.1 && q.z < c.z1 + 0.1);
    for (let k = 0; k < 14; k++) {
      const probe = p.clone().addScaledVector(fwd, 0.62);
      if (!inBox(probe) && !inBox(p.clone().addScaledVector(fwd, 0.3))) break;
      p.addScaledVector(fwd, -0.08);
    }
  }
  // an open book (two leather-bound halves with pages) carried between the reader's hands
  function makeBook() {
    const g = new THREE.Group(), cover = new THREE.MeshStandardMaterial({ color: [0x6a2620, 0x2a4632, 0x2c3858][Math.floor(Math.random() * 3)], roughness: 0.6 });
    const paper = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.9 });
    for (const s of [-1, 1]) {
      const half = new THREE.Group(); half.rotation.z = s * 0.22;
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.006, 0.17), cover); c.position.x = s * 0.06;
      const pg = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.014, 0.158), paper); pg.position.set(s * 0.058, 0.009, 0);
      half.add(c, pg); g.add(half);
    }
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    return g;
  }
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _h = new THREE.Vector3();
  function poseBook(ag) {
    if (!ag.book) return;
    ag.book.visible = !ag.gone && ag.mode === 'read' && !ag.shelfing;
    if (!ag.book.visible) return;
    ag.lh.getWorldPosition(_a); ag.rh.getWorldPosition(_b); ag.head.getWorldPosition(_h);
    const mid = _a.clone().add(_b).multiplyScalar(0.5);
    const ry = ag.root.rotation.y, across = new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry));   // the body's left-right
    const toFace = _h.clone().sub(mid).normalize();
    const up = toFace.clone().addScaledVector(across, -toFace.dot(across)).normalize();   // the open pages face the reader
    const fwd = new THREE.Vector3().crossVectors(across, up);
    ag.book.matrix.makeBasis(across, up, fwd).setPosition(mid.addScaledVector(up, 0.03));
    ag.book.matrixAutoUpdate = false; ag.book.matrixWorldNeedsUpdate = true;
  }

  function baseClip(ag) {
    return { wander: ag.walkName, chat: 'npc_idle_chat_a', read: ag.readName ?? 'npc_idle_read_a', flee: 'npc_flee_b', cower: 'npc_cower_a', idle: 'npc_idle_chat_b' }[ag.mode] ?? 'npc_idle_chat_b';
  }
  function play(ag, name, fade = 0.35, once = false) {
    if (ag.waving > 0 && name !== 'npc_wave' && !/startle|flee|cower/.test(name)) return ag.cur;   // let a wave finish
    const alt = { npc_walk_a: 'npc_walk_b', npc_walk_c: 'npc_walk_a', npc_walk_d: 'npc_walk_b', npc_idle_chat_a: 'npc_idle_chat_b', npc_idle_chat_c: 'npc_idle_chat_a', npc_idle_chat_d: 'npc_idle_chat_b', npc_wave: 'npc_idle_chat_a', npc_flee_b: 'npc_flee_a', npc_startle_a: 'npc_startle_b' };
    const a = ag.act(name) ?? ag.act(alt[name]) ?? ag.act('npc_idle_chat_b') ?? ag.act('idle_calm');
    if (!a || a === ag.cur) return a;
    a.reset(); a.timeScale = ag.rate; a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = once; a.play();
    if (ag.cur) a.crossFadeFrom(ag.cur, fade, false);
    ag.cur = a; ag.curName = name; return a;
  }
  const speedOf = (ag, name) => ag.K.speeds[name] || (/flee/.test(name) ? 3.4 : 1.1);

  function steer(ag, goal, want, dt, others, reach = 0.25) {
    const p = ag.root.position, d = goal.clone().sub(p).setY(0), dist = d.length();
    if (dist < reach) return true;
    d.normalize();
    // separation from other agents and the heroes: someone ahead is passed by stepping aside (never by turning
    // back, which spun walkers on the spot when two met head-on); someone close alongside is eased away from
    const side = new THREE.Vector3(d.z, 0, -d.x);   // walker's right
    for (const o of others) {
      if (o === p) continue;
      const s = p.clone().sub(o).setY(0), l = s.length();
      if (l < 1e-3 || l > 1.3) continue;
      const ahead = -s.dot(d);   // > 0: the other is in front
      if (ahead > 0) d.addScaledVector(side, (s.dot(side) >= 0 ? 1 : -1) * (1.3 - l) * 1.2);
      else if (l < 0.8) d.addScaledVector(s.normalize(), (0.8 - l) * 1.2);
    }
    // feel ahead for colliders: if the next step is inside a box, slide sideways
    const ahead = p.clone().addScaledVector(d, 0.7);
    for (const c of lib.colliders) if (ahead.x > c.x0 - 0.3 && ahead.x < c.x1 + 0.3 && ahead.z > c.z0 - 0.3 && ahead.z < c.z1 + 0.3 && (c.y1 ?? 5) > 0.3 && !(c.y0 > 1)) {
      const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2, out = new THREE.Vector3(p.x - cx, 0, p.z - cz).normalize();
      d.add(new THREE.Vector3(-out.z, 0, out.x).multiplyScalar(Math.sign(d.x * -out.z + d.z * out.x) || 1)).addScaledVector(out, 0.5);
    }
    d.setY(0).normalize();
    ag.speed += (want - ag.speed) * (1 - Math.exp(-dt * 4));
    let r = Math.atan2(d.x, d.z) - ag.root.rotation.y; r = Math.atan2(Math.sin(r), Math.cos(r));
    // eased turn, capped at ~110 deg/s, and a walker slows a little into a sharp turn
    const maxTurn = 1.9 * dt;
    ag.root.rotation.y += THREE.MathUtils.clamp(r * (1 - Math.exp(-dt * 4)), -maxTurn, maxTurn);
    ag.speed *= 1 - Math.min(0.5, Math.abs(r) * 0.25) * dt * 4;
    const fwd = new THREE.Vector3(Math.sin(ag.root.rotation.y), 0, Math.cos(ag.root.rotation.y));
    p.addScaledVector(fwd, ag.speed * dt);
    return false;
  }
  function pushOut(p, r = 0.26) {
    for (const c of lib.colliders) {
      if ((c.y1 ?? 5) < 0.25 || c.y0 > 1) continue;   // (boxes up on a gallery are not in a walker's way)
      const cx = THREE.MathUtils.clamp(p.x, c.x0, c.x1), cz = THREE.MathUtils.clamp(p.z, c.z0, c.z1);
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 < r * r && d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
    }
  }

  const api = {
    agents,
    head: ag => (ag.head ? ag.head.getWorldPosition(new THREE.Vector3()) : ag.root.position.clone().setY(1.6)),
    chest: ag => (ag.chestB ? ag.chestB.getWorldPosition(new THREE.Vector3()) : ag.root.position.clone().setY(1.25)),
    // a spell point p (radius r) touching this student: a capsule from the shins to the top of the head
    hitTest(ag, p, r = 0.1) {
      const b = ag.root.position, top = api.head(ag).y + 0.12;
      if (p.y < b.y + 0.25 || p.y > top) return false;
      return Math.hypot(p.x - b.x, p.z - b.z) < 0.27 + r;
    },
    // struck by a spell of `kind` cast from `from`
    hit(ag, kind, from) {
      if (ag.gone) return;
      const strong = kind === 'strong' || kind === 'united';
      if (ag.mode !== 'hit') ag.before = ag.mode;
      ag.mode = 'hit'; ag.t = 0; ag.strong = strong; ag.from = from.clone();
      const away = ag.root.position.clone().sub(from).setY(0); if (away.lengthSq() < 1e-4) away.set(0, 0, 1); away.normalize();
      ag.knock = away.clone().multiplyScalar(strong ? 4.2 : 2.0);
      ag.recoilAxis = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), away).normalize();
      ag.recoilAmp = strong ? 0.75 : 0.42; ag.speed = 0;
      play(ag, 'npc_startle_b', 0.06, true); if (ag.cur) ag.cur.timeScale = 1.35;
      // the others close by jump and look
      for (const o of agents) if (o !== ag && !o.gone && o.mode !== 'hit' && o.root.position.distanceTo(ag.root.position) < 5.5) {
        o.look = ag.root.position.clone(); o.lookT = 2.5 + Math.random(); if (o.mode === 'wander') o.wait = Math.max(o.wait, 2.2);
        if (o.mode !== 'flee' && o.mode !== 'cower') { o.startleT = 0.9; play(o, 'npc_startle_a', 0.15, true); }
      }
    },
    // positions for the heroes' collision (radius ~0.3)
    bodies: () => agents.filter(a => !a.gone).map(a => a.root.position),
    // kind: 'emerge' (the wyrm rises), 'slam' (impact at `at`), 'calm' (danger over)
    react(kind, at) {
      for (const ag of agents) {
        if (ag.gone) continue;
        const near = !at || ag.root.position.distanceTo(at) < 14;
        if (kind === 'emerge' && near) {
          ag.mode = 'startle'; ag.t = -Math.random() * 0.6; ag.fleeAfter = Math.random() < 0.6;
          ag.look = at?.clone();
        } else if (kind === 'slam' && near && (ag.mode === 'cower' || ag.mode === 'flee')) {
          if (ag.mode === 'cower') { play(ag, 'npc_startle_b', 0.15, true); ag.reflinch = 0.9; }
        } else if (kind === 'calm' && (ag.mode === 'cower' || ag.mode === 'startle')) {
          ag.mode = 'idle'; play(ag, 'npc_idle_chat_b', 0.8);
        }
      }
    },
    update(dt, { heroes = [] } = {}) {
      const others = [...heroes, ...agents.filter(a => !a.gone).map(a => a.root.position)];
      // conversations: the first of each chatting pair runs it; the speaker gestures (talking clip), the other
      // listens (nods, arms folded), lines heard from where they stand when the player is near
      for (const ag of agents) {
        if (ag.gone || ag.home !== 'chat' || ag.partner == null || agents.indexOf(ag) > ag.partner) continue;
        const o = agents[ag.partner]; if (!o || o.gone) continue;
        if (ag.mode !== 'chat' || o.mode !== 'chat') { ag.conv = null; continue; }
        if (ag.conv) { if ((ag.lineT -= dt) <= 0) nextLine(ag, o); }
        else if ((ag.talkT -= dt) <= 0 && talk.length) {
          const pool = talk.filter(c => c !== ag.lastConv); ag.conv = pool[Math.floor(Math.random() * pool.length)]; ag.lastConv = ag.conv; ag.li = 0; ag.lineT = 0;
        }
      }
      for (const ag of agents) {
        // residents: at home -> the door opens, out they come and walk their round -> back to the door, in, it shuts
        if (ag.res) {
          const R = ag.res;
          if (R.state === 'inside') {
            if ((R.t -= dt) <= 0) {
              lib.openVillageDoor?.(R.door, 3.0); R.state = 'out'; ag.gone = false; ag.root.visible = true; ag.mode = 'wander'; ag.pi = 0; ag.wait = 0.5; ag.speed = 0;
              ag.root.position.copy(R.at); ag.root.rotation.y = Math.atan2(R.out.x, R.out.z); play(ag, 'npc_idle_chat_b', 0);
            }
            continue;
          }
          if (R.state === 'out' && ag.mode === 'wander') {   // the round ends when the walk wraps from its last point (the doorstep)
            if (R.prevPi === ag.path.length - 1 && ag.pi === 0) { R.state = 'home'; lib.openVillageDoor?.(R.door, 3.0); }
            R.prevPi = ag.pi;
          }
          if (R.state === 'home') {
            const ok = steer(ag, R.at, speedOf(ag, ag.walkName) * 0.8, dt, others, 0.25);
            play(ag, ag.walkName, 0.3);
            if (ok) { R.state = 'inside'; R.t = 25 + Math.random() * 35; ag.gone = true; ag.root.visible = false; }
            ag.mixer.update(dt); continue;
          }
        }
        if (ag.gone) continue;
        ag.t += dt;
        // villagers greet Harry: the first time he comes close they look at him and wave
        if (/villager/.test(ag.kind) && ag.K.clips.npc_wave && heroes[0] && !ag.waved && ag.mode !== 'flee' && ag.root.position.distanceTo(heroes[0]) < 3.4) {
          ag.waved = true; ag.waving = ag.K.clips.npc_wave.duration / ag.rate - 0.3; play(ag, 'npc_wave', 0.3, true);
          ag.look = heroes[0].clone(); ag.lookT = 3; if (ag.mode === 'wander') ag.wait = Math.max(ag.wait, 2.6);
        }
        if (ag.waving && (ag.waving -= dt) <= 0) { ag.waving = 0; play(ag, ag.mode === 'wander' && ag.wait <= 0 ? ag.walkName : baseClip(ag), 0.5); }
        if (heroes[0] && ag.waved && ag.root.position.distanceTo(heroes[0]) > 12) ag.waved = false;
        if (ag.mode === 'read' && ag.K.clips.browse_shelf) {
          if (ag.shelfing) { if ((ag.shelfing -= dt) <= 0) { ag.shelfing = 0; play(ag, baseClip(ag), 0.6); ag.shelfT = 18 + Math.random() * 25; } }
          else if ((ag.shelfT -= dt) <= 0) { play(ag, 'browse_shelf', 0.5, true); ag.shelfing = ag.K.clips.browse_shelf.duration / ag.rate - 0.4; }
        }
        if (ag.mode === 'wander' && ag.path?.length) {
          if (ag.wait > 0) {
            // stopping: keep the walk going (slowing with the body) until nearly still, then the idle
            ag.wait -= dt; ag.speed *= Math.exp(-dt * 5);
            if (ag.speed < 0.25) play(ag, 'npc_idle_chat_b', 0.5);
            else ag.root.position.addScaledVector(new THREE.Vector3(Math.sin(ag.root.rotation.y), 0, Math.cos(ag.root.rotation.y)), ag.speed * dt);
          } else {
            play(ag, ag.walkName, 0.4);
            // corners are rounded a little: the next waypoint is taken 0.7 m before reaching this one (more cut the
            // arcade's corner columns); a stop waits for arrival
            const stopHere = ag.stopNext ??= Math.random() < 0.25;
            if (steer(ag, ag.path[ag.pi], speedOf(ag, ag.curName) * ag.rate, dt, others, stopHere ? 0.4 : 0.7)) {
              ag.pi = (ag.pi + 1) % ag.path.length; if (stopHere) ag.wait = 2 + Math.random() * 4; ag.stopNext = null;
            }
          }
        } else if (ag.mode === 'startle') {
          if (ag.t > 0 && ag.curName !== 'npc_startle_a') play(ag, 'npc_startle_a', 0.15, true);
          if (ag.look) { const d = ag.look.clone().sub(ag.root.position); let r = Math.atan2(d.x, d.z) - ag.root.rotation.y; r = Math.atan2(Math.sin(r), Math.cos(r)); ag.root.rotation.y += r * (1 - Math.exp(-dt * 5)); }
          if (ag.t > 1.6) {
            if (ag.fleeAfter && lib.npc.exits?.length) {
              ag.mode = 'flee'; ag.exit = lib.npc.exits.reduce((b, e) => e.distanceTo(ag.root.position) < b.distanceTo(ag.root.position) ? e : b);
              play(ag, 'npc_flee_b', 0.25);
            } else { ag.mode = 'cower'; play(ag, 'npc_cower_a', 0.3, true); }
          }
        } else if (ag.mode === 'hit') {
          // knocked back (sliding to a stop), turning to face whoever did it once the jolt is over
          ag.root.position.addScaledVector(ag.knock, dt); ag.knock.multiplyScalar(Math.exp(-dt * (ag.strong ? 4 : 6)));
          if (ag.t > 0.35) { const d = ag.from.clone().sub(ag.root.position); let r = Math.atan2(d.x, d.z) - ag.root.rotation.y; r = Math.atan2(Math.sin(r), Math.cos(r)); ag.root.rotation.y += r * (1 - Math.exp(-dt * 3)); }
          if (ag.strong && ag.t > 0.8 && ag.curName !== 'npc_cower_a') play(ag, 'npc_cower_a', 0.35, true);
          if (ag.t > (ag.strong ? 3.4 : 1.9)) {
            ag.mode = ag.before ?? ag.home; ag.wait = ag.mode === 'wander' ? 1.5 : 0;
            ag.look = ag.from.clone(); ag.lookT = 2.2;   // a glare back at the caster
            play(ag, baseClip(ag), 0.6);
          }
        } else if (ag.mode === 'flee') {
          if (steer(ag, ag.exit, speedOf(ag, 'npc_flee_b') * 1.05, dt, others)) { ag.gone = true; ag.root.visible = false; if (ag.book) ag.book.visible = false; }
        } else {
          ag.speed *= Math.exp(-dt * 6);
          if (ag.reflinch > 0 && (ag.reflinch -= dt) <= 0 && ag.mode === 'cower') play(ag, 'npc_cower_a', 0.3, true);
          // chatting pairs keep facing each other
          if (ag.mode === 'chat' && ag.partner != null) { const o = agents[ag.partner]; if (o) { const d = o.root.position.clone().sub(ag.root.position); let r = Math.atan2(d.x, d.z) - ag.root.rotation.y; r = Math.atan2(Math.sin(r), Math.cos(r)); ag.root.rotation.y += r * (1 - Math.exp(-dt * 2)); } }
        }
        // onlookers: hold the startle a moment, then go back to their clip, facing what happened for a while
        if (ag.startleT > 0 && (ag.startleT -= dt) <= 0 && ag.mode !== 'hit' && ag.mode !== 'startle' && ag.mode !== 'cower' && ag.mode !== 'flee') play(ag, ag.mode === 'wander' && ag.wait <= 0 ? ag.walkName : baseClip(ag), 0.5);
        if (ag.lookT > 0 && ag.mode !== 'startle') {
          ag.lookT -= dt;
          if (ag.mode !== 'wander' || ag.wait > 0) { const d = ag.look.clone().sub(ag.root.position); let r = Math.atan2(d.x, d.z) - ag.root.rotation.y; r = Math.atan2(Math.sin(r), Math.cos(r)); ag.root.rotation.y += r * (1 - Math.exp(-dt * 3)); }
          if (ag.lookT <= 0 && ag.home !== 'wander' && ag.face != null && ag.mode === ag.home) ag.turnBack = true;
        }
        if (ag.turnBack) { let r = ag.face - ag.root.rotation.y; r = Math.atan2(Math.sin(r), Math.cos(r)); ag.root.rotation.y += r * (1 - Math.exp(-dt * 1.5)); if (Math.abs(r) < 0.02) ag.turnBack = false; }
        // a reader / chatter knocked off their spot drifts back to it once they've recovered
        if (ag.mode === ag.home && ag.home !== 'wander' && ag.t > 0.5) { const back = ag.at.clone().sub(ag.root.position).setY(0); if (back.length() > 0.05) ag.root.position.addScaledVector(back, Math.min(1, dt * 0.8)); }
        pushOut(ag.root.position);
        // walking / running legs play at the body's real speed (no gliding while speeding up, slowing or turning)
        if (ag.cur && /walk|flee/.test(ag.curName)) ag.cur.timeScale = THREE.MathUtils.clamp(ag.speed / speedOf(ag, ag.curName), 0.2, 1.5);   // steps match the ground speed
        // far from the player (the village green, the end of the lane): animate at a third of the frame rate
        ag.lodAcc = (ag.lodAcc ?? 0) + dt;
        const far = heroes[0] && ag.root.position.distanceTo(heroes[0]) > 35;
        if (!far || (ag.lodTick = ((ag.lodTick ?? Math.floor(Math.random() * 3)) + 1) % 3) === 0) { ag.mixer.update(ag.lodAcc); ag.lodAcc = 0; }
        // level the head: remove the clip's baked-in upward tilt (not while startled: looking up at the wyrm is the point)
        const want = ag.curName === 'npc_startle_a' ? 0 : (ag.K.tilt?.[ag.curName] ?? 0);
        ag.tiltNow += (want - ag.tiltNow) * (1 - Math.exp(-dt * 3));
        levelHead(ag, ag.tiltNow);
        // the blow: the upper body snaps away from it and recovers (spine 40%, chest 60%), on top of the clip
        if (ag.mode === 'hit' && ag.recoilAxis) {
          const env = ag.t < 0.07 ? ag.t / 0.07 : Math.exp(-(ag.t - 0.07) * (ag.strong ? 2.8 : 4.5));
          for (const [b, k] of [[ag.spine, 0.4], [ag.chestB !== ag.spine ? ag.chestB : null, 0.6]]) {
            if (!b) continue;
            const wq = b.getWorldQuaternion(new THREE.Quaternion()), pq = b.parent.getWorldQuaternion(new THREE.Quaternion());
            b.quaternion.copy(pq.invert().multiply(new THREE.Quaternion().setFromAxisAngle(ag.recoilAxis, ag.recoilAmp * k * env).multiply(wq))); b.updateMatrixWorld(true);
          }
        }
        poseBook(ag);
      }
    },
  };
  return api;
}
