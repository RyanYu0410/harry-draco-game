// The Night Library: Draco teaches Harry a spell, a shadow wyrm rises from the floor, they defeat it together,
// and dawn comes. Third-person; F flick, Shift F strong spell, Space dodge, Q united spell, E talk.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { buildLibrary } from './library.js';
import { loadCharacter } from './character.js';
import { createMagic, SPELLS } from './magic.js';
import { createWyrm } from './boss.js';
import { createStory, createCottageStory, createSchoolStory } from './story.js';
import { buildCottage } from './cottage.js';
import { buildSchool } from './school.js';
import { createCinema } from './cinema.js';
import { attachSway } from './sway.js';
import { setupHair } from './hair.js';
import { setupMouth } from './mouth.js';
import { createVoice } from './voice.js';
import { setupSkin } from './skin.js';
import { createCameraRig } from './camera.js';
import { createCrowd } from './crowd.js';
import { createNav, createFollower } from './nav.js';
import { TALK, VOICE as NPC_VOICE } from './npc_talk.js';

const Q = new URLSearchParams(location.search);
// school (opening talk) -> library (lesson + wyrm) -> cottage (epilogue). ?chapter= jumps inside the library.
const LEVEL = ['school', 'library', 'cottage'].includes(Q.get('level')) ? Q.get('level') : Q.get('chapter') ? 'library' : 'school';
const ART = Q.get('art') || 'art/characters/';

// ------------------------------------------------------------------ renderer + scene
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0907);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 150);

const lib = LEVEL === 'cottage' ? buildCottage(scene) : LEVEL === 'school' ? buildSchool(scene) : buildLibrary(scene);
// image-based lighting from the level itself: once the props are in, render the room into a cube map at head height
// and use that as the environment, so brass, glass, glossy wood and skin reflect the real surroundings instead of a
// generic studio. Re-baked when the lighting mood changes (library dawn).
let envRT = null;
function bakeEnvironment(at = lib.spawn ?? new THREE.Vector3()) {
  const hidden = [];
  scene.traverse(o => { if ((o.isSprite || o.isPoints) && o.visible) { o.visible = false; hidden.push(o); } });   // no flame sprites smeared into the IBL
  // three r170's fromScene renders from the origin: shift the world so the bake point sits there, then put it back
  scene.position.copy(at).setY(1.6).negate(); scene.updateMatrixWorld(true);
  const rt = pmrem.fromScene(scene, 0.02, 0.1, 80);
  scene.position.set(0, 0, 0); scene.updateMatrixWorld(true);
  for (const o of hidden) o.visible = true;
  envRT?.dispose(); envRT = rt; scene.environment = rt.texture;
  scene.environmentIntensity = { school: 0.6, library: 0.45, cottage: 0.8 }[LEVEL];
}
// (experimental: the bake comes out too dark outdoors so far; opt in with ?ibl=1)
const IBL = Q.get('ibl') === '1';
if (IBL) setTimeout(() => bakeEnvironment(), 9000);
if (IBL && lib.setMood) { const sm = lib.setMood.bind(lib); lib.setMood = (m, secs = 1) => { sm(m, secs); setTimeout(() => bakeEnvironment(), secs * 1000 + 300); }; }
document.title = { school: 'The Cloister', library: 'The Night Library', cottage: 'Years Later' }[LEVEL];
document.getElementById('loading').textContent = { school: 'THE CLOISTER', library: 'THE NIGHT LIBRARY', cottage: 'YEARS LATER' }[LEVEL];

// ------------------------------------------------------------------ post: HDR + MSAA target, GTAO, bloom, cutscene DOF, filmic grade
// (?q=low turns off the AO and depth of field for weaker GPUs)
const HIGH = Q.get('q') !== 'low';
const rt = new THREE.WebGLRenderTarget(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio(), { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
let gtao = null, bokeh = null;
if (HIGH) {
  gtao = new GTAOPass(scene, camera, innerWidth, innerHeight);
  // the AO normal/depth pass must ignore glow sprites, light shafts, glass and other see-through effects
  // (three only skips points and lines), or every candle glow casts a dark square
  gtao.overrideVisibility = function () {
    const cache = this._visibilityCache;
    this.scene.traverse(o => {
      cache.set(o, o.visible);
      const m = o.material;
      if (o.isPoints || o.isLine || o.isSprite || (m && !Array.isArray(m) && m.transparent && !m.depthWrite)) o.visible = false;
    });
  };
  gtao.output = GTAOPass.OUTPUT.Default;
  gtao.blendIntensity = 0.85;
  gtao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.6, thickness: 1.2, scale: 1.0, samples: 12 });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
  composer.addPass(gtao);
}
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.5, 0.55, 0.85);
composer.addPass(bloom);
if (HIGH) {
  bokeh = new BokehPass(scene, camera, { focus: 3.0, aperture: 0.0022, maxblur: 0.008 });
  bokeh.enabled = false;
  composer.addPass(bokeh);
}
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uHurt: { value: 0 }, uFade: { value: 0 }, uAberr: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform float uHurt; uniform float uFade; uniform float uAberr; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      // lens fringing toward the frame edges; a big impact (uAberr) splits the channels hard and adds a short radial blur
      vec2 dv = (vUv - 0.5); float e = dot(dv, dv);
      float ab = 0.012 + uAberr * 0.09;
      vec4 c = texture2D(tDiffuse, vUv);
      if (uAberr > 0.01) { vec3 acc = c.rgb; for (int i = 1; i < 6; i++) acc += texture2D(tDiffuse, vUv - dv * float(i) * 0.012 * uAberr).rgb; c.rgb = acc / 6.0; }
      c.r = texture2D(tDiffuse, vUv + dv * (e * ab + uAberr * 0.006)).r; c.b = texture2D(tDiffuse, vUv - dv * (e * ab + uAberr * 0.006)).b;
      float l = dot(c.rgb, vec3(0.299,0.587,0.114));
      c.rgb = mix(c.rgb, c.rgb*vec3(1.06,0.98,0.88), smoothstep(0.05,0.6,l));
      c.rgb = mix(c.rgb, c.rgb*vec3(0.86,0.92,1.08), 1.0-smoothstep(0.0,0.25,l));
      // gentle filmic S-curve (applied in linear HDR before tone mapping: lift contrast in the mids, keep the toe)
      c.rgb = c.rgb * (1.0 + 0.12 * (smoothstep(0.0, 0.8, l) - 0.5));
      float r = length(vUv-0.5)*1.45;
      float v = smoothstep(1.25, 0.35, r); c.rgb *= mix(0.55, 1.0, v);
      c.rgb = mix(c.rgb, vec3(0.55,0.05,0.25), uHurt * smoothstep(0.35, 1.1, r));
      c.rgb += (h(vUv*vec2(1920.,1080.)+uTime) - 0.5) * 0.025;
      c.rgb = mix(c.rgb, vec3(0.03,0.025,0.02), uFade);
      gl_FragColor = c; }`,
});
composer.addPass(grade);
composer.addPass(new OutputPass());
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  gtao?.setSize(innerWidth, innerHeight);
});

// ------------------------------------------------------------------ input
const keys = new Set();
let story = null, cinema = null;   // created once the characters are loaded
let fadeTarget = null, fadeRate = 1;
addEventListener('keydown', e => {
  if (e.repeat || !story || cinema?.active) return;
  keys.add(e.code);
  if (e.code === 'KeyF') cast(keys.has('ShiftLeft') || keys.has('ShiftRight') ? 'strong' : 'flick');
  if (e.code === 'KeyE') story.onTalk();
  if (e.code === 'Space') { e.preventDefault(); dodge(); }
  if (e.code === 'KeyQ' && knocked < 0) story.onUnite();
});
addEventListener('keyup', e => keys.delete(e.code));
let yaw = LEVEL === 'cottage' ? Math.PI : 0, pitch = 0.18, dist = 3.4, drag = null;
renderer.domElement.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; renderer.domElement.setPointerCapture(e.pointerId); });
renderer.domElement.addEventListener('pointermove', e => {
  if (!drag) return;
  yaw -= (e.clientX - drag.x) * 0.005; pitch = THREE.MathUtils.clamp(pitch + (e.clientY - drag.y) * 0.004, -0.35, 1.1);
  drag = { x: e.clientX, y: e.clientY };
});
addEventListener('pointerup', () => drag = null);
addEventListener('wheel', e => { dist = THREE.MathUtils.clamp(dist * (1 + Math.sign(e.deltaY) * 0.1), 1.2, 8); }, { passive: true });

// ------------------------------------------------------------------ collisions
function collide(p, r = 0.28) {
  const b = lib.bounds;
  p.x = THREE.MathUtils.clamp(p.x, b.x0 + r, b.x1 - r); p.z = THREE.MathUtils.clamp(p.z, b.z0 + r, b.z1 - r);
  for (const c of lib.colliders) {
    // levels: a box under your feet (up on a gallery) or wholly above your head doesn't stop you
    if ((p.y > 0.5 && c.y1 != null && p.y > c.y1 - 0.35) || (c.y0 != null && p.y + 1.7 < c.y0)) continue;
    const cx = THREE.MathUtils.clamp(p.x, c.x0, c.x1), cz = THREE.MathUtils.clamp(p.z, c.z0, c.z1);
    const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
      else {
        const opts = [[c.x0 - r - p.x, 0], [c.x1 + r - p.x, 0], [0, c.z0 - r - p.z], [0, c.z1 + r - p.z]];
        const [mx, mz] = opts.sort((a, b) => Math.hypot(...a) - Math.hypot(...b))[0]; p.x += mx; p.z += mz;
      }
    }
  }
}
function turnToward(obj, dir, dt, rate = 10) {
  const target = Math.atan2(dir.x, dir.z);
  let d = target - obj.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
  obj.rotation.y += d * (1 - Math.exp(-dt * rate));
}

// ------------------------------------------------------------------ UI
const $ = id => document.getElementById(id);
let lineTimer = 0, uiSpeaker = null, markTarget = null;
const voice = createVoice(LEVEL);
const voiced = { Harry: false, Draco: false };   // was this character's latest line a recording?
const ui = {
  // shows the line, plays its recording, and returns how long it stays up (at least the length of the voice)
  say(who, text, secs = 3.8) {
    uiSpeaker = who; $('line').innerHTML = `<span class="who">${who}</span>${text}`; $('line').classList.add('show');
    const dur = voice.speak(who, text); voiced[who] = dur > 0;
    lineTimer = Math.max(secs, dur + 0.45);
    return lineTimer;
  },
  objective(text) { $('objective').innerHTML = text || ''; $('objective').classList.toggle('show', !!text); if (!text) markTarget = null; },
  // where to go: a Vector3, a function returning one (a moving target), or null. Shown as a diamond in the world.
  mark(target) { markTarget = target; },
  bossBar(show, frac = 1, label = '') { $('boss').classList.toggle('show', show); $('bossfill').style.width = `${Math.max(0, frac) * 100}%`; if (label) $('bossname').textContent = label; },
  hearts(n, max) { $('hearts').innerHTML = Array.from({ length: max }, (_, i) => `<span class="${i < n ? 'on' : ''}">&#9829;</span>`).join(''); },
  card(html) { $('card').innerHTML = html; $('card').classList.toggle('show', !!html); },
  prompt(html) { $('prompt').innerHTML = html || ''; $('prompt').classList.toggle('show', !!html); },
};
// the school and the cottage have no spellwork: show only the controls that do something there
if (LEVEL !== 'library') $('help').innerHTML = '<b>W A S D</b> walk · <b>Shift</b> run · <b>drag</b> look · <b>wheel</b> zoom · <b>E</b> talk / use';
setTimeout(() => $('help').style.opacity = 0, 10000);   // the controls show once, then get out of the way

// ------------------------------------------------------------------ characters
// the epilogue uses the grown-up outfits when they exist (art/characters/<name>_adult.glb)
async function pickModel(name) {
  if (LEVEL !== 'cottage') return ART + name + '.glb';
  const adult = ART + name + '_adult.glb';
  try { const r = await fetch(adult, { method: 'HEAD' }); if (r.ok) return adult; } catch {}
  return ART + name + '.glb';
}
const [harryUrl, dracoUrl] = await Promise.all([pickModel('harry'), pickModel('draco')]);
const [harry, draco] = await Promise.all([
  loadCharacter(harryUrl, { idle: [Q.get('idle'), 'idle_calm', 'look_around'].filter(Boolean), walk: ['walk_easy', 'trudge'] }),
  loadCharacter(dracoUrl, { idle: [Q.get('didle'), 'idle_elegant_a', 'idle_poised', 'idle_calm', 'look_around'].filter(Boolean), walk: [Q.get('dwalk'), 'walk_draco_a', 'walk_easy', 'walk_graceful', 'trudge'].filter(Boolean) }),   // (walk_graceful kicked the heel up like a prance)
]);
scene.add(harry.root, draco.root);
setupHair(harry); setupHair(draco);   // strand cards first, so sway hooks the final hair material
setupMouth(harry); setupMouth(draco);
const hSway = attachSway(harry), dSway = attachSway(draco);
setupSkin(harry, { height: 1.75 }); setupSkin(draco, { height: 1.65 });   // after sway: it chains onto sway's shader patch
const WIND = LEVEL === 'library' ? null : new THREE.Vector3(0.6, 0, 0.35);   // a light breeze outdoors
harry.root.position.copy(lib.spawn); harry.root.rotation.y = LEVEL === 'cottage' ? 0 : Math.PI;
draco.root.position.copy(lib.dracoSpawn ?? new THREE.Vector3(1.2, 0, 4.7)); draco.root.rotation.y = LEVEL === 'cottage' ? -Math.PI / 2 : Math.PI * 0.85;
// title card: wait for the voice lines and one click / key (browsers only allow sound after a user gesture)
await voice.ready;
if (!Q.has('auto')) {
  $('loading').innerHTML = `<div style="text-align:center">${$('loading').textContent}<div style="margin-top:18px;font-size:11px;letter-spacing:.25em;opacity:.7">CLICK OR PRESS ANY KEY TO BEGIN &nbsp;·&nbsp; SOUND ON</div></div>`;
  await new Promise(res => {
    const go = e => { e.stopPropagation(); removeEventListener('pointerdown', go, true); removeEventListener('keydown', go, true); res(); };
    addEventListener('pointerdown', go, true); addEventListener('keydown', go, true);
  });
}
$('loading').classList.add('gone');

// ------------------------------------------------------------------ magic + boss
const magic = createMagic(scene, lib);
magic.daylight = LEVEL === 'cottage';
const hWand = magic.makeWand({ glow: 0xffc070, model: 'wand_a' });
const dWand = magic.makeWand({ wood: 0x1c1410, ringColor: 0x9fd8b0, glow: 0x39d98a, model: 'wand_b' });
// the wyrm lives in the library; the cottage gets an inert stand-in with the same shape
const wyrm = LEVEL === 'library' ? createWyrm(scene, magic, { riftAt: new THREE.Vector3(0, 0, -3.6), hp: Number(Q.get('hp')) || 240, camera, renderer })
  : { S: { alive: false, heartOpen: 0, state: 'hidden', weakened: false, t: 0, headPos: new THREE.Vector3(), slamAt: new THREE.Vector3(0, 0, 999) }, hp: 0, maxHp: 1, update() {} };
function setWands(v) { for (const w of [hWand, dWand]) { w.obj.visible = v; w.light.visible = v; } harry.setGrip(v ? 1 : 0); draco.setGrip(v ? 1 : 0); }

// casting: several takes per kind, each with its clip window and release moment measured from the wand hand's path
// (release = the arm snapping out to full reach; the strong takes wind the arm back first). A caster never repeats
// the take it just used.
const CAST = {
  flick: [
    { clip: 'cast_flick', from: 1.0, to: 2.85, release: 1.55 },
    { clip: 'cast_flick_v2_a', from: 0.85, to: 3.3, release: 1.4 },
    { clip: 'cast_flick_v2_b', from: 1.35, to: 3.7, release: 1.95 },
    { clip: 'cast_flick_v2_c', from: 1.05, to: 2.95, release: 1.6 },
  ],
  strong: [
    { clip: 'cast_strong', from: 1.0, to: 3.9, release: 2.15 },
    { clip: 'cast_strong_v4_a', from: 1.05, to: 2.7, release: 1.62 },
    { clip: 'cast_strong_v4_b', from: 1.0, to: 3.15, release: 1.6 },
    { clip: 'cast_strong_v4_c', from: 1.15, to: 3.1, release: 1.82 },
  ],
  // the battle set (motion/clips_v6.csv): short, sharp casts from the ready stance, used while fighting
  flick_battle: [
    { clip: 'battle_cast_quick_a', from: 0.45, to: 1.95, release: 1.13 },   // (measured: full reach 0.75 m at 1.13 s)
    { clip: 'battle_cast_quick_a', from: 0.6, to: 1.75, release: 1.13, rate: 1.2 },
  ],
  strong_battle: [
    { clip: 'battle_cast_lunge', from: 0.15, to: 2.2, release: 0.93 },   // (full reach 0.72 m at 0.93 s)
  ],
};
function makeCaster(ch, wand) {
  return { ch, wand, t: -1, kind: 'flick', spell: 'flick', at: 0.5, end: 1.3, fired: false, lastY: 0, aim: null, onRelease: null, last: {} };
}
const hc = makeCaster(harry, hWand), dc = makeCaster(draco, dWand);
function startCast(c, kind, spell, aimFn, onRelease) {
  if (c.t >= 0 || c.knocked) return false;
  const set = story?.inFight && CAST[kind + '_battle']?.some(k => c.ch.has(k.clip)) ? CAST[kind + '_battle'] : CAST[kind];
  const takes = set.filter(k => c.ch.has(k.clip)), pool = takes.length > 1 ? takes.filter(k => k !== c.last[kind]) : takes;
  const k = pool[Math.floor(Math.random() * pool.length)] ?? CAST[kind][0]; c.last[kind] = k;
  const g = c.ch.gesture(k.clip, { from: k.from, to: k.to, rate: k.rate ?? 1 });
  c.t = 0; c.kind = kind; c.spell = spell; c.fired = false; c.at = (k.release - k.from) / (k.rate ?? 1); c.end = g ? g.end : 1.5; c.aim = aimFn; c.onRelease = onRelease;
  c.wand.kind = spell;
  return true;
}
function updateCaster(c, dt) {
  if (c.t < 0) return;
  c.t += dt;
  const handY = c.ch.bone('RightHand').getWorldPosition(new THREE.Vector3()).y - c.ch.root.position.y;
  c.wand.charge = c.fired ? Math.max(0, 1 - (c.t - c.at) * 4) : Math.min(1, c.t / c.at);
  // release at the take's measured moment: the arm reaching full extension
  if (!c.fired && c.t >= c.at) {
    c.fired = true;
    if (c.onRelease) c.onRelease(); else magic.fire(c.spell, c.wand, c.aim());
  }
  c.lastY = handY;
  if (c.t > Math.max(c.end, c.at + 0.6)) { c.t = -1; c.wand.charge = 0; }
}
function aimPoint() { const d = new THREE.Vector3(); camera.getWorldDirection(d); return camera.position.clone().addScaledVector(d, 25); }
function cast(kind) {
  if (!story.canCast(kind) || knocked >= 0 || dodgeT >= 0 || cinema.active) return;
  if (startCast(hc, kind, kind, aimPoint)) story.onCast(kind);
}

// ------------------------------------------------------------------ hearts, dodging, knock-downs
const MAX_HEARTS = 5;
let hFallV = 0, dTurn = null;
let hearts = MAX_HEARTS, invuln = 0, dodgeT = -1, dodgeDir = new THREE.Vector3(), dodgeCool = 0, hurt = 0, knocked = -1;
ui.hearts(hearts, MAX_HEARTS);
if (LEVEL !== 'library') $('hearts').style.display = 'none';
function dodge() {
  if (dodgeCool > 0 || knocked >= 0 || !story.inFight) return;
  const mv = moveInput();
  dodgeDir.copy(mv.lengthSq() > 0 ? mv.normalize() : new THREE.Vector3(-Math.sin(harry.root.rotation.y), 0, -Math.cos(harry.root.rotation.y)));
  dodgeT = 0; dodgeCool = 0.9; invuln = 0.6; hc.t = -1; hWand.charge = 0;
  // a quick hop to the side it goes (battle set), else the old dodge
  const ry = harry.root.rotation.y, side = dodgeDir.x * -Math.cos(ry) + dodgeDir.z * Math.sin(ry);
  const hop = side >= 0 ? 'battle_dodge_r' : 'battle_dodge_l';
  if (harry.has(hop)) harry.gesture(hop, { from: 0.0, to: 1.35, rate: 1.35 }); else harry.gesture('fx_dodge', { from: 0.1, to: 1.0, rate: 1.4 });
  for (let i = 0; i < 20; i++) magic.P.emit(harry.root.position.clone().add(new THREE.Vector3(0, 0.1, 0)), new THREE.Vector3((Math.random() - 0.5) * 2, 0.4, (Math.random() - 0.5) * 2), new THREE.Color(0x8a7a6a), { life: 0.5, size: 0.06, drag: 3, grav: -0.5 });
}
// big boss impacts (slam, heavy hits, death) punch the screen: channel split + radial blur, plus camera shake
let aberr = 0;
wyrm.S.onImpact = k => { aberr = Math.max(aberr, k); magic.addShake(0.25 * k); };
wyrm.S.onHitPlayer = (i, dmg) => {
  if (i === 1) { if (dc.t < 0) draco.has('battle_hit') ? draco.gesture('battle_hit', { from: 0.0, to: 1.8, rate: 1.3 }) : draco.gesture('fx_hit_body', { from: 0.0, to: 1.2, rate: 1.2 }); draco.face?.flinch(); return; }
  if (invuln > 0 || knocked >= 0) return;
  hearts = Math.max(0, hearts - dmg); ui.hearts(hearts, MAX_HEARTS); hurt = 1; invuln = 0.8; hc.t = -1; hWand.charge = 0;
  harry.face?.flinch();
  magic.addShake(0.15);
  if (hearts <= 0) { knocked = 0; harry.gesture('fx_fall_back', { from: 0.2, to: 3.0 }); story.onKnocked(); }
  else if (harry.has('battle_hit')) harry.gesture('battle_hit', { from: 0.0, to: 1.8, rate: 1.3 });
  else harry.gesture('fx_hit_body', { from: 0.0, to: 1.1, rate: 1.2 });
};

// ------------------------------------------------------------------ Draco's brain (follow / teach / fight)
const dracoAI = { mode: 'follow', castCool: 2.5, goal: new THREE.Vector3() };
const nav = createNav(lib), dFollow = createFollower(nav);   // Draco walks around furniture instead of into it
function dracoAim() {
  const tgts = [...magic.targets].filter(t => t.active !== false);
  if (wyrm.S.alive && tgts.length) return (wyrm.S.heartOpen > 0.5 ? [...magic.targets][0] : [...magic.targets][1]).pos();
  return harry.root.position.clone().add(new THREE.Vector3(0, 1.5, 0));
}

// ------------------------------------------------------------------ story
cinema = createCinema({ camera, chars: { Harry: harry, Draco: draco }, ui, lib });
// A conversation needs the two of them together. If a scene between Harry and Draco starts with them far apart or
// on different floors (Harry up on the library gallery, out in the lane, wedged behind furniture), a short fade
// brings them together at a free spot Draco can reach, facing each other, instead of talking across the room.
async function gather({ maxGap = 4, d = 1.35 } = {}) {
  const hp = harry.root.position, dp = draco.root.position;
  const gap = Math.hypot(hp.x - dp.x, hp.z - dp.z), dy = Math.abs(hp.y - dp.y);
  if (gap < maxGap && dy < 0.3) return;
  const f = grade.uniforms.uFade, f0 = f.value;
  fadeTarget = 1; fadeRate = 1 / 0.3; await new Promise(r => setTimeout(r, 380));
  if (hp.y > 0.3) {   // Harry is up somewhere (the gallery): he comes down beside Draco
    const want = dp.clone().add(new THREE.Vector3(d, 0, 0)), route = nav.path(dp, want), at = route[route.length - 1] ?? want;
    hp.set(at.x, 0, at.z);
  } else {            // Draco comes to Harry, on the side she can reach
    const dir = dp.clone().sub(hp).setY(0); if (dir.lengthSq() < 1e-4) dir.set(1, 0, 0); dir.normalize();
    const want = hp.clone().addScaledVector(dir, d).setY(0), route = nav.path(want, want), at = route[route.length - 1] ?? want;
    dp.set(at.x, 0, at.z); dFollow.reset();
  }
  const ab = dp.clone().sub(hp).setY(0).normalize();
  harry.root.rotation.y = Math.atan2(ab.x, ab.z); draco.root.rotation.y = Math.atan2(-ab.x, -ab.z);
  rig.snap(); fadeTarget = f0; fadeRate = 1 / 0.45;
}
cinema.bodies = () => [harry.root.position, draco.root.position, ...(crowd?.agents ?? []).filter(a => !a.gone).map(a => a.root.position)];
{ const play0 = cinema.play.bind(cinema);
  cinema.play = async (beats, opts = {}) => {
    const both = beats.some(b => b.who === 'Harry') && beats.some(b => b.who === 'Draco');
    if (both && opts.gather !== false) await gather();
    return play0(beats, opts);
  }; }
story = ({ cottage: createCottageStory, school: createSchoolStory, library: createStory })[LEVEL]({ scene, ui, lib, magic, wyrm, harry, draco, hc, dc, startCast, dracoAI, setWands, cinema,
  fadeTo: (v, secs = 1) => { fadeTarget = v; fadeRate = 1 / Math.max(0.05, secs); }, keyDown: k => keys.has(k), heal: () => { hearts = MAX_HEARTS; ui.hearts(hearts, MAX_HEARTS); }, getHarryPos: () => harry.root.position, fade: v => grade.uniforms.uFade.value = v });

// ------------------------------------------------------------------ loop
const clock = new THREE.Clock();
const tmp = new THREE.Vector3();
const rig = createCameraRig({ camera, lib });
wyrm.S.onImpactAt = (at, k) => rig.impact(at, k);
// background students (crowd.js): they wander / chat / read, and panic when the wyrm rises
let crowd = null;
createCrowd(scene, lib, { talk: TALK[LEVEL] ?? [], voice, pitch: Object.fromEntries(Object.entries(NPC_VOICE).map(([k, v]) => [k, v[2]])) }).then(c => {
  crowd = c;
  // every student can be hit by a spell (no aim assist toward them): crowd.js plays the hit, main adds the dazed
  // sparkle and Draco's interest
  for (const ag of c.agents) magic.targets.add({
    assist: false, radius: 0.3, get active() { return !ag.gone; },
    pos: () => c.chest(ag),
    hitTest: p => c.hitTest(ag, p),
    onHit: (kind, at, origin) => onNpcHit(ag, kind, at, origin),
  });
});
// ------------------------------------------------------------------ a spell hits a student
let npcInterest = null, npcQuipCool = 0, npcQuip = 0;
const dazed = [];   // { ag, t, dur, color }
function onNpcHit(ag, kind, at, origin) {
  crowd.hit(ag, kind, origin ?? harry.root.position);
  const strong = kind === 'strong' || kind === 'united';
  dazed.push({ ag, t: 0, dur: strong ? 3.2 : 2.0, color: new THREE.Color(SPELLS[kind]?.glow ?? 0xffc070) });
  magic.addShake(strong ? 0.08 : 0.03);
  // Draco: turns to look, laughs or points, and has something to say about it
  npcInterest = { ag, t: 0, dur: 4.5, turn: false, head: () => crowd.head(ag) };
  if (dc.t < 0 && !cinema.active) draco.gesture(strong ? 'laugh_a' : ['point_a', 'laugh_a', 'nod_a'][npcQuip % 3]);
  if (npcQuipCool <= 0 && !cinema.active) {
    const lines = kind === 'draco' ? ['...That one was an accident.', "Oops. Don't tell anyone."] : strong
      ? ['Merlin, Potter. He\'ll feel that tomorrow.', 'Remind me never to annoy you.', 'That was a person, not a wisp.']
      : ['Potter! Those are students, not targets.', 'Ha. Do that again.', 'Madam Pince is going to murder you.', 'Five points from... someone.'];
    ui.say('Draco', lines[npcQuip++ % lines.length], 2.6); npcQuipCool = 5;
  }
}
if (wyrm.emerge) { const em = wyrm.emerge; wyrm.emerge = (...a) => { const r = em(...a); crowd?.react('emerge', wyrm.S.headPos.clone().setY(0)); reactAll('look_up_alarm'); return r; }; }
wyrm.S.onSlam = at => { crowd?.react('slam', at); for (const [ch, c] of [[harry, hc], [draco, dc]]) if (c.t < 0 && knocked < 0 && ch.root.position.distanceTo(at) < 7) ch.gesture('brace_shock', { rate: 1.1 }); };
{ const prev = wyrm.S.onDefeated; wyrm.S.onDefeated = (...a) => { prev?.(...a); crowd?.react('calm'); }; }
// a one-shot reaction for both heroes, if the build has the clip and they are free
function reactAll(clip) { for (const [ch, c] of [[harry, hc], [draco, dc]]) if (c.t < 0 && ch.has(clip)) ch.gesture(clip); }
// heroes and students push each other apart (no walking through people)
function separate(p, others, r = 0.62) {
  for (const o of others) {
    if (o === p) continue;
    const s = tmp.subVectors(p, o).setY(0), l = s.length();
    if (l < r && l > 1e-4) p.addScaledVector(s.normalize(), (r - l) * 0.5);
  }
}
let hSpeed = 0, dSpeed = 0, frames = 0, fpsT = 0, reticleOn = null;
function moveInput() {
  const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), right = new THREE.Vector3(-fwd.z, 0, fwd.x), mv = new THREE.Vector3();
  if (keys.has('KeyW') || keys.has('ArrowUp')) mv.add(fwd);
  if (keys.has('KeyS') || keys.has('ArrowDown')) mv.sub(fwd);
  if (keys.has('KeyD') || keys.has('ArrowRight')) mv.add(right);
  if (keys.has('KeyA') || keys.has('ArrowLeft')) mv.sub(right);
  return mv;
}
// what each character's living layer needs this frame: a look target, whether they are talking, and their motion
const motionPrev = { h: { rot: 0, speed: 0 }, d: { rot: 0, speed: 0 } };
function livingCtx(ch, key, dt, speed) {
  const me = key === 'h', other = me ? draco : harry, p = motionPrev[key];
  let dr = ch.root.rotation.y - p.rot; dr = Math.atan2(Math.sin(dr), Math.cos(dr));
  const ctx = { turnRate: dr / Math.max(dt, 1e-3), speed, accel: (speed - p.speed) / Math.max(dt, 1e-3) };
  p.rot = ch.root.rotation.y; p.speed = speed;
  // the other's real head (seated, crouched or standing), not a fixed height above their feet
  const hb = other.bone('Head');
  const otherHead = hb ? hb.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.06, 0)) : other.root.position.clone().add(new THREE.Vector3(0, me ? 1.5 : 1.58, 0));
  const near = ch.root.position.distanceTo(other.root.position) < 5;
  const caster = me ? hc : dc;
  if (caster.t >= 0 && caster.aim) ctx.lookAt = caster.aim();
  else if (cinema.active) ctx.lookAt = otherHead;
  else if (story.inFight && wyrm.S.alive) ctx.lookAt = wyrm.S.headPos;
  else if (npcInterest && !me) ctx.lookAt = npcInterest.head();   // Draco watching the student Harry just hit
  else if (near && speed < 1.5) ctx.lookAt = otherHead;
  ctx.lip = voice.lip(me ? 'Harry' : 'Draco');   // the recorded line's viseme track, while it plays
  // a recorded line moves the mouth only while its audio plays; unrecorded lines fall back to procedural talking
  const name = me ? 'Harry' : 'Draco';
  ctx.speaking = !!ctx.lip || (!voiced[name] && ((cinema.active && cinema.speaking === ch) || (uiSpeaker === name && lineTimer > 0.4)));
  // resting expression for the moment: set jaw in a fight, warm in the epilogue, a little proud for Draco elsewhere
  ctx.emotion = story.inFight && wyrm.S.alive ? 'determined' : LEVEL === 'cottage' ? 'soft' : me ? 'neutral' : 'smirk';
  ctx.mood = story.inFight ? 1 : LEVEL === 'cottage' ? 0.8 : 0.35;
  return ctx;
}
function frame() {
  const dt = Math.min(clock.getDelta(), 1 / 20), t = clock.elapsedTime;
  const camFwd = new THREE.Vector3(); camera.getWorldDirection(camFwd);
  const flatFwd = camFwd.clone().setY(0).normalize();

  // --- Harry
  invuln -= dt; dodgeCool -= dt; hurt *= Math.exp(-dt * 3);
  if (knocked >= 0) {
    knocked += dt; hSpeed = 0;
    if (knocked > 2.6 && knocked < 2.7) { harry.gesture('stand_up_dazed', { from: 0.0, to: 2.4, rate: 1.2 }); }
    if (knocked > 4.6) { knocked = -1; invuln = 1.5; story.onRecovered(); }
  }
  const mv = knocked >= 0 || story.locked || cinema.active ? new THREE.Vector3() : moveInput();
  const run = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const want = mv.lengthSq() > 0 ? (run ? harry.runSpeed : harry.walkSpeed) : 0;
  hSpeed += (want - hSpeed) * (1 - Math.exp(-dt * (want > hSpeed ? 5 : 8)));
  // fighting: Harry keeps his eyes on the wyrm and sidesteps / backs off while walking (running still turns him);
  // the ready stance, low run and sidesteps come from the battle set
  const lockOn = story.inFight && wyrm.S.alive && !run && knocked < 0;
  harry.setStyle(story.inFight && wyrm.S.alive ? 'battle' : 'calm'); draco.setStyle(dracoAI.mode === 'fight' && wyrm.S.alive ? 'battle' : 'calm');
  let hStrafe = 0;
  if (lockOn) {
    const toW = wyrm.S.headPos.clone().sub(harry.root.position).setY(0);
    if (toW.lengthSq() > 1e-3 && hc.t < 0) turnToward(harry.root, toW.normalize(), dt, 8);
    if (mv.lengthSq() > 0) { const ry = harry.root.rotation.y, m = mv.clone().normalize(); hStrafe = m.x * -Math.cos(ry) + m.z * Math.sin(ry); }
  } else if (mv.lengthSq() > 0 && hc.t < 0) { mv.normalize(); turnToward(harry.root, mv, dt, 9); }
  // in a talk scene Harry turns to Draco once she is near
  if (cinema.active && hc.t < 0 && !story.seatH) { const d = draco.root.position.clone().sub(harry.root.position).setY(0); if (d.length() < 4 && d.length() > 0.05) turnToward(harry.root, d.normalize(), dt, 3); }
  if (hc.t >= 0) turnToward(harry.root, flatFwd, dt, 14);
  const heading = new THREE.Vector3(Math.sin(harry.root.rotation.y), 0, Math.cos(harry.root.rotation.y));
  if (dodgeT >= 0) {
    dodgeT += dt; const v = 6.5 * Math.max(0, 1 - dodgeT / 0.45);
    harry.root.position.addScaledVector(dodgeDir, v * dt);
    if (dodgeT > 0.45) dodgeT = -1;
  } else {
    // casting lets you strafe slowly in any direction
    if (hc.t >= 0 && mv.lengthSq() > 0) harry.root.position.addScaledVector(mv.normalize(), 0.8 * dt);
    else if (lockOn && mv.lengthSq() > 0) harry.root.position.addScaledVector(mv.normalize(), hSpeed * dt * (harry.busy ? 0.3 : 1));
    else harry.root.position.addScaledVector(heading, hSpeed * dt * (harry.busy ? 0.3 : 1));
  }
  if (!story.seatH && !story.spotSeat) collide(harry.root.position);
  if (lib.groundAt && !story.seatH) {   // stairs and the gallery: step up onto what is underfoot, fall onto what is below
    const p = harry.root.position, gy = lib.groundAt(p.x, p.z, p.y);
    if (gy >= p.y) { p.y = gy; hFallV = 0; } else { hFallV += 9.8 * dt; p.y = Math.max(gy, p.y - hFallV * dt); }
  }
  harry.ctx = livingCtx(harry, 'h', dt, hSpeed); harry.ctx.strafe = hStrafe;
  harry.update(dt, harry.busy ? 0 : hSpeed);
  updateCaster(hc, dt);

  // --- Draco
  const hp = harry.root.position, dp = draco.root.position;
  if (dracoAI.mode === 'fight' && wyrm.S.alive) {
    // keep to Harry's side, out of the slam zone, and cast at the heart / head
    const toBoss = wyrm.S.headPos.clone().setY(0).sub(hp).normalize();
    const side = new THREE.Vector3(-toBoss.z, 0, toBoss.x);
    dracoAI.goal.copy(hp).addScaledVector(side, 2.6).addScaledVector(toBoss, -0.6);
    if (dracoAI.goal.distanceTo(wyrm.S.slamAt) < 2.6 && wyrm.S.state === 'slam') dracoAI.goal.addScaledVector(side, 2.5);
    dracoAI.castCool -= dt;
    if (dracoAI.castCool <= 0 && dc.t < 0 && !wyrm.S.weakened && wyrm.S.state !== 'rising') {
      startCast(dc, 'flick', 'draco', dracoAim); dracoAI.castCool = 2.4 + Math.random() * 1.6;
    }
  } else if (dracoAI.mode === 'practice') {
    // practising in the garden: stay a step to Harry's side and wake a flower now and then
    const toC = (lib.gardenCentre ?? hp).clone().sub(hp).setY(0); if (toC.lengthSq() < 1e-4) toC.set(1, 0, 0); toC.normalize();
    dracoAI.goal.copy(hp).addScaledVector(new THREE.Vector3(-toC.z, 0, toC.x), 1.8);
    dracoAI.castCool -= dt;
    const tgt = dracoAI.castCool <= 0 && dc.t < 0 ? dracoAI.pick?.() : null;
    if (tgt) { startCast(dc, 'flick', 'draco', () => tgt); dracoAI.castCool = 5 + Math.random() * 3; }
  } else if (dracoAI.mode === 'hold') {
    dracoAI.goal.copy(dp);
  } else if (dracoAI.mode === 'goto') {
    // goal set by the story
  } else {
    const back = dp.clone().sub(hp).setY(0);
    dracoAI.goal.copy(back.length() > 2.0 ? hp.clone().addScaledVector(back.normalize(), 1.8) : dp);
  }
  const gd = dracoAI.goal.clone().sub(dp).setY(0).length();
  // gait with hysteresis (no flicking between walk and stand, or walk and run, at a threshold)
  if (gd > 4.0 || (hSpeed > harry.walkSpeed * 1.3 && gd > 2.4)) dracoAI.running = true; else if (gd < 1.8) dracoAI.running = false;
  if (gd > 0.6) dracoAI.walking = true; else if (gd < 0.3) dracoAI.walking = false;
  let dWant = dc.t >= 0 || story.seatD ? 0 : dracoAI.running ? draco.runSpeed : dracoAI.walking ? draco.walkSpeed : 0;
  // walking with Harry: match his pace (a longer, quicker stride when she has ground to make up, an easy one when
  // close), instead of falling behind at her own slower walk and breaking into a run every few seconds
  if (dWant === draco.walkSpeed && (dracoAI.mode === 'follow' || dracoAI.mode === 'practice'))
    dWant = THREE.MathUtils.clamp(hSpeed * 0.9 + (gd - 0.6) * 0.8, draco.walkSpeed * 0.65, draco.walkSpeed * 1.45);
  if (npcInterest && dc.t < 0 && dWant === 0) npcInterest.turn = true;
  // head for the next corner of a path around the furniture, not straight at the goal
  const wp = dFollow.step(dp, dracoAI.goal, dt, dWant > 0);
  dracoAI.arrived = dFollow.arrived;   // the story's "has she got there yet" checks use this
  const toGoal = wp.clone().sub(dp).setY(0);
  // last resort: still no closer after 4 s (boxed in, or the goal itself unreachable) -> step to the goal's nearest
  // free spot, so a scene waiting for her to arrive always goes on
  if (dFollow.stuck > 4 && !story.seatD) {
    const route = nav.path(dp, dracoAI.goal), to = route[route.length - 1];
    dp.set(to.x, dp.y, to.z); dFollow.reset(); console.info('[nav] Draco was stuck; moved to', to.x.toFixed(2), to.z.toFixed(2));
  }
  dSpeed += (dWant - dSpeed) * (1 - Math.exp(-dt * 4));
  if (story.seatD) dSpeed = 0;   // seated: no gliding on with the walk she sat down from (it slid her off the bench)
  const faceTarget = dc.t >= 0 ? dc.aim().clone().sub(dp).setY(0) : dSpeed > 0.15 ? toGoal : npcInterest?.turn ? npcInterest.ag.root.position.clone().sub(dp).setY(0) :(dracoAI.mode === 'fight' && wyrm.S.alive ? wyrm.S.headPos.clone().sub(dp).setY(0) : hp.clone().sub(dp).setY(0));
  // standing and needing to face somewhere well off to the side, she turns with steps (the turn clips) instead of
  // pivoting on her heels; the root turns at the clip's pace
  if (dTurn) {
    dTurn.t += dt; const k = Math.min(1, dTurn.t / dTurn.secs), e = k * k * (3 - 2 * k);
    draco.root.rotation.y = dTurn.y0 + dTurn.angle * e;
    if (k >= 1 || dSpeed > 0.3) dTurn = null;
  } else if (faceTarget.lengthSq() > 1e-4 && !story.seatD) {
    const want = Math.atan2(faceTarget.x, faceTarget.z); let dd = want - draco.root.rotation.y; dd = Math.atan2(Math.sin(dd), Math.cos(dd));
    const st = dSpeed < 0.1 && dc.t < 0 && Math.abs(dd) > 1.0 ? draco.turnStep(dd) : null;
    if (st) dTurn = { t: 0, secs: st.secs, angle: dd, y0: draco.root.rotation.y };
    else turnToward(draco.root, faceTarget.normalize(), dt, dSpeed > 0.15 ? 6 : 4);
  }
  const dHead = new THREE.Vector3(Math.sin(draco.root.rotation.y), 0, Math.cos(draco.root.rotation.y));
  dp.addScaledVector(dHead, dSpeed * dt);
  // people collision: Harry and Draco share the push (the one standing still gives way less), students too
  const bodies = crowd?.bodies() ?? [];
  if (!cinema.active && !story.seatH && !story.seatD) {
    const sep = tmp.subVectors(dp, hp).setY(0), l = sep.length();
    if (l < 0.62 && l > 1e-4) { const k = 0.62 - l, wh = hSpeed > dSpeed ? 0.65 : 0.35; sep.normalize(); hp.addScaledVector(sep, -k * wh); dp.addScaledVector(sep, k * (1 - wh)); }
    separate(hp, bodies, 0.6); separate(dp, bodies, 0.6);
  } else if (cinema.active && !story.seatH && !story.seatD) {
    // in a scene the staging puts them close, but never inside each other: Draco gives way, gently
    const sep = tmp.subVectors(dp, hp).setY(0), l = sep.length();
    if (l < 0.5 && l > 1e-4) dp.addScaledVector(sep.normalize(), (0.5 - l) * Math.min(1, dt * 6));
    separate(dp, bodies, 0.55);
  }
  if (!story.seatD) collide(dp); if (!story.seatH && !story.spotSeat) collide(hp);
  crowd?.update(dt, { heroes: [hp, dp] });
  // spell-struck students: a ring of sparks circling the head while dazed; Draco's interest fades after a few seconds
  npcQuipCool -= dt;
  if (npcInterest && (npcInterest.t += dt) > npcInterest.dur) npcInterest = null;
  for (let i = dazed.length - 1; i >= 0; i--) {
    const z = dazed[i]; z.t += dt; if (z.t > z.dur || z.ag.gone) { dazed.splice(i, 1); continue; }
    const h = crowd.head(z.ag).add(new THREE.Vector3(0, 0.16, 0)), k = 1 - z.t / z.dur;
    for (let j = 0; j < 2; j++) { const a = t * 7 + j * Math.PI + i; magic.P.emit(h.clone().add(new THREE.Vector3(Math.cos(a) * 0.17, Math.sin(t * 9 + j) * 0.03, Math.sin(a) * 0.17)), new THREE.Vector3(0, 0.05, 0), z.color, { life: 0.35, size: 0.035 * k + 0.01, drag: 2, grav: 0 }); }
  }
  draco.ctx = livingCtx(draco, 'd', dt, dSpeed);
  draco.update(dt, dSpeed);
  hSway?.update(dt, { wind: WIND, turnRate: harry.ctx.turnRate });
  dSway?.update(dt, { wind: WIND, turnRate: draco.ctx.turnRate });
  updateCaster(dc, dt);

  // --- wands, magic, boss, story
  hWand.poseGrip(harry.gripFrame());
  dWand.poseGrip(draco.gripFrame());
  const shake = magic.update(dt, t, camera);
  wyrm.update(dt, t, [hp, dp]);
  story.update(dt, t);
  if (lineTimer > 0 && (lineTimer -= dt) <= 0) $('line').classList.remove('show');
  $('score').textContent = story.scoreText();

  // --- camera: the rig (camera.js) orbits over Harry's shoulder with collision, look-ahead, FOV and impact springs
  const head = hp.clone().add(new THREE.Vector3(0, 1.55, 0));
  const hVel = heading.clone().multiplyScalar(hSpeed);
  rig.update(dt, { head, yaw, pitch, dist, velocity: hVel, running: hSpeed > harry.walkSpeed * 1.3, aiming: hc.t >= 0 && !hc.fired, fight: story.inFight && wyrm.S.alive, shake, near: [dp], bodies: (crowd?.agents ?? []).filter(a => !a.gone).map(a => a.root.position) });
  if (hc.fired && !hc._recoiled) { hc._recoiled = true; rig.recoil(hc.kind === 'strong' ? 1 : 0.45); } else if (!hc.fired) hc._recoiled = false;
  if (cinema.update(dt)) {   // the talk scene owns the camera; snap back to the orbit afterwards
    rig.snap(); camera.fov = 45; camera.updateProjectionMatrix();
    if (bokeh) {   // focus on whoever is speaking (or Harry), shallow like a film close-up
      const subj = (cinema.speaking ?? harry).root.position.clone().add(new THREE.Vector3(0, 1.5, 0));
      bokeh.enabled = true; bokeh.uniforms.focus.value = camera.position.distanceTo(subj);
      bokeh.uniforms.aperture.value = camera.fov < 30 ? 0.006 : 0.0025;
    }
  } else if (bokeh) bokeh.enabled = false;
  if (window.__camOverride) { const o = window.__camOverride(); camera.position.copy(o.pos); camera.lookAt(o.look); if (bokeh) bokeh.enabled = false; }   // debug framing

  lib.update(t, dt, { heroes: [harry.root.position, draco.root.position] });
  if (fadeTarget !== null) { const f = grade.uniforms.uFade; const s = Math.sign(fadeTarget - f.value); f.value += s * Math.min(Math.abs(fadeTarget - f.value), dt * fadeRate); if (f.value === fadeTarget) fadeTarget = null; }
  grade.uniforms.uTime.value = t; grade.uniforms.uHurt.value = hurt;
  aberr *= Math.exp(-dt * 5); grade.uniforms.uAberr.value = aberr;
  // the goal marker: projected each frame; hidden when you're right there, pinned to the edge when off-screen
  { const m = $('marker'), tgt = typeof markTarget === 'function' ? markTarget() : markTarget;
    if (!tgt || cinema.active) m.classList.remove('show');
    else {
      const d = tgt.distanceTo(harry.root.position);
      const v = tgt.clone().project(camera), behind = v.z > 1;
      let x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight;
      if (behind) { x = innerWidth - x; y = innerHeight - 28; }
      const pad = 34, edge = behind || x < pad || x > innerWidth - pad || y < pad || y > innerHeight - pad;
      x = THREE.MathUtils.clamp(x, pad, innerWidth - pad); y = THREE.MathUtils.clamp(y, pad, innerHeight - pad);
      m.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
      m.classList.toggle('edge', edge); m.classList.toggle('show', d > 2.2);
      m.querySelector('em').textContent = d > 6 ? `${Math.round(d)} m` : '';
    } }
  voice.listen(camera);
  composer.render();
  // the aiming dot only when spells can be cast (practice, the fight), never while walking around or talking
  { const want = !!(story.inFight || story.canCast?.()); if (reticleOn !== want) { reticleOn = want; $('reticle').style.display = want ? '' : 'none'; } }
  frames++; fpsT += dt; if (fpsT > 0.5) { $('fps').textContent = `${Math.round(frames / fpsT)} fps`; frames = 0; fpsT = 0; }
  requestAnimationFrame(frame);
}
window.__game = { scene, camera, renderer, harry, draco, lib, magic, wyrm, story, hWand, dWand, voice, ui, rig, nav, dracoAI, dFollow, get crowd() { return crowd; }, view(y, p, d) { yaw = y; pitch = p; dist = d; rig.snap(); } };
if (Q.get('facetest')) import('./facetest.js').then(m => m.installFaceTest(window.__game, THREE));   // dev: close-up face posing
requestAnimationFrame(frame);
story.start(LEVEL === 'library' ? Q.get('chapter') || 'intro' : undefined);
