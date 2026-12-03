// Dev-only face test hooks (loaded with ?facetest=1): frame a character's face and pose its morphs directly,
// so every expression / viseme / blink can be checked close up. Not used by the game itself.
//   __face(character, distance, sideAngle, up, fov)   camera on the face
//   __setPose(character, { morphName: weight, ... })  hold that pose (null releases it)
//   __vis(character, meshName, visible)
export function installFaceTest(g, THREE) {
  let pose = null, target = null;
  window.__setPose = (c, morphs) => { target = c; pose = morphs; };
  window.__vis = (c, n, v) => c.root.traverse(o => { if (o.name === n) o.visible = v; });
  window.__face = (c, d = 0.4, side = 0, up = 0, fov = 30) => {
    window.__camOverride = () => {
      if (pose && target) target.root.traverse(o => {
        if (!o.morphTargetDictionary) return;
        const dict = o.morphTargetDictionary;
        for (const k in dict) o.morphTargetInfluences[dict[k]] = 0;
        for (const [k, v] of Object.entries(pose)) if (k in dict) o.morphTargetInfluences[dict[k]] = v;
      });
      const hb = c.bone('Head').getWorldPosition(new THREE.Vector3());
      const eyes = []; c.root.traverse(o => { if (/^Eye_[LR]$/.test(o.name)) eyes.push(o.getWorldPosition(new THREE.Vector3())); });
      const em = eyes.length === 2 ? eyes[0].clone().lerp(eyes[1], 0.5) : hb.clone().add(new THREE.Vector3(0, 0.08, 0.08));
      const f = em.clone().sub(hb).setY(0).normalize(), s = new THREE.Vector3(-f.z, 0, f.x);
      const dir = f.clone().multiplyScalar(Math.cos(side)).addScaledVector(s, Math.sin(side));
      return { pos: em.clone().addScaledVector(dir, d).add(new THREE.Vector3(0, up - 0.01, 0)), look: em.clone().add(new THREE.Vector3(0, -0.03 + up * 0.5, 0)) };
    };
    g.camera.fov = fov; g.camera.updateProjectionMatrix();
  };
  // camera on the whole body from the side (side = angle from the character's facing), following the hips
  window.__body = (c, d = 3, side = Math.PI / 2, up = 0, fov = 35) => {
    window.__camOverride = () => {
      const hp = c.bone('Hips').getWorldPosition(new THREE.Vector3());
      const yaw = c.root.rotation.y + side;
      return { pos: hp.clone().add(new THREE.Vector3(Math.sin(yaw) * d, up, Math.cos(yaw) * d)), look: hp };
    };
    g.camera.fov = fov; g.camera.updateProjectionMatrix();
  };
}
