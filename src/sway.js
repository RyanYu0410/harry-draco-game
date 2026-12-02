// Secondary motion for hair and hanging cloth. tools/blender/sway_weights.py bakes a per-vertex sway weight into
// COLOR_0.r; here a damped spring per character (driven by its velocity, acceleration, turning and a breeze) gives
// an offset that the body's vertex shader adds before skinning, weighted per vertex. Hair streams back when running,
// settles when you stop, and hems swing on turns.
import * as THREE from 'three';

export function attachSway(character) {
  const meshes = [];
  character.model.traverse(o => {
    if (!o.isSkinnedMesh || o.name.startsWith('Mouth')) return;   // the mouth's colour is cavity occlusion, not sway
    // strand-card hair carries its weight in _sway (its colour is real hair colour); the body carries it in COLOR_0.r
    const strand = !!o.geometry.attributes._sway;
    if (!strand && !o.geometry.attributes.color) return;
    const m = o.material;
    if (!strand) m.vertexColors = false;   // the body's colour channel carries sway weights, not tint
    const uni = { uSway: { value: new THREE.Vector3() }, uSwayTime: { value: 0 }, uSwayGust: { value: 0 } };
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, uni);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\n${strand ? 'attribute float _sway;' : 'attribute vec4 color;'}\nuniform vec3 uSway; uniform float uSwayTime; uniform float uSwayGust;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float swayW = ${strand ? '_sway * 1.3' : 'color.r'};
          // lag offset grows toward the free end (weight), plus a small travelling flutter so strands don't move as one slab
          vec3 flutter = vec3(sin(uSwayTime * 3.1 + position.y * 9.0 + position.x * 5.0), 0.0, cos(uSwayTime * 2.7 + position.y * 7.0)) * (0.006 + 0.02 * uSwayGust);
          transformed += (uSway + flutter) * swayW;`);
    };
    m.customProgramCacheKey = () => strand ? 'sway-strand' : 'sway';
    m.needsUpdate = true;
    meshes.push({ o, uni }); o.userData.sway = uni;   // (debug: inspect uSway)
  });
  if (!meshes.length) return null;
  const off = new THREE.Vector3(), vel = new THREE.Vector3(), lastPos = character.root.position.clone(), lastVel = new THREE.Vector3();
  const tmpM = new THREE.Matrix3();
  let t = 0;
  return {
    // wind: Vector3 in world space (m/s-ish), or null indoors
    update(dt, { wind = null, turnRate = 0 } = {}) {
      if (dt <= 0) return;
      t += dt;
      const v = character.root.position.clone().sub(lastPos).divideScalar(dt); lastPos.copy(character.root.position);
      const acc = v.clone().sub(lastVel).divideScalar(dt); lastVel.copy(v);
      // target: trail behind the motion, swing out on acceleration and turns, drift with the wind
      const fwd = new THREE.Vector3(Math.sin(character.root.rotation.y), 0, Math.cos(character.root.rotation.y));
      const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
      const target = v.clone().multiplyScalar(-0.045).addScaledVector(acc, -0.012).addScaledVector(side, turnRate * 0.03);
      if (wind) target.addScaledVector(wind, 0.02 * (0.7 + 0.3 * Math.sin(t * 0.9) * Math.sin(t * 2.3)));
      target.y = 0; if (target.length() > 0.14) target.setLength(0.14);
      // damped spring (a bit underdamped, so it overshoots once and settles)
      const w0 = 7.5, z = 0.32;
      const a = target.clone().sub(off).multiplyScalar(w0 * w0).addScaledVector(vel, -2 * z * w0);
      vel.addScaledVector(a, Math.min(dt, 1 / 30)); off.addScaledVector(vel, Math.min(dt, 1 / 30));
      for (const { o, uni } of meshes) {
        // world offset -> the mesh's local (bind) space
        tmpM.setFromMatrix4(o.matrixWorld).invert();
        uni.uSway.value.copy(off).applyMatrix3(tmpM);
        uni.uSwayTime.value = t; uni.uSwayGust.value = wind ? Math.min(1, wind.length()) : 0;
      }
    },
  };
}
