// Mouth interior (tools/blender/mouth_build.py): teeth, gums + tongue and the cavity, one skinned "Mouth" mesh whose
// morph targets share the Face's ARKit names (face.js drives both). COLOR_0 carries a cavity-depth occlusion term.
// Here: wet, slightly translucent-looking materials, and no shadow casting (the head already shadows the inside).
import * as THREE from 'three';

const LOOK = {
  MouthTeeth: { color: 0xe8e0cc, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.2, sheen: 0.25, sheenColor: 0xfff4e0 },
  MouthGums: { color: 0xcf7a72, roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.25 },
  MouthSocket: { color: 0x8a3030, roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.35 },
};

export function setupMouth(character) {
  const parts = [];
  character.model.traverse(o => { if (o.isMesh && o.name.startsWith('Mouth')) parts.push(o); });
  // The fitted mouth interior sat a little wide and forward for these heads (back teeth showed at the lip corners):
  // narrow the teeth 10% about the centre and set them 2 mm further back (positions and the morphs' x). The dark
  // lining and the gums keep their full width: narrowed, they left the lip corners open, and the light inside of the
  // cheek showed there as white flecks whenever the mouth widened.
  let cx = 0, n = 0;
  for (const o of parts) { const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i++) { cx += P.getX(i); n++; } }
  cx /= Math.max(1, n);
  for (const o of parts) {
    if (o.material?.name !== 'MouthTeeth') continue;
    const P = o.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) { P.setX(i, cx + (P.getX(i) - cx) * 0.9); P.setZ(i, P.getZ(i) - 0.002); }
    P.needsUpdate = true;
    for (const A of o.geometry.morphAttributes.position || []) { for (let i = 0; i < A.count; i++) A.setX(i, A.getX(i) * 0.9); A.needsUpdate = true; }
    o.geometry.computeBoundingSphere();
  }
  followLips(character, parts);
  for (const o of parts) {
    const old = o.material, look = LOOK[old?.name] || LOOK.MouthGums;
    o.material = new THREE.MeshPhysicalMaterial({
      ...look, color: new THREE.Color(look.color), sheenColor: new THREE.Color(look.sheenColor ?? 0xffffff),
      vertexColors: !!o.geometry.attributes.color, side: THREE.DoubleSide,
      envMapIntensity: (old?.envMapIntensity ?? 0.6) * 0.6,
    });
    if (old?.name === 'MouthTeeth') {
      // the teeth come with full roots, which poked through the lips at the corners: draw only the crowns, a band
      // either side of where the upper and lower teeth meet (tested on the rest-pose position, so it rides the jaw)
      const P = o.geometry.attributes.position; let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity;
      for (let i = 0; i < P.count; i++) { y0 = Math.min(y0, P.getY(i)); y1 = Math.max(y1, P.getY(i)); x0 = Math.min(x0, P.getX(i)); x1 = Math.max(x1, P.getX(i)); }
      const mid = (y0 + y1) / 2, band = Math.min(0.0095, (y1 - y0) * 0.24);
      // and only the front of the arch: the side and back teeth showed as white flecks through the lip corners when
      // the mouth widened (smiles, open vowels); from outside they are never seen anyway
      const cx = (x0 + x1) / 2, side = (x1 - x0) / 2 * 0.6;
      o.material.onBeforeCompile = sh => {
        sh.uniforms.uMid = { value: mid }; sh.uniforms.uBand = { value: band }; sh.uniforms.uCx = { value: cx }; sh.uniforms.uSide = { value: side };
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position.xy;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRest; uniform float uMid; uniform float uBand; uniform float uCx; uniform float uSide;')
          .replace('void main() {', 'void main() {\n  if (abs(vRest.y - uMid) > uBand || abs(vRest.x - uCx) > uSide) discard;');
      };
      o.material.customProgramCacheKey = () => 'teethCrowns' + mid.toFixed(5) + band.toFixed(5) + side.toFixed(5);   // per head (own band)
    }
    o.castShadow = false; o.receiveShadow = true;
    old?.dispose?.();
  }
  if (parts.length) console.info('[mouth]', `${parts.length} part(s)`);
  return parts;
}

// The mouth interior came skinned to the Head bone alone, while the Face around the lips is weighted partly to the
// Neck (about 70/30). When the head turned far from the neck (seated, looking round at the other), the lips stayed
// with the neck and the teeth swung out through the cheek. Each interior vertex now takes the skin weights of the
// nearest Face vertex (both are in the same bind space), so the inside of the mouth always moves with the lips.
function followLips(character, parts) {
  let face = null; character.model.traverse(o => { if (o.isSkinnedMesh && o.name === 'Face') face = o; });
  if (!face || !parts.length) return;
  const FP = face.geometry.attributes.position, FI = face.geometry.attributes.skinIndex, FW = face.geometry.attributes.skinWeight;
  // the Face vertices around the mouth (a box a little larger than the interior), as the candidates
  const box = new THREE.Box3(); for (const o of parts) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox); }
  box.expandByScalar(0.025);
  const cand = []; const v = new THREE.Vector3();
  for (let i = 0; i < FP.count; i++) if (box.containsPoint(v.fromBufferAttribute(FP, i))) cand.push(i);
  if (!cand.length) return;
  const cx = new Float32Array(cand.length), cy = new Float32Array(cand.length), cz = new Float32Array(cand.length);
  cand.forEach((i, k) => { cx[k] = FP.getX(i); cy[k] = FP.getY(i); cz[k] = FP.getZ(i); });
  for (const o of parts) {
    if (!o.isSkinnedMesh) continue;
    // bone indices are per skeleton: map the Face's to this mesh's by bone
    const map = face.skeleton.bones.map(b => o.skeleton.bones.indexOf(b));
    if (map.some((j, i) => j < 0 && face.skeleton.bones[i])) {
      const missing = face.skeleton.bones.filter((b, i) => map[i] < 0);
      o.skeleton = new THREE.Skeleton([...o.skeleton.bones, ...missing], [...o.skeleton.boneInverses, ...missing.map(b => face.skeleton.boneInverses[face.skeleton.bones.indexOf(b)].clone())]);
      face.skeleton.bones.forEach((b, i) => { map[i] = o.skeleton.bones.indexOf(b); });
      o.bind(o.skeleton, o.bindMatrix);
    }
    const P = o.geometry.attributes.position, I = o.geometry.attributes.skinIndex, W = o.geometry.attributes.skinWeight;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      let best = 0, bd = Infinity;
      for (let k = 0; k < cand.length; k++) { const d = (cx[k] - x) ** 2 + (cy[k] - y) ** 2 + (cz[k] - z) ** 2; if (d < bd) { bd = d; best = k; } }
      const f = cand[best];
      for (let c = 0; c < 4; c++) { I.setComponent(i, c, Math.max(0, map[FI.getComponent(f, c)])); W.setComponent(i, c, FW.getComponent(f, c)); }
    }
    I.needsUpdate = true; W.needsUpdate = true;
  }
  console.info('[mouth] interior follows the lips:', cand.length, 'face vertices');
}
