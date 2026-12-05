// Real eyes (tools/blender/eyes_build.py): two eyeball meshes parented to the head bone, plus a lash mesh.
// Look: a painted-in-code eye texture (sclera with faint veins and pink corners, a dark limbal ring, iris fibres in the
// character's iris colour, a collarette, the pupil), a wet glossy cornea (clearcoat), and the upper lid's shadow.
// Motion: the eyes turn toward the look-at target (ahead of the head when there is none), with quick saccades and
// small fixation drift, limited to a natural range; the lids (morph targets) close over them on blinks.
import * as THREE from 'three';

function eyeTexture(iris) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  const cx = S / 2, R = S * 0.285;   // iris radius in the UV layout (fills the corneal bulge; these lid openings are a little larger than life)
  // sclera: warm white, pinker toward the corners, faint veins
  const sc = g.createRadialGradient(cx, cx, R, cx, cx, S * 0.55);
  sc.addColorStop(0, '#f1ebe4'); sc.addColorStop(0.6, '#ead9d0'); sc.addColorStop(1, '#d9aaa0');
  g.fillStyle = sc; g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(170,60,60,0.25)'; g.lineWidth = 1;
  for (let i = 0; i < 26; i++) {
    let a = Math.random() * 6.283, r = S * (0.5 + Math.random() * 0.05);
    g.beginPath(); g.moveTo(cx + Math.cos(a) * r, cx + Math.sin(a) * r);
    for (let k = 0; k < 8; k++) { r -= S * 0.02; a += (Math.random() - 0.5) * 0.15; g.lineTo(cx + Math.cos(a) * r, cx + Math.sin(a) * r); if (r < R * 1.15) break; }
    g.stroke();
  }
  // iris: base colour, radial fibres lighter and darker, a lighter collarette, dark outer limbal ring
  const col = new THREE.Color(iris), hex = '#' + col.getHexString();
  const ir = g.createRadialGradient(cx, cx, R * 0.2, cx, cx, R);
  ir.addColorStop(0, '#' + col.clone().multiplyScalar(0.55).getHexString());
  ir.addColorStop(0.35, '#' + col.clone().lerp(new THREE.Color(0xe8c070), 0.35).getHexString());
  ir.addColorStop(0.55, hex); ir.addColorStop(0.9, '#' + col.clone().multiplyScalar(0.6).getHexString()); ir.addColorStop(1, '#' + col.clone().multiplyScalar(0.25).getHexString());
  g.fillStyle = ir; g.beginPath(); g.arc(cx, cx, R, 0, 7); g.fill();
  for (let i = 0; i < 420; i++) {
    const a = Math.random() * 6.283, r0 = R * (0.22 + Math.random() * 0.2), r1 = R * (0.6 + Math.random() * 0.38);
    g.strokeStyle = Math.random() < 0.5 ? `rgba(255,255,240,${0.06 + Math.random() * 0.12})` : `rgba(0,0,0,${0.08 + Math.random() * 0.15})`;
    g.lineWidth = 0.6 + Math.random() * 1.2; g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cx + Math.sin(a) * r0);
    g.quadraticCurveTo(cx + Math.cos(a + 0.05) * (r0 + r1) / 2, cx + Math.sin(a + 0.05) * (r0 + r1) / 2, cx + Math.cos(a) * r1, cx + Math.sin(a) * r1); g.stroke();
  }
  g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = R * 0.09; g.beginPath(); g.arc(cx, cx, R * 0.96, 0, 7); g.stroke();   // limbal ring
  const lr = g.createRadialGradient(cx, cx, R * 0.98, cx, cx, R * 1.12); lr.addColorStop(0, 'rgba(60,40,40,0.35)'); lr.addColorStop(1, 'rgba(60,40,40,0)');
  g.fillStyle = lr; g.beginPath(); g.arc(cx, cx, R * 1.12, 0, 7); g.fill();
  // pupil
  const pu = g.createRadialGradient(cx, cx, R * 0.3, cx, cx, R * 0.4); pu.addColorStop(0, '#050404'); pu.addColorStop(1, 'rgba(5,4,4,0)');
  g.fillStyle = pu; g.beginPath(); g.arc(cx, cx, R * 0.4, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// The rig's lash rows are solid ribbons; drawn flat they read as thick eyeliner (worst on the lower lid). Keep only the
// upper row and break it into fine, tapered strands: each vertex gets its angle around the eye (strand comb) and how far
// it sits from the lid (taper), both measured in the bind pose.
function fineLashes(lashes, eyes) {
  const geo = lashes.geometry, P = geo.attributes.position, n = P.count;
  const cs = eyes.map(e => e.getWorldPosition(new THREE.Vector3()));
  const v = new THREE.Vector3(), ang = new Float32Array(n), rad = new Float32Array(n), side = new Int8Array(n), upper = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(lashes.matrixWorld);
    const k = cs.length > 1 && v.distanceToSquared(cs[1]) < v.distanceToSquared(cs[0]) ? 1 : 0, d = v.clone().sub(cs[k]);
    side[i] = k; ang[i] = Math.atan2(d.y, d.x); rad[i] = Math.hypot(d.x, d.y); upper[i] = d.y > -0.001 ? 1 : 0;
  }
  // taper: 0 at the lid (nearest the eye centre for its angle bucket), 1 at the tip
  const B = 48, lo = new Float32Array(B * 2).fill(1e9), hi = new Float32Array(B * 2).fill(-1e9);
  const bucket = i => side[i] * B + Math.min(B - 1, Math.floor((ang[i] / Math.PI * 0.5 + 0.5) * B));
  for (let i = 0; i < n; i++) { const b = bucket(i); lo[b] = Math.min(lo[b], rad[i]); hi[b] = Math.max(hi[b], rad[i]); }
  const tip = new Float32Array(n);
  for (let i = 0; i < n; i++) { const b = bucket(i); tip[i] = hi[b] - lo[b] > 1e-4 ? (rad[i] - lo[b]) / (hi[b] - lo[b]) : 0; }
  geo.setAttribute('aLashAng', new THREE.BufferAttribute(ang, 1));
  geo.setAttribute('aLashTip', new THREE.BufferAttribute(tip, 1));
  // drop the lower row
  if (geo.index) {
    const I = geo.index.array, keep = [];
    for (let t = 0; t < I.length; t += 3) if (upper[I[t]] + upper[I[t + 1]] + upper[I[t + 2]] >= 2) keep.push(I[t], I[t + 1], I[t + 2]);
    geo.setIndex(keep);
  }
  const mat = new THREE.MeshStandardMaterial({ color: 0x140d09, roughness: 0.55, side: THREE.DoubleSide, transparent: true, depthWrite: false });
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLashAng; attribute float aLashTip; varying float vAng; varying float vTip;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAng = aLashAng; vTip = aLashTip;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAng; varying float vTip;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        // individual strands only alias at game distances: a soft lash line, dense at the lid and feathering to the tips,
        // with a faint uneven clumping along the lid
        float clump = 0.85 + 0.15 * sin(vAng * 90.0 + sin(vAng * 17.0) * 2.0);
        gl_FragColor.a *= (1.0 - smoothstep(0.15, 0.95, vTip)) * 0.6 * clump;`);
  };
  lashes.material = mat; lashes.castShadow = false; lashes.renderOrder = 2;
}

// The lid edges were rolled in from the painted eye, so their texels are still painted sclera / iris (grey-white rims
// on the eyeball). Tag them: aLid = (strength, upper lid?) and aLidUv = the UV of skin a few mm out from the eye, which
// skin.js samples instead (darkened into a lash line above, a pink waterline below).
function lidMargins(character, eyes) {
  let face = null; character.model.traverse(o => { if (o.isSkinnedMesh && o.name.startsWith('Face')) face = o; });
  if (!face || !face.geometry.attributes.uv) return;
  const balls = eyes.map(e => { e.geometry.computeBoundingSphere(); const c = e.getWorldPosition(new THREE.Vector3()); const s = new THREE.Vector3().setFromMatrixScale(e.matrixWorld).x; return { c, r: e.geometry.boundingSphere.radius * s / 1.04 }; });
  const g = face.geometry, n = g.attributes.position.count, UV = g.attributes.uv, W = [], v = new THREE.Vector3();
  for (let i = 0; i < n; i++) W.push(face.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(face.matrixWorld));
  const lid = new Float32Array(n * 2), luv = new Float32Array(n * 2);
  // reference skin: vertices 5-8 mm outside the ball, in front of it
  const refs = balls.map(b => W.map((p, i) => [p, i]).filter(([p]) => { const d = p.distanceTo(b.c) - b.r; return d > 0.005 && d < 0.008 && p.z > b.c.z - 0.002; }));
  let tagged = 0;
  for (let i = 0; i < n; i++) {
    const p = W[i];
    for (let k = 0; k < balls.length; k++) {
      const b = balls[k], d = p.distanceTo(b.c) - b.r;
      if (d > 0.0035 || p.z < b.c.z - 0.004) continue;
      const s = 1 - THREE.MathUtils.smoothstep(d, 0.0015, 0.0035), up = p.y > b.c.y ? 1 : 0;
      // nearest reference on the same side of the eye (above / below), in the same direction from the centre
      // (the reference must sit in the same texture island, close in UV: on an atlas of parts the skin a few mm out can
      //  otherwise land in another part's tile, which painted jagged garbage round the eyes)
      let best = -1, bd = Infinity;
      const u0 = UV.getX(i), v0 = UV.getY(i);
      for (const [q, j] of refs[k]) {
        if ((q.y > b.c.y ? 1 : 0) !== up) continue;
        if (Math.hypot(UV.getX(j) - u0, UV.getY(j) - v0) > 0.012) continue;
        const dd = q.clone().sub(b.c).normalize().distanceToSquared(p.clone().sub(b.c).normalize()); if (dd < bd) { bd = dd; best = j; }
      }
      if (best < 0) continue;
      lid[i * 2] = s; lid[i * 2 + 1] = up; luv[i * 2] = UV.getX(best); luv[i * 2 + 1] = UV.getY(best); tagged++;
    }
  }
  g.setAttribute('aLid', new THREE.BufferAttribute(lid, 2)); g.setAttribute('aLidUv', new THREE.BufferAttribute(luv, 2));
  console.info(`[eyes] ${tagged} lid-margin verts retextured`);
}

// Eyelid shells (the blink on the parts-generated heads). The fitted blink shapes barely moved these sculpted lids,
// and deforming the face's lids per head tore them. Instead each eye gets a thin skin-coloured shell just outside the
// eyeball (and its corneal bulge), spanning the eye's width. Open, its lower edge is tucked up under the upper lid;
// a blink rotates it down about the eye's horizontal axis until the edge passes the lower lid. The opening's upper and
// lower edges are measured from the Face surface at load; the colour is sampled from the face texture just above the
// eye; a darker band along the edge reads as the lash line.
function lidShells(character, eyes, face) {
  let faceMesh = null; character.model.traverse(o => { if (o.isMesh && o.name === 'Face') faceMesh = o; });
  if (!faceMesh || !face) return null;
  character.model.updateMatrixWorld(true);
  const P = faceMesh.geometry.attributes.position, UV = faceMesh.geometry.attributes.uv, M = faceMesh.matrixWorld;
  const deg = Math.PI / 180, v = new THREE.Vector3();
  // the face texture, small, for sampling skin colour
  let px = null, S = 256;
  try {
    const img = faceMesh.material.map?.image;
    if (img) { const cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, S, S); px = g.getImageData(0, 0, S, S).data; }
  } catch { px = null; }
  const shells = {};
  for (const e of eyes) {
    const side = e.name.endsWith('L') ? 'L' : 'R';
    const c = e.getWorldPosition(new THREE.Vector3());
    e.geometry.computeBoundingSphere();
    const r = e.geometry.boundingSphere.radius * new THREE.Vector3().setFromMatrixScale(e.matrixWorld).x / 1.0425;
    // the opening at the eye's centre: biggest gap in elevation among face vertices near the ball, in front of it
    const col = [], lidSkin = [];
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(M).sub(c);
      const dist = v.length();
      if (Math.abs(v.x) > 0.35 * r || v.z < -0.2 * r || dist < 0.75 * r || dist > 1.5 * r) continue;
      col.push([Math.atan2(v.y, v.z), i]);
    }
    col.sort((a, b) => a[0] - b[0]);
    let up = 25 * deg, lo = -22 * deg, best = 6 * deg;
    for (let j = 0; j + 1 < col.length; j++) { const g = col[j + 1][0] - col[j][0], mid = (col[j][0] + col[j + 1][0]) / 2; if (mid > -45 * deg && mid < 40 * deg && g > best) { best = g; lo = col[j][0]; up = col[j + 1][0]; } }
    // skin colour: the upper cheek just below the eye (right above the opening is painted lash line / eyeshadow),
    // the median by brightness, a touch darker for the lid
    const samples = [];
    if (px && UV) for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(M).sub(c);
      if (Math.abs(v.x) > 0.6 * r || v.z < 0) continue;
      const phi = Math.atan2(v.y, v.z), dist = v.length();
      if (phi < lo - 34 * deg || phi > lo - 14 * deg || dist > 1.9 * r) continue;
      const x = Math.min(S - 1, Math.max(0, Math.floor(UV.getX(i) * S))), y = Math.min(S - 1, Math.max(0, Math.floor(UV.getY(i) * S)));
      const k = (y * S + x) * 4; samples.push([px[k], px[k + 1], px[k + 2]]);
    }
    samples.sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
    const med = samples[Math.floor(samples.length * 0.55)];
    const skin = med ? new THREE.Color().setRGB(med[0] / 255 * 0.9, med[1] / 255 * 0.88, med[2] / 255 * 0.88, THREE.SRGBColorSpace) : new THREE.Color(0xc89a86);
    // the shell: from 85 deg elevation down to the opening's upper edge, across +-70 deg, outside the cornea
    const R = r * 1.14, top = 5 * deg, edgeTheta = Math.PI / 2 - up;   // clear of the corneal bulge as the eye turns
    const geo = new THREE.SphereGeometry(R, 32, 10, Math.PI / 2 - 1.48, 2.96, top, Math.max(0.2, edgeTheta - top));   // +-85 deg: reaches both corners
    const mat = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.6, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.5 });
    mat.onBeforeCompile = sh => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        // lash line along the lower edge, a soft crease shadow higher up
        diffuseColor.rgb *= mix(0.28, 1.0, smoothstep(0.0, 0.16, vUv.y)) * mix(1.0, 0.86, smoothstep(0.55, 0.85, vUv.y));`)
        .replace('#include <common>', '#include <common>\nvarying vec2 vUv;');
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vUv;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvUv = uv;');
    };
    // (no shadows: inside the head's own shadow volume the lid went near black)
    const shell = new THREE.Mesh(geo, mat); shell.castShadow = false; shell.receiveShadow = false; shell.name = 'Lid_' + side;
    const g = new THREE.Group(); g.position.copy(c); g.add(shell);
    character.model.add(g); g.updateMatrixWorld(true);
    e.parent.attach(g);   // ride the head (not the eye's own gaze rotation)
    // (the lower edge can measure high — glasses, lashes; a closed lid must always pass it, it tucks under the lower lid)
    shells[side] = { g, baseQ: g.quaternion.clone(), open: -6 * deg, closed: (up - Math.min(lo, -18 * deg)) + 14 * deg, cur: 0 };
    console.info(`[eyes] lid ${side}: opening ${(up / deg).toFixed(0)}..${(lo / deg).toFixed(0)} deg, skin ${skin.getHexString()}`);
  }
  if (!Object.keys(shells).length) return null;
  // one lid colour per face: the two eyes' samples averaged, a little darker and less saturated than the cheek
  // (a lit lid in front of the eye catches more light than the cheek it was sampled from)
  const cols = Object.values(shells).map(L => L.g.children[0].material.color);
  const avg = cols.reduce((a, b) => a.add(b), new THREE.Color(0, 0, 0)).multiplyScalar(1 / cols.length);
  const hsl = {}; avg.getHSL(hsl); avg.setHSL(hsl.h, hsl.s * 0.8, hsl.l * 0.86);
  for (const col of cols) col.copy(avg);
  face.lidsExternal = true;
  const q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
  return {
    update() {
      for (const [s, L] of Object.entries(shells)) {
        const a = L.open + (face.lid[s] ?? 0) * (L.closed - L.open);
        L.g.quaternion.copy(L.baseQ).multiply(q.setFromAxisAngle(X, a));
      }
    },
  };
}

export function setupEyes(character) {
  const eyes = [];
  let lashes = null;
  character.model.traverse(o => {
    if (o.isMesh && /^Eye_[LR]/.test(o.name)) eyes.push(o);
    if (o.isMesh && o.name.startsWith('Lashes')) lashes = o;
  });
  if (!eyes.length) return null;
  const tint = eyes[0].material.color.clone();
  const map = eyeTexture(tint.clone().convertLinearToSRGB());
  const mat = new THREE.MeshPhysicalMaterial({ map, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.02, ior: 1.376, specularIntensity: 0.6, envMapIntensity: 1.2 });
  mat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      // the upper lid's shadow across the top of the eye, and darker corners
      diffuseColor.rgb *= mix(1.0, 0.45, smoothstep(0.62, 0.78, vMapUv.y)) * mix(1.0, 0.7, smoothstep(0.62, 0.8, abs(vMapUv.x - 0.5) * 2.0 * 0.5 + 0.5));`);
  };
  for (const e of eyes) { e.material = mat; e.castShadow = false; e.receiveShadow = true; }
  // rest frames: the model loads in its bind pose facing +Z, so world +Z is each eye's straight-ahead
  character.model.updateMatrixWorld(true);
  if (lashes) fineLashes(lashes, eyes);
  // painted-eye builds only: a parts-generated head (mesh "body_parts") has sculpted, properly textured lids
  let parts = false; character.model.traverse(o => { if (o.name === 'body_parts') parts = true; });
  if (!parts) lidMargins(character, eyes);
  // parts-generated heads: real eyelid shells for blinking; their lashes are painted in the texture, so the separate
  // lash strips (which tore when the lids moved) are not shown
  const lids = parts ? lidShells(character, eyes, character.face) : null;
  if (lids && lashes) lashes.visible = false;
  const rig = eyes.map(e => {
    // seat the ball 1 mm deeper so the lids wrap it and the cornea stays inside them as it turns
    const wp = e.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0, -0.001));
    e.position.copy(e.parent.worldToLocal(wp)); e.updateMatrixWorld();
    const restQ = e.quaternion.clone();
    const fLocal = new THREE.Vector3(0, 0, 1).applyQuaternion(e.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
    return { e, restQ, fLocal };
  });
  const cur = new THREE.Vector2(), sacc = new THREE.Vector2(); let saccT = 0.5;
  const tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), up = new THREE.Vector3();
  return {
    // ctx.lookAt: world point or null; head: the head bone
    update(dt, ctx = {}, headBone) {
      // where to look: the target, or 6 m ahead of the face
      const eyeMid = rig[0].e.getWorldPosition(new THREE.Vector3()).add(rig[rig.length - 1].e.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
      let target = ctx.lookAt;
      if (!target) { const hq = headBone.getWorldQuaternion(tmpQ); target = eyeMid.clone().add(new THREE.Vector3(0, 0, 6).applyQuaternion(character.root.quaternion)); }
      // saccades: every 0.4-2.4 s jump a little (more often while talking), then hold
      saccT -= dt;
      if (saccT <= 0) { saccT = (ctx.speaking ? 0.4 : 0.8) + Math.random() * 1.6; sacc.set((Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.07); }
      for (const r of rig) {
        const parentQ = r.e.parent.getWorldQuaternion(new THREE.Quaternion());
        const restWorldQ = parentQ.clone().multiply(r.restQ);
        const d = target.clone().sub(r.e.getWorldPosition(tmpV)).normalize().applyQuaternion(restWorldQ.clone().invert());
        // yaw/pitch relative to straight ahead, clamped to a natural range
        up.set(0, 1, 0).applyQuaternion(restWorldQ.clone().invert().multiply(new THREE.Quaternion()));
        const f = r.fLocal;
        const side = new THREE.Vector3().crossVectors(up, f).normalize(), upL = new THREE.Vector3().crossVectors(f, side).normalize();
        let yaw = Math.atan2(d.dot(side), d.dot(f)), pitch = Math.asin(THREE.MathUtils.clamp(d.dot(upL), -1, 1));
        // (a wider swing pushes the corneal bulge out past the lid corners; beyond this the head does the turning)
        // the glance is added after the clamp: a target far round (a seated partner) used to pin both eyes at the
        // limit, where the saccades were clipped away and the eyes stared, stiff
        yaw = THREE.MathUtils.clamp(yaw, -0.3, 0.3) + sacc.x * 0.6; pitch = THREE.MathUtils.clamp(pitch, -0.24, 0.17) + sacc.y * 0.7;
        r.yaw = r.yaw === undefined ? yaw : r.yaw + (yaw - r.yaw) * (1 - Math.exp(-dt * 28));   // saccade speed
        r.pitch = r.pitch === undefined ? pitch : r.pitch + (pitch - r.pitch) * (1 - Math.exp(-dt * 28));
        const want = f.clone().applyAxisAngle(upL, r.yaw).applyAxisAngle(side, -r.pitch);
        r.e.quaternion.copy(r.restQ).multiply(new THREE.Quaternion().setFromUnitVectors(f, want.normalize()));
      }
      lids?.update();
    },
  };
}
