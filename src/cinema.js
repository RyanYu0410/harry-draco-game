// Movie-style talk scenes: letterbox bars, HUD hidden, player control locked, and a camera that CUTS between
// shots each line (over-the-shoulder, close-up, two-shot, wide), with a slow push-in and a little handheld drift.
// Beats: { who, text, secs, gesture, shot } for lines, or { action(), wait: () => bool, shot } for staging.
// Space / E / click skips to the next line.
import * as THREE from 'three';
import { segBox } from './camera.js';

const UP = new THREE.Vector3(0, 1, 0);

export function createCinema({ camera, chars, ui, lib = null }) {
  const C = { active: false, beat: null, t: 0, queue: [], resolve: null, shot: null, shotT: 0, lastSpeaker: null, fov: 45, baseFov: camera.fov };
  const bars = [document.getElementById('lbTop'), document.getElementById('lbBot')];
  const head = (c, k = 1.5) => c.root.position.clone().add(new THREE.Vector3(0, k, 0));
  const other = c => (c === chars.Harry ? chars.Draco : chars.Harry);

  // a shot is a function of the scene at that moment -> { pos, look, fov }
  function shotFor(kind, speaker) {
    const A = speaker, B = other(speaker);
    const a = A.root.position, b = B.root.position;
    const ab = b.clone().sub(a).setY(0); if (ab.lengthSq() < 1e-4) ab.set(0, 0, 1); ab.normalize();
    const side = new THREE.Vector3().crossVectors(UP, ab).normalize();   // a consistent screen side (180-degree rule)
    const sideSign = C.sideSign;
    // eye height from the real head bone, so seated / crouched characters are framed right (fallback: standing)
    const eye = c => { const hb = c.bone?.('Head'); return hb ? hb.getWorldPosition(new THREE.Vector3()).y - c.root.position.y + 0.08 : (c === chars.Draco ? 1.45 : 1.55); };
    const hA = eye(A), hB = eye(B);
    // side by side, facing the same way (a bench): cover them from the front, not along the line between them
    const fwd = c => new THREE.Vector3(Math.sin(c.root.rotation.y), 0, Math.cos(c.root.rotation.y));
    const fa = fwd(A), fb = fwd(B);
    if (fa.dot(fb) > 0.6 && typeof kind === 'string') {
      const f = fa.clone().add(fb).normalize(), mid = a.clone().lerp(b, 0.5), ey = (hA + hB) / 2;
      switch (kind) {
        case 'ots': {   // in front of the listener, past their shoulder, onto the speaker three-quarter
          const pos = b.clone().addScaledVector(f, 1.0).addScaledVector(ab, 0.45).setY(hB + 0.1);
          return { pos, look: head(A, hA - 0.02), fov: 32 };
        }
        case 'close': {
          const pos = a.clone().addScaledVector(f, 1.15).addScaledVector(ab, 0.3).setY(hA + 0.03);
          return { pos, look: head(A, hA), fov: 26 };
        }
        case 'two': return { pos: mid.clone().addScaledVector(f, 2.15).setY(ey + 0.32), look: mid.clone().setY(ey - 0.2), fov: 40 };   // a touch high: over the flowers in front of a bench
        case 'wide': return { pos: mid.clone().addScaledVector(f, 5.0).addScaledVector(side, 1.6 * sideSign).setY(ey + 1.0), look: mid.clone().setY(ey - 0.3), fov: 44 };
        case 'crane': return { pos: mid.clone().addScaledVector(f, 8).addScaledVector(side, 3 * sideSign).setY(6.5), look: mid.clone().setY(ey - 0.4), fov: 46, crane: true };
      }
    }
    switch (kind) {
      case 'ots': {   // over the listener's shoulder onto the speaker
        const pos = b.clone().addScaledVector(ab, 0.6).addScaledVector(side, 0.42 * sideSign).setY(hB + 0.12);
        return { pos, look: head(A, hA - 0.02), fov: 34 };
      }
      case 'close': {   // tight on the speaker, slightly off-axis
        const pos = a.clone().addScaledVector(ab, 1.05).addScaledVector(side, 0.32 * sideSign).setY(hA + 0.02);
        return { pos, look: head(A, hA), fov: 26 };
      }
      case 'two': {   // both in profile
        const mid = a.clone().lerp(b, 0.5);
        const ey = (hA + hB) / 2;
        return { pos: mid.clone().addScaledVector(side, 2.6 * sideSign).setY(ey - 0.05), look: mid.clone().setY(ey - 0.15), fov: 38 };
      }
      case 'wide': {
        const mid = a.clone().lerp(b, 0.5);
        return { pos: mid.clone().addScaledVector(side, 5.2 * sideSign).addScaledVector(ab, -1.5).setY(2.4), look: mid.clone().setY(1.2), fov: 44 };
      }
      case 'crane': {   // establishing: high and wide, slowly descending (see update)
        const mid = a.clone().lerp(b, 0.5);
        return { pos: mid.clone().addScaledVector(side, 8 * sideSign).addScaledVector(ab, -4).setY(6.5), look: mid.clone().setY(1.0), fov: 46, crane: true };
      }
      default: return kind;   // a custom { pos, look, fov }
    }
  }

  function cut(kind, speaker) { C.shot = { kind, speaker }; C.shotT = 0; }

  function next() {
    const b = C.queue.shift();
    if (!b) { stop(); return; }
    C.beat = b; C.t = 0;
    if (b.action) b.action();
    if (b.text) {
      const sp = chars[b.who];
      // the line holds at least as long as its recording (ui.say returns the time it stays up)
      const up = ui.say(b.who, b.text, (b.secs ?? 3.2) + 0.3);
      b.secs = Math.max(b.secs ?? 3.2, up - 0.15);
      if (b.gesture) sp.gesture(b.gesture);
      // faces: the speaker's expression for this line, and the listener's reaction
      if (b.face) sp.face?.setEmotion(b.face, (b.secs ?? 3.2) + 0.8);
      if (b.react) other(sp).face?.setEmotion(b.react, (b.secs ?? 3.2) + 1.2);
      // the listener answers with the body too: a nod for agreement / warmth, a laugh at a joke (if free)
      const lis = other(sp), rg = b.listen ?? ({ smile: 'nod', tender: 'nod', soft: 'nod' }[b.react] ?? (b.react === 'laugh' ? 'laugh' : null));
      if (rg && !lis.busy && lis.has?.(rg)) setTimeout(() => { if (!lis.busy) lis.gesture(rg, { rate: 1.1 }); }, 500 + Math.random() * 600);
      // default coverage: alternate over-the-shoulder / close-up on the speaker, re-cut on speaker change
      const kind = b.shot ?? (C.lastSpeaker === b.who ? 'close' : 'ots');
      cut(kind, sp); C.lastSpeaker = b.who;
    } else if (b.shot) cut(b.shot, chars[b.on ?? 'Harry']);
  }
  function stop() {
    C.active = false; C.beat = null; document.body.classList.remove('cine');
    for (const el of bars) el.style.height = '0';
    camera.fov = C.baseFov; camera.updateProjectionMatrix();
    const r = C.resolve; C.resolve = null; r && r();
  }

  addEventListener('keydown', e => { if (C.active && (e.code === 'Space' || e.code === 'KeyE' || e.code === 'Enter')) { e.preventDefault(); e.stopImmediatePropagation(); skip(); } }, true);
  addEventListener('pointerdown', () => { if (C.active) skip(); }, true);
  function skip() { if (C.beat && C.beat.text) next(); }

  return Object.assign(C, {
    // play a scene; resolves when the last beat ends
    play(beats, { side = 1 } = {}) {
      C.queue = beats.slice(); C.active = true; C.lastSpeaker = null; C.sideSign = side;
      document.body.classList.add('cine');
      for (const el of bars) el.style.height = '11vh';
      return new Promise(res => { C.resolve = res; next(); });
    },
    // drive the camera; returns true when it took the camera this frame
    update(dt) {
      if (!C.active) return false;
      C.t += dt; C.shotT += dt;
      const b = C.beat;
      if (b) {
        const done = b.text ? C.t >= (b.secs ?? 3.2) : b.wait ? b.wait() || C.t > (b.max ?? 12) : C.t >= (b.secs ?? 0);
        if (done) next();
      }
      if (!C.active || !C.shot) return C.active;
      const s = shotFor(C.shot.kind, C.shot.speaker);
      // keep the lens out of walls and furniture: pull the camera toward its subject until the line of sight is clear
      if (lib?.colliders) { let fr = 1; for (const c of lib.colliders) if ((c.y1 ?? 5) > 0.5) fr = Math.min(fr, segBox(s.look, s.pos, c, 0.15)); if (fr < 1) s.pos = s.look.clone().lerp(s.pos, Math.max(0.25, fr - 0.05)); }
      if (lib?.clampCamera) lib.clampCamera(s.pos, s.look);
      // never inside a person: anyone standing where the lens would be (a third character, a student, the listener
      // when the two stand very close) pushes it out sideways to just clear of their body
      for (const p of C.bodies?.() ?? []) {
        if (s.pos.y < p.y - 0.1 || s.pos.y > p.y + 1.95) continue;
        const dx = s.pos.x - p.x, dz = s.pos.z - p.z, dd = Math.hypot(dx, dz);
        if (dd < 0.4) { const k = dd > 1e-3 ? 0.42 / dd : 0; if (k) { s.pos.x = p.x + dx * k; s.pos.z = p.z + dz * k; } else s.pos.x += 0.42; }
      }
      // slow push-in + handheld drift
      const k = Math.min(1, C.shotT / 6);
      const dir = s.look.clone().sub(s.pos);
      const pos = s.pos.clone().addScaledVector(dir, s.crane ? 0.45 * (1 - Math.pow(1 - k, 2)) : 0.06 * k);
      if (s.crane) pos.y -= 3.5 * (1 - Math.pow(1 - k, 2));
      const tt = performance.now() / 1000;
      pos.x += Math.sin(tt * 0.7) * 0.012; pos.y += Math.sin(tt * 1.1 + 1) * 0.008;
      camera.position.copy(pos); camera.lookAt(s.look);
      if (camera.fov !== s.fov) { camera.fov = s.fov; camera.updateProjectionMatrix(); }
      return true;
    },
    // who should face whom during the scene
    get speaking() { return C.beat?.who ? chars[C.beat.who] : null; },
  });
}
