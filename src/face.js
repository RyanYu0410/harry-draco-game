// Facial animation on the "Face" mesh (55 ARKit-named morph targets from tools/blender/face_fit.py):
// blinks, talking (syllable-rhythm jaw + lip shapes), and emotions that blend in and out.
const EMOTIONS = {
  neutral: {},
  smile: { mouthSmile_L: 0.7, mouthSmile_R: 0.7, cheekSquint_L: 0.35, cheekSquint_R: 0.35, eyeSquint_L: 0.15, eyeSquint_R: 0.15 },
  soft: { mouthSmile_L: 0.3, mouthSmile_R: 0.3, browInnerUp: 0.25, cheekSquint_L: 0.1, cheekSquint_R: 0.1 },
  smirk: { mouthSmile_L: 0.55, mouthDimple_L: 0.3, cheekSquint_L: 0.25, browOuterUp_R: 0.25, eyeSquint_R: 0.2 },
  frown: { browDown_L: 0.6, browDown_R: 0.6, mouthFrown_L: 0.5, mouthFrown_R: 0.5, mouthPress_L: 0.3, mouthPress_R: 0.3 },
  surprised: { browInnerUp: 0.7, browOuterUp_L: 0.7, browOuterUp_R: 0.7, eyeWide_L: 0.6, eyeWide_R: 0.6, jawOpen: 0.12 },
  worried: { browInnerUp: 0.75, mouthFrown_L: 0.3, mouthFrown_R: 0.3, mouthStretch_L: 0.2, mouthStretch_R: 0.2 },
  determined: { browDown_L: 0.45, browDown_R: 0.45, mouthPress_L: 0.45, mouthPress_R: 0.45, eyeSquint_L: 0.3, eyeSquint_R: 0.3, noseSneer_L: 0.15, noseSneer_R: 0.15 },
  tender: { mouthSmile_L: 0.45, mouthSmile_R: 0.45, browInnerUp: 0.3, eyeSquint_L: 0.25, eyeSquint_R: 0.25, cheekSquint_L: 0.2, cheekSquint_R: 0.2 },
  pain: { eyeSquint_L: 0.8, eyeSquint_R: 0.8, browDown_L: 0.6, browDown_R: 0.6, mouthStretch_L: 0.5, mouthStretch_R: 0.5, jawOpen: 0.1 },
};

const REST_LID = 0.16;

// 0 until `from` of the way through, then a smoothstep to 1
const THREE_smooth = (x, from) => { x = Math.max(0, Math.min(1, (x - from) / (1 - from))); return x * x * (3 - 2 * x); };

export function createFace(model) {
  let mesh = null;
  // the Face mesh itself (lashes and the mouth interior also carry some of these morphs; they follow it below)
  model.traverse(o => { if (o.isMesh && o.morphTargetDictionary && 'eyeBlink_L' in o.morphTargetDictionary && (!mesh || o.name.startsWith('Face') || Object.keys(o.morphTargetDictionary).length > Object.keys(mesh.morphTargetDictionary).length && !mesh.name.startsWith('Face'))) mesh = o; });
  if (!mesh) return null;
  const dict = mesh.morphTargetDictionary, inf = mesh.morphTargetInfluences;
  const blinkGain = { L: 1, R: 1 };   // (eyelid shells in eyes.js do the blinking on these heads; see lidsExternal)
  // other meshes sharing the face's morph names (the mouth interior: teeth, gums, tongue) follow the same weights
  const followers = [];
  model.traverse(o => {
    if (o === mesh || !o.isMesh || !o.morphTargetDictionary) return;
    const map = Object.entries(o.morphTargetDictionary).filter(([n]) => n in dict).map(([n, i]) => [dict[n], i]);
    if (map.length) followers.push({ inf: o.morphTargetInfluences, map });
  });
  // speech: a stream of syllables, each a viseme (mouth shape) held for ~0.1-0.22 s with a jaw opening of its own
  const VIS = [
    { w: 5, s: { jawOpen: 0.42, mouthLowerDown_L: 0.3, mouthLowerDown_R: 0.3, mouthUpperUp_L: 0.12, mouthUpperUp_R: 0.12 } },             // a
    { w: 4, s: { jawOpen: 0.22, mouthStretch_L: 0.35, mouthStretch_R: 0.35, mouthLowerDown_L: 0.3, mouthLowerDown_R: 0.3, mouthUpperUp_L: 0.25, mouthUpperUp_R: 0.25 } }, // e / i (teeth show)
    { w: 3, s: { jawOpen: 0.3, mouthFunnel: 0.3, mouthLowerDown_L: 0.15, mouthLowerDown_R: 0.15 } },                                     // o
    { w: 2, s: { jawOpen: 0.12, mouthPucker: 0.3, mouthFunnel: 0.12 } },                                                                  // u / w (strong puckers distort these faces)
    { w: 3, s: { jawOpen: 0.04, mouthClose: 0.05, mouthPress_L: 0.35, mouthPress_R: 0.35, mouthRollLower: 0.15 } },                       // m b p
    { w: 2, s: { jawOpen: 0.1, mouthRollLower: 0.45, mouthUpperUp_L: 0.3, mouthUpperUp_R: 0.3 } },                                         // f v (upper teeth on lip)
    { w: 3, s: { jawOpen: 0.14, mouthStretch_L: 0.2, mouthStretch_R: 0.2, mouthLowerDown_L: 0.25, mouthLowerDown_R: 0.25, mouthUpperUp_L: 0.2, mouthUpperUp_R: 0.2 } }, // t d s n (teeth just apart)
  ];
  const VIS_W = VIS.reduce((a, v) => a + v.w, 0);
  const pickVis = () => { let r = Math.random() * VIS_W; for (const v of VIS) if ((r -= v.w) < 0) return v; return VIS[0]; };
  let sylT = 0, vis = VIS[0], amp = 1, pauseT = 2 + Math.random() * 2;
  const names = Object.keys(dict);
  const cur = Object.fromEntries(names.map(n => [n, 0]));
  let blinkT = 1 + Math.random() * 3, blink = 0, blinkPhase = -1, doubleBlink = false;
  let emotion = 'neutral', emoW = 0, hold = 0, t = Math.random() * 10, flinch = 0;
  const set = (target, n, v) => { if (n in dict) target[n] = (target[n] || 0) + v; };
  const lid = { L: 0, R: 0 };
  return {
    mesh, blinkGain, lid,
    // set by eyes.js when it built eyelid shells: the Face's own blink morphs then stay at 0 and the shells close
    // by `lid` (0 open .. 1 closed, including the relaxed resting lid and squints)
    lidsExternal: false,
    setEmotion(name, secs = 4) { if (EMOTIONS[name]) { emotion = name; hold = secs; } },
    flinch() { flinch = 1; },
    // ctx: { speaking, emotion (persistent default), mood: 0..1 intensity }
    update(dt, ctx = {}) {
      t += dt;
      const target = {};
      // emotion: one-shot (setEmotion) wins over the persistent ctx.emotion
      hold -= dt;
      const want = hold > 0 ? emotion : (ctx.emotion || 'neutral');
      if (want !== emotion) { emoW -= dt * 3; if (emoW <= 0) { emotion = want; emoW = 0; } } else emoW = Math.min(1, emoW + dt * 2.5);
      // a line's own emotion plays at full strength; the resting mood is scaled by ctx.mood
      const strength = hold > 0 ? 1 : (ctx.mood ?? 1);
      for (const [n, v] of Object.entries(EMOTIONS[emotion] || {})) set(target, n, v * emoW * strength);
      // talking: visemes in syllable rhythm (~5-7 per second), louder and softer across a phrase, with short
      // breath pauses between phrases; the jaw now opens properly (the mouth has teeth, gums and tongue inside)
      if (ctx.lip) {
        // voiced line: the viseme track timed by the speech engine. Each mouth shape eases toward the next one over
        // the last 35% of its span (coarticulation) and is held a touch longer than the sound (anticipation 40 ms).
        const { vis: tr, t: now } = ctx.lip, tt = now + 0.04;
        let i = 0; while (i + 1 < tr.length && tr[i + 1][0] <= tt) i++;
        const [ta, va] = tr[i], [tb, vb] = tr[i + 1] || [ta + 0.2, 7];
        const f = THREE_smooth((tt - ta) / Math.max(0.03, tb - ta), 0.65);
        const add = (v, w) => { if (v < VIS.length && w > 0) for (const [n, x] of Object.entries(VIS[v].s)) set(target, n, x * w * 1.35); };
        add(va, 1 - f); add(vb, f);
        set(target, 'browInnerUp', 0.1 * Math.max(0, Math.sin(t * 2.3)));
      } else if (ctx.speaking) {
        sylT -= dt; pauseT -= dt;
        if (pauseT < -0.28) pauseT = 1.4 + Math.random() * 2.2;   // a breath pause just ended
        if (sylT <= 0) { vis = pickVis(); sylT = 0.1 + Math.random() * 0.12; amp = 0.7 + Math.random() * 0.45; }
        const inPause = pauseT < 0;
        const phrase = (0.75 + 0.25 * Math.sin(t * 1.7)) * (inPause ? 0.1 : 1);
        for (const [n, v] of Object.entries(vis.s)) set(target, n, v * amp * phrase);
        set(target, 'browInnerUp', 0.12 * Math.max(0, Math.sin(t * 2.3)));   // emphasis
      }
      // blinks (faster/more often while talking), sometimes a double blink
      blinkT -= dt;
      if (blinkPhase < 0 && blinkT <= 0) { blinkPhase = 0; doubleBlink = Math.random() < 0.18; }
      if (blinkPhase >= 0) {
        blinkPhase += dt / 0.16;
        blink = blinkPhase < 0.4 ? blinkPhase / 0.4 : Math.max(0, 1 - (blinkPhase - 0.4) / 0.6);
        if (blinkPhase >= 1) {
          blink = 0; blinkPhase = doubleBlink ? -0.001 : -1;
          if (doubleBlink) { doubleBlink = false; blinkT = 0.12; blinkPhase = -1; }
          else blinkT = (ctx.speaking ? 1.1 : 1.7) + Math.random() * 2.6;   // people blink every 2-4 s
        }
      }
      // relaxed lids: the upper lid rests just over the top of the iris (open fully it reads as a stare)
      const rest = (ctx.lidRest ?? REST_LID) * (1 - (target.eyeWide_L || 0));
      // squints narrow the eye too (as lid closure); wide eyes open past rest
      const sq = s => 0.35 * (target['eyeSquint_' + s] || 0);
      lid.L = Math.min(1, Math.max(blink, rest + sq('L'))); lid.R = Math.min(1, Math.max(blink, rest + sq('R')));
      if (!this.lidsExternal) { set(target, 'eyeBlink_L', lid.L * blinkGain.L); set(target, 'eyeBlink_R', lid.R * blinkGain.R); }
      // hit flinch
      if (flinch > 0) { flinch = Math.max(0, flinch - dt * 2.5); for (const [n, v] of Object.entries(EMOTIONS.pain)) set(target, n, v * flinch); }
      // smooth toward the target (fast for blinks and speech, slower for expressions)
      for (const n of names) {
        const goal = Math.min(1, target[n] || 0);
        const k = n.startsWith('eyeBlink') ? 1 : 1 - Math.exp(-dt * (ctx.speaking && n.startsWith('mouth') || n === 'jawOpen' ? 22 : 9));
        cur[n] += (goal - cur[n]) * k;
        inf[dict[n]] = cur[n];
      }
      for (const f of followers) for (const [i, j] of f.map) f.inf[j] = inf[i];
    },
  };
}
