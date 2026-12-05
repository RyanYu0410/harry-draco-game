// Skin and fabric shading for the characters' body + face (one Tripo texture holds skin and clothes).
//  - A skin mask from the albedo colour (warm hue, moderate saturation); the Face mesh counts as skin throughout.
//  - Skin: wrapped diffuse lighting with a red-orange bleed at the light/shadow edge (a subsurface-scattering
//    stand-in: light soaking through skin instead of a hard plastic terminator), a slightly glossier, softer
//    specular, and fine pores (procedural bump in the bind-pose space, so it sticks to the skin as it moves).
//  - Everything else: a fine woven-thread bump, so cloth reads as fabric up close.
//  Both detail bumps fade out with distance (they would only shimmer far away). Chains onto any onBeforeCompile the
//  material already has (sway.js).
import * as THREE from 'three';

const NOISE = `
  float skH(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
  float skN(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(mix(skH(i),skH(i+vec3(1,0,0)),f.x),mix(skH(i+vec3(0,1,0)),skH(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(skH(i+vec3(0,0,1)),skH(i+vec3(1,0,1)),f.x),mix(skH(i+vec3(0,1,1)),skH(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

// A tileable micro-relief height map (3 cm per tile): pores of varied size, two families of fine crossing creases, soft
// bumpiness. R = height, G = a pore/crease cavity mask (for roughness and cavity darkening), B = low-frequency mottling.
// Mipmapped, so it fades smoothly with distance instead of shimmering.
let DETAIL = null;
export const SKIN = { bump: 0.0002, uniforms: [], set(b) { this.bump = b; for (const u of this.uniforms) u.uBump.value = b; } };   // live tuning: __skin.set(x)
if (typeof window !== 'undefined') window.__skin = SKIN;
function detailTexture() {
  if (DETAIL) return DETAIL;
  const S = 1024, H = new Float32Array(S * S), C = new Float32Array(S * S), M = new Float32Array(S * S);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // soft bumpiness + mottling: a few octaves of tileable value noise (integer lattice periods)
  const lat = (per) => { const g = new Float32Array(per * per); for (let i = 0; i < g.length; i++) g[i] = rnd(); return (x, y) => {
    const fx = x * per / S, fy = y * per / S, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    const a = g[(iy % per) * per + ix % per], b = g[(iy % per) * per + (ix + 1) % per], c = g[((iy + 1) % per) * per + ix % per], d = g[((iy + 1) % per) * per + (ix + 1) % per];
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty); return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy; }; };
  const n1 = lat(8), n2 = lat(32), n3 = lat(96), m1 = lat(4), m2 = lat(12);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x;
    H[i] = 0.5 + 0.12 * (n2(x, y) - 0.5) + 0.08 * (n3(x, y) - 0.5);
    M[i] = 0.6 * m1(x, y) + 0.4 * m2(x, y);
    // creases: two crossing line families (~0.25 mm apart), warped, broken up by noise
    const w = n1(x, y) * 40;
    const l1 = Math.abs(Math.sin((x * 0.82 + y * 0.57 + w) * Math.PI * 2 / 22)), l2 = Math.abs(Math.sin((x * -0.45 + y * 0.89 + w * 0.7) * Math.PI * 2 / 29));
    const cr = (Math.pow(1 - l1, 10) * 0.6 + Math.pow(1 - l2, 10) * 0.45) * (0.3 + 0.7 * n2(x * 1.7 % S, y * 1.3 % S));
    H[i] -= cr * 0.22; C[i] = Math.max(C[i], cr * 0.6);
  }
  // pores: ~2600 per tile (≈ 290 per cm²), gaussian dips 0.12-0.35 mm wide, wrapped at the edges
  for (let k = 0; k < 2600; k++) {
    const px = rnd() * S, py = rnd() * S, r = 2.2 + Math.pow(rnd(), 2) * 6, d = 0.25 + rnd() * 0.45, R = Math.ceil(r * 2.2);
    for (let oy = -R; oy <= R; oy++) for (let ox = -R; ox <= R; ox++) {
      const q = Math.exp(-(ox * ox + oy * oy) / (r * r)); if (q < 0.02) continue;
      const i = ((Math.floor(py + oy) % S + S) % S) * S + ((Math.floor(px + ox) % S + S) % S);
      H[i] -= q * d; C[i] = Math.max(C[i], q * d * 1.6);
    }
  }
  const data = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) { data[i * 4] = Math.max(0, Math.min(255, H[i] * 255)); data[i * 4 + 1] = Math.min(255, C[i] * 255); data[i * 4 + 2] = M[i] * 255; data[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  return (DETAIL = t);
}

export function setupSkin(character, { height = 1.7 } = {}) {
  const meshes = [];
  character.model.traverse(o => { if (o.isSkinnedMesh && o.material?.map && !/^(Hair|Mouth|Eye|Lashes)/.test(o.name)) meshes.push(o); });
  if (!meshes.length) return;
  // bind-space units -> metres (the Tripo rig's geometry is in its own units under a scaled armature)
  const gh = Math.max(...meshes.map(m => { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; return b.max.y - b.min.y; }));
  const unit = height / gh;
  const done = new Set();
  for (const m of meshes) {
    const mat = m.material;
    const isFace = m.name.startsWith('Face');
    const hasLid = isFace && !!m.geometry.attributes.aLid;
    // the Face may share the body's material: give it its own copy so "all skin" can differ
    const target = isFace && meshes.some(o => o !== m && o.material === mat) ? (m.material = mat.clone()) : mat;
    if (done.has(target)) continue; done.add(target);
    const prev = target.onBeforeCompile, prevKey = target.customProgramCacheKey?.bind(target);
    target.onBeforeCompile = (sh, r) => {
      prev?.call(target, sh, r);
      sh.uniforms.uUnit = { value: unit }; sh.uniforms.uAllSkin = { value: isFace ? 1 : 0 };
      sh.uniforms.uDetail = { value: detailTexture() }; sh.uniforms.uTile = { value: 1 / 0.03 }; sh.uniforms.uBump = { value: SKIN.bump };
      SKIN.uniforms.push(sh.uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uUnit; varying vec3 vBindPos; varying vec3 vBindN;' + (hasLid ? '\nattribute vec2 aLid; attribute vec2 aLidUv; varying vec2 vLid; varying vec2 vLidUv;' : ''))
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBindPos = position * uUnit; vBindN = normal;' + (hasLid ? ' vLid = aLid; vLidUv = aLidUv;' : ''));
      if (hasLid) sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vLid; varying vec2 vLidUv;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          {   // lid margins: skin from just outside the eye instead of the old painted eye; a lash line above, a waterline below
            vec3 ref = texture2D( map, vLidUv ).rgb;
            // neutral and shadowed (the lid's edge sits in the eye's occlusion), never the red subsurface glow
            vec3 edge = ref * mix( vec3( 0.66, 0.6, 0.58 ), vec3( 0.4, 0.34, 0.32 ), vLid.y );
            float lk = smoothstep( 0.0, 0.7, vLid.x );
            diffuseColor.rgb = mix( diffuseColor.rgb, edge, lk );
            skinMaskG *= 1.0 - 0.9 * lk;
          }`);
      const lights = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
        'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
        `{ // skin: wrapped diffuse + red bleed at the terminator (subsurface stand-in)
           float nl = dot( geometryNormal, directLight.direction );
           float wk = 0.5 * skinMaskG;
           float wrapNL = saturate( ( nl + wk ) / ( 1.0 + wk ) );
           float bleed = saturate( wrapNL - saturate( nl ) );
           vec3 skinIrr = ( vec3( wrapNL ) + vec3( 0.55, 0.12, 0.06 ) * bleed * 2.2 ) * directLight.color;
           reflectedLight.directDiffuse += mix( irradiance, skinIrr, skinMaskG ) * BRDF_Lambert( material.diffuseColor );
         }`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uAllSkin; varying vec3 vBindPos; varying vec3 vBindN; float skinMaskG = 0.0; ${NOISE}
          uniform sampler2D uDetail; uniform float uTile; uniform float uBump;
          vec3 skBW() { vec3 b = pow( abs( normalize( vBindN ) ), vec3( 4.0 ) ); return b / ( b.x + b.y + b.z ); }
          vec4 skD( vec3 p, vec3 b ) { return texture2D( uDetail, p.yz ) * b.x + texture2D( uDetail, p.xz ) * b.y + texture2D( uDetail, p.xy ) * b.z; }
          float skH3( vec3 p, vec3 b ) { return skD( p, b ).r; }`)
        .replace('#include <lights_physical_pars_fragment>', lights)
        .replace('#include <map_fragment>', `#include <map_fragment>
          {
            vec3 sc = pow( max( diffuseColor.rgb, vec3( 1e-4 ) ), vec3( 1.0 / 2.2 ) );
            float mx = max( sc.r, max( sc.g, sc.b ) ), mn = min( sc.r, min( sc.g, sc.b ) ), sat = ( mx - mn ) / max( mx, 1e-3 );
            float hue = mx == sc.r ? ( sc.g - sc.b ) / max( mx - mn, 1e-3 ) : 6.0;   // 0..1 = red..yellow when red is max
            // skin: a warm orange-pink hue, saturated enough (pale platinum hair is the near-neutral case to exclude)
            float m = step( sc.g, sc.r ) * step( sc.b, sc.g + 0.02 ) * smoothstep( 0.2, 0.3, sat ) * ( 1.0 - smoothstep( 0.6, 0.72, sat ) )
                    * smoothstep( 0.12, 0.22, hue ) * ( 1.0 - smoothstep( 0.5, 0.62, hue ) ) * smoothstep( 0.18, 0.3, mx );
            skinMaskG = max( m, uAllSkin );
            // the Face is double-sided: where the lip corners part, the inside of the cheek showed through lit, as
            // pale flecks. Its inside reads as the mouth's shadow instead.
            if ( uAllSkin > 0.5 && !gl_FrontFacing ) diffuseColor.rgb *= 0.08;
          }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix( roughnessFactor, 0.46, skinMaskG * 0.75 );
          {   // (no branch: derivatives and mip selection need every pixel of the quad)
            // micro detail (tileable map, triplanar in the bind pose so it sticks to the skin): pores and creases are
            // a touch darker and rougher, and broad mottling varies the skin's redness and shine
            vec3 bw = skBW();
            vec4 d = skD( vBindPos * uTile, bw ), dm = skD( vBindPos * uTile * 0.11, bw );
            diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.0 - 0.09 * d.g ) * mix( vec3( 1.0 ), vec3( 1.04, 0.95, 0.94 ), dm.b ), skinMaskG );
            roughnessFactor = mix( roughnessFactor, clamp( roughnessFactor + 0.1 * d.g + 0.12 * ( dm.b - 0.5 ), 0.25, 0.95 ), skinMaskG );
          }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            // bump from the detail height map (the same derivative method as three's bumpMap)
            vec3 bw = skBW(), p = vBindPos * uTile, dpx = dFdx( p ), dpy = dFdy( p );
            float h0 = skH3( p, bw ), hx = skH3( p + dpx, bw ) - h0, hy = skH3( p + dpy, bw ) - h0;
            vec3 vSx = dFdx( -vViewPosition ), vSy = dFdy( -vViewPosition );
            vec3 R1 = cross( vSy, normal ), R2 = cross( normal, vSx );
            float det = dot( vSx, R1 ) * faceDirection;
            vec3 grad = sign( det ) * ( hx * R1 + hy * R2 ) * uBump * skinMaskG;
            normal = normalize( abs( det ) * normal - grad );
          }`);
    };
    target.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|skin' + (isFace ? 'F' : 'B') + (hasLid ? 'L' : '');
    target.needsUpdate = true;
  }
  console.info('[skin]', meshes.map(m => m.name).join(', '), `unit ${unit.toFixed(4)}`);
}
