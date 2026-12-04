// Third-person camera rig: an orbit over the player's shoulder with the things a shipped game's camera does.
//  - Collision: the boom (head -> camera) is tested against the level's box colliders and bounds; the camera pulls in
//    fast when something gets between it and the player and eases back out slowly, so it never pops.
//  - Spring-damped follow with look-ahead along the player's motion.
//  - Field of view breathes with the action: wider when running or in a fight, tighter while aiming a cast.
//  - Shake is smooth noise (not per-frame jitter); impacts kick the camera away from where they happened, with a
//    little roll, and settle like a spring; casting a spell gives a short recoil.
import * as THREE from 'three';

const n1 = t => Math.sin(t * 1.7) * 0.6 + Math.sin(t * 3.1 + 1.3) * 0.3 + Math.sin(t * 5.3 + 2.1) * 0.1;   // smooth noise

// first hit of the segment a -> b against an axis-aligned box (y from 0 to y1), as a fraction of the segment, or 1
export function segBox(a, b, c, pad) {
  let t0 = 0, t1 = 1;
  const lo = [c.x0 - pad, c.y0 != null ? c.y0 - pad : 0, c.z0 - pad], hi = [c.x1 + pad, (c.y1 ?? 4.8) + pad, c.z1 + pad];
  const A = [a.x, a.y, a.z], D = [b.x - a.x, b.y - a.y, b.z - a.z];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(D[i]) < 1e-9) { if (A[i] < lo[i] || A[i] > hi[i]) return 1; continue; }
    let u = (lo[i] - A[i]) / D[i], v = (hi[i] - A[i]) / D[i]; if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return 1;
  }
  return t0 > 0 ? t0 : 1;   // starting inside a box (the player against a wall) does not count
}

export function createCameraRig({ camera, lib, baseFov = 45 }) {
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), vel = new THREE.Vector3();
  let boom = 3.4, fov = baseFov, t = 0, first = true, shoulder = 1;
  const kick = new THREE.Vector3(), kickV = new THREE.Vector3();
  let roll = 0, rollV = 0, recoil = 0, shakeAmt = 0;
  return {
    snap() { first = true; },
    // a blow at world point `from` with strength k (0..1): the camera is shoved away from it and springs back
    impact(from, k) {
      const d = pos.clone().sub(from).setY(0); if (d.lengthSq() < 1e-6) d.set(0, 0, 1);
      kickV.addScaledVector(d.normalize(), 2.2 * k); kickV.y += 0.8 * k;
      rollV += (Math.random() < 0.5 ? -1 : 1) * 0.35 * k;
    },
    recoil(k = 1) { recoil = Math.max(recoil, k); },
    shake(s) { shakeAmt = Math.max(shakeAmt, s); },
    // o: { head (Vector3), yaw, pitch, dist, velocity (Vector3, m/s), running, aiming, fight, shake (from magic),
    //      bodies: [Vector3] other people's feet (students): kept out of the boom like walls;
    //      near: [Vector3] the companion: the lens never ends up inside her }
    update(dt, o) {
      t += dt;
      shakeAmt = Math.max(shakeAmt * Math.exp(-dt * 5), o.shake ?? 0);
      // desired boom direction from the orbit angles, with the shoulder offset to the right
      const dir = new THREE.Vector3(Math.sin(o.yaw) * Math.cos(o.pitch), Math.sin(o.pitch), Math.cos(o.yaw) * Math.cos(o.pitch));
      const side = new THREE.Vector3(Math.cos(o.yaw), 0, -Math.sin(o.yaw)).multiplyScalar(o.aiming ? 0.5 : 0.35);
      // collision: how far along the boom (from pivot pv) can the camera go?
      const reach = pv => {
        const want = pv.clone().addScaledVector(dir, o.dist);
        let frac = 1;
        for (const c of lib.colliders) frac = Math.min(frac, segBox(pv, want, c, 0.18));
        for (const c of lib.camBlockers ?? []) frac = Math.min(frac, segBox(pv, want, c, 0.12));   // camera-only (a wall over a door)
        for (const b of o.bodies ?? []) frac = Math.min(frac, segBox(pv, want, { x0: b.x - 0.26, x1: b.x + 0.26, z0: b.z - 0.26, z1: b.z + 0.26, y0: b.y, y1: b.y + 1.85 }, 0.08));   // other people
        const b = lib.bounds;
        if (b) {   // the level's outer walls
          for (const [p, w, lo, hi] of [[pv.x, want.x, b.x0 + 0.15, b.x1 - 0.15], [pv.z, want.z, b.z0 + 0.15, b.z1 - 0.15]]) {
            if (w < lo && p > lo) frac = Math.min(frac, (p - lo) / (p - w));
            if (w > hi && p < hi) frac = Math.min(frac, (hi - p) / (w - p));
          }
        }
        if (want.y < 0.35 && pv.y > 0.35) frac = Math.min(frac, (pv.y - 0.35) / (pv.y - want.y));
        return frac;
      };
      // over the shoulder, unless only the shoulder line is blocked (a door jamb beside the player): then the camera
      // slides in behind the head instead of being pulled in close
      const fS = reach(o.head.clone().add(side)), fC = fS < 1 ? reach(o.head) : 1;
      const shWant = fC > fS + 0.05 ? 0 : 1;
      shoulder += (shWant - shoulder) * (1 - Math.exp(-dt * 6)); if (first) shoulder = shWant;
      const pivot = o.head.clone().addScaledVector(side, shoulder), frac = shWant ? fS : fC;
      const allowed = Math.max(0.6, o.dist * frac);
      boom += (allowed - boom) * (1 - Math.exp(-dt * (allowed < boom ? 30 : 2.5)));   // in fast, out slow
      if (first) boom = allowed;
      const target = pivot.clone().addScaledVector(dir, boom);
      // the companion (Draco) walks right behind the player: she doesn't block the view like a wall, but the lens
      // must never end up inside her, so it slides in along the boom just past her
      for (const b of o.near ?? []) {
        for (let k = 0; k < 6; k++) {
          const dx = target.x - b.x, dz = target.z - b.z;
          if (Math.hypot(dx, dz) > 0.36 || target.y < b.y - 0.1 || target.y > b.y + 1.9) break;
          target.addScaledVector(dir, -0.18);
        }
      }
      lib.clampCamera?.(target, o.head);
      // spring follow; the look point leads the motion a little
      const lead = (o.velocity ?? new THREE.Vector3()).clone().setY(0).multiplyScalar(0.18);
      const lookWant = pivot.clone().add(lead); if (o.fight) lookWant.y += 0.3;
      if (first) { pos.copy(target); look.copy(lookWant); vel.set(0, 0, 0); first = false; }
      const k = 1 - Math.exp(-dt * 12);
      pos.lerp(target, k); look.lerp(lookWant, 1 - Math.exp(-dt * 9));
      // impact spring (stiff, damped) and roll
      kickV.addScaledVector(kick, -120 * dt); kickV.multiplyScalar(Math.exp(-dt * 11)); kick.addScaledVector(kickV, dt);
      rollV += -roll * 90 * dt; rollV *= Math.exp(-dt * 9); roll += rollV * dt;
      recoil *= Math.exp(-dt * 7);
      // field of view: run wider, aim tighter, a fight a touch wider; recoil punches it out briefly
      const fovWant = baseFov + (o.running ? 5 : 0) + (o.fight ? 3 : 0) - (o.aiming ? 4 : 0) + recoil * 3;
      fov += (fovWant - fov) * (1 - Math.exp(-dt * 4));
      camera.fov = fov; camera.updateProjectionMatrix();
      // handheld drift + shake as smooth noise
      const hand = 0.004 + (o.fight ? 0.004 : 0) + shakeAmt * 0.6;
      const jitter = new THREE.Vector3(n1(t * 1.1) * hand, n1(t * 1.3 + 4) * hand * 0.8, 0);
      camera.position.copy(pos).add(kick).add(new THREE.Vector3(n1(t * 9) * shakeAmt * 0.4, n1(t * 11 + 2) * shakeAmt * 0.4, n1(t * 10 + 5) * shakeAmt * 0.3));
      camera.lookAt(look.clone().add(jitter).addScaledVector(dir, -recoil * 0.08));
      camera.rotateZ(roll + n1(t * 0.7 + 9) * hand * 0.5);
    },
  };
}
