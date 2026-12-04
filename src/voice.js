// Voiced dialogue (tools/voice/gen_voices.py: Kokoro-82M lines + per-phoneme viseme timing in web/voice/manifest.json).
// speak(who, text) plays the line through Web Audio with a room reverb that matches the level, and returns its length.
// lip(who) gives face.js the line's viseme track and the current playback time, so the mouth follows the audio.
const ROOMS = {   // reverb tail (s), decay, wet level
  library: [2.6, 2.2, 0.22],   // tall stone hall
  school: [1.1, 3.0, 0.08],    // open cloister: a short slap off the arcades
  cottage: [0.5, 3.5, 0.06],   // small furnished room / garden
};

export function createVoice(level) {
  let manifest = {}, ctx = null, bus = null;
  const buffers = new Map();
  const playing = new Map();   // who -> { entry, t0, src }
  const ready = fetch('voice/manifest.json').then(r => r.ok ? r.json() : {}).then(m => { manifest = m; }).catch(() => {});
  let npcMan = {}; fetch('voice/manifest_npc.json').then(r => r.ok ? r.json() : {}).then(m => { npcMan = m; }).catch(() => {});

  function audio() {
    if (ctx) return ctx;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    // dry + procedural reverb (exponentially decaying stereo noise)
    const [len, decay, wet] = ROOMS[level] || ROOMS.school;
    const n = Math.floor(ctx.sampleRate * len), ir = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
    const conv = ctx.createConvolver(); conv.buffer = ir;
    const wetG = ctx.createGain(); wetG.gain.value = wet;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
    bus = ctx.createGain(); bus.gain.value = 0.95;
    bus.connect(comp); bus.connect(conv); conv.connect(wetG); wetG.connect(comp); comp.connect(ctx.destination);
    return ctx;
  }
  // browsers start audio only after a user gesture
  const unlock = () => { audio(); if (ctx.state === 'suspended') ctx.resume(); };
  addEventListener('pointerdown', unlock, true); addEventListener('keydown', unlock, true);

  function entryFor(who, text) {
    const adult = level === 'cottage';
    return (adult && manifest[`${who}@adult|${text}`]) || manifest[`${who}|${text}`] || null;
  }
  async function load(file) {
    if (!buffers.has(file)) buffers.set(file, fetch('voice/' + file).then(r => r.arrayBuffer()).then(b => audio().decodeAudioData(b)).catch(() => null));
    return buffers.get(file);
  }
  // warm every line of this level's speakers once the manifest is in (small files; avoids a gap on the first line)
  ready.then(() => { for (const e of Object.values(manifest)) load(e.file); });

  return {
    ready,
    // play a line; returns its duration in seconds (0 if this line has no recording)
    speak(who, text) {
      const e = entryFor(who, text);
      if (!e) return 0;
      const prev = playing.get(who); if (prev?.src) try { prev.src.stop(); } catch { /* already ended */ }
      const p = { entry: e, t0: null, src: null };
      playing.set(who, p);
      load(e.file).then(buf => {
        if (!buf || playing.get(who) !== p) return;
        const c = audio(), src = c.createBufferSource(); src.buffer = buf;
        const g = c.createGain(); g.gain.value = who === 'Draco' ? 1.0 : 0.95;
        src.connect(g); g.connect(bus); src.start();
        p.src = src; p.t0 = c.currentTime;
        src.onended = () => { if (playing.get(who) === p) playing.delete(who); };
      });
      return e.dur;
    },
    // a background person's line (npc_talk.js), heard from where they stand: panned and fading with distance,
    // pitched (rate) so the few voices sound like many people. Returns its length (0 if not recorded).
    speakAt(kind, text, pos, rate = 1, gain = 0.55) {
      const e = npcMan[`${kind}|${text}`]; if (!e || !ctx || ctx.state !== 'running') return 0;
      load('npc/' + e.file).then(buf => {
        if (!buf) return;
        const c = audio(), src = c.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate;
        const pan = c.createPanner(); pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = 2.5; pan.rolloffFactor = 1.3;
        pan.positionX.value = pos.x; pan.positionY.value = pos.y + 1.55; pan.positionZ.value = pos.z;
        const g = c.createGain(); g.gain.value = gain;
        src.connect(g); g.connect(pan); pan.connect(bus); src.start();
      });
      return e.dur / rate;
    },
    // the ears follow the camera
    listen(camera) {
      if (!ctx) return; const L = ctx.listener, p = camera.position, f = camera.getWorldDirection(new camera.position.constructor());
      if (L.positionX) { L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z; L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
      else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
    },
    stop(who) { const p = playing.get(who); if (p?.src) try { p.src.stop(); } catch { /* ended */ } playing.delete(who); },
    // { vis: [[t, v], ...], t, dur } while this character's line is playing, else null
    lip(who) {
      const p = playing.get(who);
      if (!p || p.t0 === null || !ctx || ctx.state !== 'running') return null;   // no sound (blocked/suspended): no lip track
      const t = ctx.currentTime - p.t0;
      return t <= p.entry.dur + 0.05 ? { vis: p.entry.vis, t, dur: p.entry.dur } : null;
    },
  };
}
