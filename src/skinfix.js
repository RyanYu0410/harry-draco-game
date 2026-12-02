// Stray-vertex fix: glTF exporters give vertices with no bone weights to a static 'neutral_bone'. When the body
// moves (sitting, crouching) those vertices stay put and stretch thin slivers out of the mesh (a line above the
// head on the bench). Rebind every such vertex to the nearest real joint in the bind pose.
import * as THREE from 'three';

export function fixNeutralWeights(root) {
  let fixed = 0;
  root.traverse(o => {
    if (!o.isSkinnedMesh) return;
    const bones = o.skeleton.bones, nb = bones.findIndex(b => /neutral/i.test(b.name));
    if (nb < 0) return;
    // bind-pose joint positions in the mesh's space
    const joints = o.skeleton.boneInverses.map((inv, i) => i === nb ? null : new THREE.Vector3().setFromMatrixPosition(inv.clone().invert()));
    const g = o.geometry, P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) if (SI.getComponent(i, k) === nb) w += SW.getComponent(i, k);
      if (w < 0.01) continue;
      v.fromBufferAttribute(P, i).applyMatrix4(o.bindMatrix);
      let best = -1, bd = Infinity;
      joints.forEach((j, k) => { if (j) { const d = j.distanceToSquared(v); if (d < bd) { bd = d; best = k; } } });
      // move the neutral share onto that joint
      for (let k = 0; k < 4; k++) if (SI.getComponent(i, k) === nb) { SI.setComponent(i, k, best); }
      fixed++;
    }
    if (fixed) SI.needsUpdate = true;
  });
  if (fixed) console.info(`[skin] rebound ${fixed} vertices off neutral_bone`);
  return fixed;
}
