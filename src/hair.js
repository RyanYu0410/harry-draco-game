// Strand-card hair (tools/blender/hair_cards.py): give the "Hair" mesh a fine strand alpha texture, alpha-to-coverage
// (anti-aliased edges under the MSAA target), double-sided anisotropic shading along the strands and a sheen.
import * as THREE from 'three';

let strandTex = null;
function strands() {
  if (strandTex) return strandTex;
  const W = 128, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  // ~34 fine hairs per card, each slightly wavy, tapering out toward the tip (v = 1 at the top of the canvas = tip)
  for (let i = 0; i < 46; i++) {
    const x0 = 6 + Math.random() * (W - 12), len = 0.55 + Math.random() * 0.45, wv = Math.random() * 3;
    const grd = g.createLinearGradient(0, H, 0, H * (1 - len));
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.7, 'rgba(255,255,255,0.85)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.strokeStyle = grd; g.lineWidth = 1.6 + Math.random() * 2.0;
    g.beginPath(); g.moveTo(x0, H);
    for (let y = H; y > H * (1 - len); y -= 16) g.lineTo(x0 + Math.sin(y * 0.02 + wv) * 2.5, y);
    g.stroke();
  }
  strandTex = new THREE.CanvasTexture(c);
  strandTex.anisotropy = 8; strandTex.wrapS = THREE.ClampToEdgeWrapping;
  return strandTex;
}

// the hair's mean colour (from its vertex colours), brightened: the sheen tint, so the shine looks like that hair's own
function hairTint(mesh) {
  const c = mesh.geometry.attributes.color; if (!c) return new THREE.Color(0x9a8a7a);
  const s = new THREE.Color(0, 0, 0); const n = Math.min(c.count, 4000), step = Math.max(1, Math.floor(c.count / n));
  for (let i = 0; i < c.count; i += step) { s.r += c.getX(i); s.g += c.getY(i); s.b += c.getZ(i); }
  const g = (s.r + s.g + s.b) / 3;   // keep it near-neutral: a warm tint on pale hair reads as pink
  return s.multiplyScalar(step / c.count).lerp(new THREE.Color(g, g, g).multiplyScalar(step / c.count), 0.7).multiplyScalar(1.4);
}

export function setupHair(character) {
  let hair = null;
  character.model.traverse(o => { if (o.isMesh && o.name.startsWith('Hair')) hair = o; });   // (the strand mesh is now dropped at load: no-op)
  if (!hair) return null;
  const old = hair.material;
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, vertexColors: true,
    alphaMap: strands(), alphaTest: 0.32, alphaToCoverage: true, transparent: false, side: THREE.DoubleSide,
    // soft, broad shine instead of pin-point glints (thin strands with a sharp highlight sparkle as they move)
    roughness: 0.72, metalness: 0, specularIntensity: 0.22,
    sheen: 0.3, sheenRoughness: 0.75, sheenColor: hairTint(hair),
    envMapIntensity: old?.envMapIntensity ?? 0.55,
  });
  // CanvasTexture flips Y by default: the strand tips (canvas top) land at v = 1, matching the cards
  hair.material = m; hair.castShadow = true; hair.receiveShadow = true;
  old?.dispose?.();
  console.info('[hair]', character.root.name || '', `${hair.geometry.attributes.position.count} strand verts`);
  return hair;
}
