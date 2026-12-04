// Grid pathfinding for the AI characters (Draco): the level's box colliders, grown by a body radius, mark blocked
// cells; A* (8-way, no corner cutting) finds a route and line-of-sight smoothing turns it into a few straight legs.
// Without this, a goal on the far side of a table / flower bed / bench left Draco pressed against it, and any scene
// waiting for her to arrive never went on.
import * as THREE from 'three';

export function createNav(lib, { cell = 0.2, radius = 0.34 } = {}) {
  const b = lib.bounds;
  const W = Math.max(1, Math.ceil((b.x1 - b.x0) / cell)), H = Math.max(1, Math.ceil((b.z1 - b.z0) / cell));
  const blocked = new Uint8Array(W * H);
  const cx = i => b.x0 + (i + 0.5) * cell, cz = j => b.z0 + (j + 0.5) * cell;
  // exactly what main.js collide() pushes against (low kerbs and flower beds too, or the path runs into them)
  // ground level only: boxes up on a gallery don't block, and navBlockers (a stair's footprint) keep the AI off the stairs
  const solid = (lib.colliders || []).filter(c => !(c.y0 > 1)).concat(lib.navBlockers ?? []);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = cx(i), z = cz(j);
    if (x < b.x0 + radius || x > b.x1 - radius || z < b.z0 + radius || z > b.z1 - radius) { blocked[j * W + i] = 1; continue; }
    for (const c of solid) {
      const qx = Math.max(c.x0, Math.min(x, c.x1)), qz = Math.max(c.z0, Math.min(z, c.z1));
      if ((x - qx) ** 2 + (z - qz) ** 2 < radius * radius) { blocked[j * W + i] = 1; break; }
    }
  }
  const toCell = p => [Math.max(0, Math.min(W - 1, Math.floor((p.x - b.x0) / cell))), Math.max(0, Math.min(H - 1, Math.floor((p.z - b.z0) / cell)))];
  const free = (i, j) => i >= 0 && j >= 0 && i < W && j < H && !blocked[j * W + i];
  function nearestFree(i, j) {
    if (free(i, j)) return [i, j];
    for (let r = 1; r < 40; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
      if (free(i + di, j + dj)) return [i + di, j + dj];
    }
    return null;
  }
  // straight walk between two points stays in free cells
  function clear(a, c) {
    const d = Math.hypot(c.x - a.x, c.z - a.z), n = Math.max(1, Math.ceil(d / (cell * 0.5)));
    for (let k = 0; k <= n; k++) { const t = k / n, [i, j] = toCell({ x: a.x + (c.x - a.x) * t, z: a.z + (c.z - a.z) * t }); if (!free(i, j)) return false; }
    return true;
  }
  function path(from, to) {
    const s = nearestFree(...toCell(from)), g = nearestFree(...toCell(to));
    if (!s || !g) return [to.clone()];
    const end = free(...toCell(to)) ? to.clone().setY(0) : new THREE.Vector3(cx(g[0]), 0, cz(g[1]));
    if (clear(from, end)) return [end];
    const N = W * H, gs = new Float32Array(N).fill(Infinity), came = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const si = s[1] * W + s[0], gi = g[1] * W + g[0];
    const hfn = k => { const dx = Math.abs((k % W) - g[0]), dz = Math.abs(((k / W) | 0) - g[1]); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    const open = [[hfn(si), si]]; gs[si] = 0;
    let found = false, it = 0;
    while (open.length && it++ < 40000) {
      let bi = 0; for (let k = 1; k < open.length; k++) if (open[k][0] < open[bi][0]) bi = k;
      const [, cur] = open[bi]; open[bi] = open[open.length - 1]; open.pop();
      if (closed[cur]) continue; closed[cur] = 1;
      if (cur === gi) { found = true; break; }
      const ci = cur % W, cj = (cur / W) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ci + di, nj = cj + dj; if (!free(ni, nj)) continue;
        if (di && dj && (!free(ci + di, cj) || !free(ci, cj + dj))) continue;   // no corner cutting
        const nk = nj * W + ni, ng = gs[cur] + (di && dj ? 1.414 : 1);
        if (ng < gs[nk]) { gs[nk] = ng; came[nk] = cur; open.push([ng + hfn(nk), nk]); }
      }
    }
    if (!found) return [end];
    const cells = []; for (let k = gi; k !== -1; k = came[k]) cells.push(k);
    cells.reverse();
    const pts = cells.map(k => new THREE.Vector3(cx(k % W), 0, cz((k / W) | 0)));
    pts[pts.length - 1] = end;
    // smoothing: from each kept point jump to the farthest point still in plain sight
    const out = []; let a = new THREE.Vector3(from.x, 0, from.z), idx = 0;
    while (idx < pts.length - 1) {
      let far = idx + 1;
      for (let k = pts.length - 1; k > idx; k--) if (clear(a, pts[k])) { far = k; break; }
      out.push(pts[far]); a = pts[far]; idx = far;
    }
    if (!out.length) out.push(end);
    return out;
  }
  return { path, clear, free: p => free(...toCell(p)), W, H, cell };
}

// Follows a goal along nav paths: call step(pos, goal, dt) each frame; returns the point to head for now.
// Replans when the goal moves or every second; reports `stuck` seconds without progress toward the goal.
export function createFollower(nav) {
  let route = [], lastGoal = new THREE.Vector3(1e9, 0, 1e9), replanT = 0, best = Infinity, noProgress = 0;
  return {
    get stuck() { return noProgress; },
    // at the goal, or at the closest reachable spot to it (a seat inside a bench's collider, a spot in a flower bed)
    arrived: false,
    reset() { route = []; lastGoal.set(1e9, 0, 1e9); best = Infinity; noProgress = 0; },
    step(pos, goal, dt, moving) {
      replanT -= dt;
      if (lastGoal.distanceTo(goal) > 0.4) { best = Infinity; noProgress = 0; }   // a new goal: progress counts afresh
      if (!route.length || replanT <= 0 || lastGoal.distanceTo(goal) > 0.4) { route = nav.path(pos, goal); lastGoal.copy(goal); replanT = 1.0; }
      while (route.length > 1 && Math.hypot(route[0].x - pos.x, route[0].z - pos.z) < 0.3) route.shift();
      const d = Math.hypot(goal.x - pos.x, goal.z - pos.z);
      const last = route[route.length - 1];
      this.arrived = d < 0.45 || (route.length <= 1 && last && Math.hypot(last.x - pos.x, last.z - pos.z) < 0.35);
      if (!moving || d < 0.5) { best = d; noProgress = 0; }
      else if (d < best - 0.25) { best = d; noProgress = 0; }
      else noProgress += dt;
      return route[0] ?? goal;
    },
  };
}
