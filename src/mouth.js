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
  // narrow it 10% about its centre and set it 2 mm further back (positions and the morphs' x).
  let cx = 0, n = 0;
  for (const o of parts) { const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i++) { cx += P.getX(i); n++; } }
  cx /= Math.max(1, n);
  for (const o of parts) {
    const P = o.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) { P.setX(i, cx + (P.getX(i) - cx) * 0.9); P.setZ(i, P.getZ(i) - 0.002); }
    P.needsUpdate = true;
    for (const A of o.geometry.morphAttributes.position || []) { for (let i = 0; i < A.count; i++) A.setX(i, A.getX(i) * 0.9); A.needsUpdate = true; }
    o.geometry.computeBoundingSphere();
  }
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
      const P = o.geometry.attributes.position; let y0 = Infinity, y1 = -Infinity;
      for (let i = 0; i < P.count; i++) { y0 = Math.min(y0, P.getY(i)); y1 = Math.max(y1, P.getY(i)); }
      const mid = (y0 + y1) / 2, band = Math.min(0.0095, (y1 - y0) * 0.24);
      o.material.onBeforeCompile = sh => {
        sh.uniforms.uMid = { value: mid }; sh.uniforms.uBand = { value: band };
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRestY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRestY = position.y;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRestY; uniform float uMid; uniform float uBand;')
          .replace('void main() {', 'void main() {\n  if (abs(vRestY - uMid) > uBand) discard;');
      };
      o.material.customProgramCacheKey = () => 'teethCrowns' + mid.toFixed(5) + band.toFixed(5);   // per head (own band)
    }
    o.castShadow = false; o.receiveShadow = true;
    old?.dispose?.();
  }
  if (parts.length) console.info('[mouth]', `${parts.length} part(s)`);
  return parts;
}
