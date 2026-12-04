// Grass: instanced tufts of tapered blades that sway in the wind. Each tuft is a handful of curved blades (3 segments
// each) round a point; the blades bend more toward the tip, the wind is a travelling gust (world-space phase, so the
// field ripples rather than every tuft nodding in step). Normals point mostly up so the blades light like a lawn
// rather than flickering cards. Instance colours vary the green; the base is darker (self-shadowing in the turf).
import * as THREE from 'three';

function tuftGeometry({ blades = 7, radius = 0.09, seed = 1 } = {}) {
  let s = seed >>> 0; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pos = [], nor = [], col = [], idx = [];
  const SEG = 3;
  for (let b = 0; b < blades; b++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * radius;
    const bx = Math.cos(a) * d, bz = Math.sin(a) * d;
    const h = 0.55 + r() * 0.45, w = 0.012 + r() * 0.01;   // height is scaled per instance (unit tuft ~1)
    const face = r() * Math.PI, lean = (r() - 0.3) * 0.5, leanDir = a + (r() - 0.5);
    const fx = Math.cos(face), fz = Math.sin(face);   // blade width direction
    const v0 = pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG, y = t * h, bend = lean * t * t * h;
      const cx = bx + Math.cos(leanDir) * bend, cz = bz + Math.sin(leanDir) * bend, ww = w * (1 - t * 0.92);
      pos.push(cx - fx * ww, y, cz - fz * ww, cx + fx * ww, y, cz + fz * ww);
      const ny = 0.85; nor.push(-fz * 0.3, ny, fx * 0.3, fz * 0.3, ny, -fx * 0.3);
      const k = 0.35 + 0.65 * t; col.push(k, k, k, k, k, k);
    }
    for (let i = 0; i < SEG; i++) { const a0 = v0 + i * 2; idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

// spots: array of { x, z, h (tuft height m), s (spread scale) }; colours: base greens to pick from
export function createGrass(group, spots, { colors = [0x5d8a34, 0x6f9a3c, 0x4f7a2c, 0x7d9c45, 0x8a9a4a], wind = new THREE.Vector2(0.8, 0.45), strength = 1 } = {}) {
  const geo = tuftGeometry({ seed: 7 });
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  const uniforms = { uTime: { value: 0 }, uWind: { value: wind.clone().normalize() }, uStrength: { value: strength } };
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = 'uniform float uTime; uniform vec2 uWind; uniform float uStrength;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        vec2 wp = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        float ph = dot(wp, uWind) * 0.55 - uTime * 1.7;
        float gust = 0.55 + 0.45 * sin(ph) * sin(ph * 0.37 + 1.3) + 0.15 * sin(uTime * 4.1 + wp.x * 3.1 + wp.y * 2.3);
        float k = position.y * position.y * 0.32 * uStrength * gust;
        transformed.x += uWind.x * k; transformed.z += uWind.y * k; transformed.y -= k * k * 0.5;
      }`);
  };
  const im = new THREE.InstancedMesh(geo, mat, spots.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  let s = 12345; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  spots.forEach((p, i) => {
    q.setFromAxisAngle(up, r() * Math.PI * 2);
    m4.compose(new THREE.Vector3(p.x, 0, p.z), q, new THREE.Vector3(p.s ?? 1, p.h, p.s ?? 1));
    im.setMatrixAt(i, m4);
    c.setHex(colors[Math.floor(r() * colors.length)]).multiplyScalar(0.85 + r() * 0.3);
    im.setColorAt(i, c);
  });
  im.receiveShadow = true; im.castShadow = false; im.frustumCulled = false;
  group.add(im);
  return { mesh: im, update(t) { uniforms.uTime.value = t; } };
}
