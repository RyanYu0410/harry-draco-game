// A physically based sky dome shared by the outdoor levels: Rayleigh + Mie single scattering (the Preetham
// analytic model, as in three's examples Sky), a real sun disc, two drifting procedural cloud layers lit by the
// sun (bright silver rims toward it, shaded bellies away from it), and horizon haze that meets the level's fog.
//   createSky({ sunDir, turbidity, rayleigh, mie, mieG, exposure, clouds, cloudScale, tint, glow, haze, hazeAmount, radius })
// The dome follows the camera (it is always "at infinity") and drifts its clouds by itself.
import * as THREE from 'three';

const vertexShader = /* glsl */`
uniform vec3 sunDirection; uniform float rayleigh, turbidity, mieCoefficient;
varying vec3 vWorldPosition, vSunDirection, vBetaR, vBetaM; varying float vSunfade, vSunE;
const vec3 up = vec3(0.0, 1.0, 0.0);
const float e = 2.718281828459045, cutoffAngle = 1.6110731556870734, steepness = 1.5, EE = 1000.0;
const vec3 totalRayleigh = vec3(5.804542996261093E-6, 1.3562911419845635E-5, 3.0265902468824876E-5);
const vec3 MieConst = vec3(1.8399918514433978E14, 2.7798023919660528E14, 4.0790479543861094E14);
float sunIntensity(float c) { c = clamp(c, -1.0, 1.0); return EE * max(0.0, 1.0 - pow(e, -((cutoffAngle - acos(c)) / steepness))); }
vec3 totalMie(float T) { float c = (0.2 * T) * 10E-18; return 0.434 * c * MieConst; }
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0); vWorldPosition = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp; gl_Position.z = gl_Position.w;   // on the far plane
  vSunDirection = normalize(sunDirection);
  vSunE = sunIntensity(dot(vSunDirection, up));
  vSunfade = 1.0 - clamp(1.0 - exp(vSunDirection.y / 450000.0), 0.0, 1.0);
  vBetaR = totalRayleigh * (rayleigh - (1.0 - vSunfade));
  vBetaM = totalMie(turbidity) * mieCoefficient;
}`;

const fragmentShader = /* glsl */`
uniform float mieDirectionalG, uExposure, uClouds, uCloudScale, uTime, uHazeAmount;
uniform vec3 uTint, uHaze, uGlow;
varying vec3 vWorldPosition, vSunDirection, vBetaR, vBetaM; varying float vSunfade, vSunE;
const vec3 up = vec3(0.0, 1.0, 0.0);
const float pi = 3.141592653589793, rayleighZenithLength = 8.4E3, mieZenithLength = 1.25E3;
const float sunAngularDiameterCos = 0.99994;   // a little larger than the real sun: reads at game scale
float rayleighPhase(float c) { return 0.05968310365946075 * (1.0 + c * c); }
float hgPhase(float c, float g) { float g2 = g * g; return 0.07957747154594767 * (1.0 - g2) / pow(1.0 - 2.0 * g * c + g2, 1.5); }
// value noise fbm for the clouds
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; mat2 r = mat2(0.8, -0.6, 0.6, 0.8); for (int i = 0; i < 6; i++) { s += a * noise(p); p = r * p * 2.03 + 11.7; a *= 0.5; } return s; }
// puffy cumulus: large masses (low frequency) with billowed detail eating the edges, a fairly crisp boundary
float cloudDensity(vec2 p, float cover) { float big = fbm(p * 0.35 + 3.1); float det = fbm(p * 1.3); float n = big * 0.62 + det * 0.5 - (1.0 - abs(det * 2.0 - 1.0)) * 0.08; return smoothstep(1.0 - cover, 1.0 - cover + 0.17, n * 0.9); }
void main() {
  vec3 direction = normalize(vWorldPosition - cameraPosition);
  // ---- atmosphere (Preetham)
  float zenithAngle = acos(max(0.0, dot(up, direction)));
  float inverse = 1.0 / (cos(zenithAngle) + 0.15 * pow(93.885 - ((zenithAngle * 180.0) / pi), -1.253));
  vec3 Fex = exp(-(vBetaR * rayleighZenithLength * inverse + vBetaM * mieZenithLength * inverse));
  float cosTheta = dot(direction, vSunDirection);
  vec3 betaRTheta = vBetaR * rayleighPhase(cosTheta * 0.5 + 0.5);
  vec3 betaMTheta = vBetaM * hgPhase(cosTheta, mieDirectionalG);
  vec3 Lin = pow(vSunE * ((betaRTheta + betaMTheta) / (vBetaR + vBetaM)) * (1.0 - Fex), vec3(1.5));
  Lin *= mix(vec3(1.0), pow(vSunE * ((betaRTheta + betaMTheta) / (vBetaR + vBetaM)) * Fex, vec3(0.5)), clamp(pow(1.0 - dot(up, vSunDirection), 5.0), 0.0, 1.0));
  vec3 L0 = vec3(0.1) * Fex;
  float sundisk = smoothstep(sunAngularDiameterCos, sunAngularDiameterCos + 0.00003, cosTheta);
  L0 += (vSunE * 19000.0 * Fex) * sundisk;
  vec3 sky = pow((Lin + L0) * 0.04 + vec3(0.0, 0.0003, 0.00075), vec3(1.0 / (1.2 + 1.2 * vSunfade)));
  // ---- clouds: a layer seen through the dome, projected onto a flat ceiling (perspective toward the horizon)
  if (uClouds > 0.0 && direction.y > 0.0) {
    float h = direction.y;
    vec2 p = direction.xz / (h + 0.06) * uCloudScale;
    vec2 wind = vec2(uTime * 0.006, uTime * 0.0025);
    float d = cloudDensity(p + wind, uClouds);
    // self-shadow: density a step toward the sun darkens the side facing away from it
    vec2 toSun = normalize(vSunDirection.xz + 1e-4) * 0.12;
    float ds = cloudDensity(p + wind + toSun, uClouds);
    float thin = cloudDensity(p * 2.7 - wind * 1.6 + 5.0, uClouds * 0.55) * 0.35;   // high wisps
    // sunlight through the atmosphere (warm when the sun is low), and the sky's own light from above
    // (extinction along the sun's own path through the air: orange-red when it is low, white at noon)
    float sz = acos(clamp(vSunDirection.y, 0.0, 1.0));
    float sInv = 1.0 / (cos(sz) + 0.15 * pow(93.885 - ((sz * 180.0) / pi), -1.253));
    vec3 FexSun = exp(-(vBetaR * rayleighZenithLength * sInv + vBetaM * mieZenithLength * sInv) * 0.6);
    vec3 sunCol = FexSun / max(1e-3, max(FexSun.r, max(FexSun.g, FexSun.b))) * clamp(vSunE / 220.0, 0.6, 1.5);
    // brightness relative to the sky behind: sunlit cloud is brighter than the blue (white, or sunset-tinted),
    // its shaded base a neutral grey a little darker than the sky - not a dirty smudge
    vec3 sunTint = sunCol / max(1e-3, max(sunCol.r, max(sunCol.g, sunCol.b)));
    float L = max(0.05, dot(sky, vec3(0.2126, 0.7152, 0.0722)));
    float silver = hgPhase(cosTheta, 0.6) * 1.6;                 // forward scattering: bright rims near the sun
    vec3 lit = sunTint * L * (1.45 + silver) + sky * 0.12;
    vec3 shade = mix(vec3(L), sky, 0.3) * 0.8 + sunTint * L * 0.1;
    vec3 cloud = mix(shade, lit, clamp(1.15 - ds * 1.1, 0.0, 1.0));
    float fade = smoothstep(0.0, 0.18, h);                     // dissolve into the haze at the horizon
    sky = mix(sky, cloud, clamp(d * 0.92, 0.0, 1.0) * fade);
    sky = mix(sky, sunCol * 0.9 + sky * 0.6, thin * fade);
  }
  // afterglow: the warm band along the horizon under a low sun, strongest toward it
  float hor = 1.0 - clamp(direction.y, 0.0, 1.0);
  sky += uGlow * pow(hor, 6.0) * (0.35 + 0.65 * pow(max(cosTheta, 0.0), 2.0));
  sky *= uTint * uExposure;
  // ---- horizon haze, toward the level's fog colour; below the horizon the fog itself
  float hz = 1.0 - smoothstep(-0.01, 0.16, direction.y);
  sky = mix(sky, uHaze, clamp(hz * hz * uHazeAmount, 0.0, 1.0));
  if (direction.y < -0.01) sky = uHaze;
  gl_FragColor = vec4(sky, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSky({ sunDir, turbidity = 4, rayleigh = 1.6, mie = 0.005, mieG = 0.8, exposure = 0.5, clouds = 0.45, cloudScale = 0.55,
  tint = 0xffffff, glow = 0x000000, haze = 0xcccccc, hazeAmount = 0.8, radius = 60 } = {}) {
  const mat = new THREE.ShaderMaterial({
    name: 'PhysicalSky', vertexShader, fragmentShader, side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      sunDirection: { value: sunDir.clone().normalize() }, turbidity: { value: turbidity }, rayleigh: { value: rayleigh },
      mieCoefficient: { value: mie }, mieDirectionalG: { value: mieG }, uExposure: { value: exposure },
      uClouds: { value: clouds }, uCloudScale: { value: cloudScale }, uTime: { value: 0 },
      uTint: { value: new THREE.Color(tint) }, uGlow: { value: new THREE.Color(glow) }, uHaze: { value: new THREE.Color(haze) }, uHazeAmount: { value: hazeAmount },
    },
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), mat);
  mesh.name = 'sky'; mesh.frustumCulled = false; mesh.renderOrder = -10;
  const t0 = performance.now();
  // always centred on whichever camera draws it (the cube camera of the environment bake too), clouds drifting
  mesh.onBeforeRender = (r, s, camera) => {
    mesh.position.setFromMatrixPosition(camera.matrixWorld);
    mesh.updateMatrixWorld();
    mat.uniforms.uTime.value = (performance.now() - t0) / 1000;
  };
  return mesh;
}
