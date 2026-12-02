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
  for (const o of parts) {
    const old = o.material, look = LOOK[old?.name] || LOOK.MouthGums;
    o.material = new THREE.MeshPhysicalMaterial({
      ...look, color: new THREE.Color(look.color), sheenColor: new THREE.Color(look.sheenColor ?? 0xffffff),
      vertexColors: !!o.geometry.attributes.color, side: THREE.DoubleSide,
      envMapIntensity: (old?.envMapIntensity ?? 0.6) * 0.6,
    });
    o.castShadow = false; o.receiveShadow = true;
    old?.dispose?.();
  }
  if (parts.length) console.info('[mouth]', `${parts.length} part(s)`);
  return parts;
}
