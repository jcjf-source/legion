import * as THREE from 'three';
import { N } from '../sim/config';
import { hash01 } from '../sim/rng';
import { surfaceTexture } from './surfaces';

/** Four independent layers of soft, seamlessly repeating noise. Ground, water, clouds and mist all read from it. */
function noiseTexture(size = 256): THREE.DataTexture {
  const d = new Uint8Array(size * size * 4);
  for (let ch = 0; ch < 4; ch++) {
    const acc = new Float32Array(size * size);
    let amp = 0.5;
    for (let oct = 0, cells = 4; oct < 6; oct++, cells *= 2, amp *= 0.52) {
      const g = new Float32Array(cells * cells);
      for (let i = 0; i < g.length; i++) g[i] = hash01(i * 7 + ch * 7919 + oct * 104729);
      for (let y = 0; y < size; y++) {
        const fy = (y / size) * cells, y0 = Math.floor(fy), ty = fy - y0, v = ty * ty * (3 - 2 * ty);
        const r0 = y0 * cells, r1 = ((y0 + 1) % cells) * cells;
        for (let x = 0; x < size; x++) {
          const fx = (x / size) * cells, x0 = Math.floor(fx), tx = fx - x0, u = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % cells;
          const a = g[r0 + x0] + (g[r0 + x1] - g[r0 + x0]) * u, b = g[r1 + x0] + (g[r1 + x1] - g[r1 + x0]) * u;
          acc[y * size + x] += (a + (b - a) * v) * amp;
        }
      }
    }
    let lo = 9, hi = -9;
    for (const v of acc) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let i = 0; i < acc.length; i++) d[i * 4 + ch] = ((acc[i] - lo) / (hi - lo)) * 255;
  }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Values every shader shares: one place to change the weather, the hour and the wind. */
export const env = {
  uNoise: { value: noiseTexture() as THREE.Texture },
  /** Bumps, shading and roughness of every material. */
  uSurf: { value: surfaceTexture() as THREE.Texture },
  /** Light thrown on the land by lamps, fires and gunfire, seen from above. */
  uLight: { value: null as THREE.Texture | null },
  /** Per tile: forest, sand, blight, built-up. Smoothly filtered. */
  uSplat: { value: null as THREE.Texture | null },
  uTime: { value: 0 },
  uNight: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.5, 0.8, 0.3) },
  uSunCol: { value: new THREE.Color() },
  uSkyCol: { value: new THREE.Color() },
  uFogCol: { value: new THREE.Color() },
  uFogNear: { value: 100 },
  uFogFar: { value: 400 },
  uClouds: { value: 0.5 },
  /** How soaked the ground is, and how hard it is raining. */
  uWet: { value: 0 },
  uRain: { value: 0 },
  /** Set by the art style: stepped light, smooth surfaces, and gamma and strength of surface colours. */
  uBands: { value: 0 },
  uFlat: { value: 0 },
  uGloss: { value: 0 },
  uTone: { value: new THREE.Vector2(1, 1) },
  /** 0 up close, 1 on the map of sectors, where each tree is only a dot. */
  uAfar: { value: 0 },
};

export const GLSL = /* glsl */ `
  uniform sampler2D uNoise, uLight, uSplat;
  uniform float uTime, uNight, uFogNear, uFogFar, uClouds, uBands, uFlat, uGloss, uWet, uRain;
  uniform vec2 uTone;
  uniform vec3 uSunDir, uSunCol, uSkyCol, uFogCol;
  float cloudShade(vec2 p) {
    float c = texture2D(uNoise, p * 0.0065 + vec2(uTime * 0.0035, uTime * 0.0018)).a;
    return 1.0 - uClouds * smoothstep(0.5, 0.68, c);
  }
  vec3 lampLight(vec3 w) {
    return texture2D(uLight, w.xz / ${N}.0).rgb * exp(-max(w.y, 0.0) * 0.55);
  }
  vec3 tone(vec3 c) {
    c = pow(max(c, 0.0), vec3(uTone.x));
    return max(mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, uTone.y), 0.0);
  }
  /** Turns a smooth amount of sunlight into three clear steps when the style asks for it. */
  float step3(float k) {
    return mix(k, smoothstep(0.1, 0.14, k) * 0.5 + smoothstep(0.42, 0.47, k) * 0.42, uBands);
  }
  /** What a mirrored ray sees: sky, clouds and sun above, sunlit land below. Rough surfaces see it blurred. */
  vec3 skyAt(vec3 d, float rough) {
    vec3 c = mix(mix(uFogCol, uSkyCol, 0.35), uSkyCol * vec3(0.72, 0.84, 1.04), smoothstep(0.0, 0.65, d.y));
    float cloud = smoothstep(0.42, 0.72, texture2D(uNoise, d.xz / (max(d.y, 0.0) + 0.3) * 0.11 + uTime * 0.001).a);
    c += (uSkyCol * 0.45 + uSunCol * 0.3) * cloud * (1.0 - rough);
    vec3 land = (uSkyCol * 0.4 + uSunCol * max(uSunDir.y, 0.0) * 0.5) * vec3(0.4, 0.37, 0.28);
    float soft = 0.05 + rough * 0.75;
    c = mix(land, c, smoothstep(-soft, soft, d.y));
    return c + uSunCol * pow(max(dot(d, uSunDir), 0.0), mix(48.0, 3.0, rough)) * mix(1.1, 0.12, rough);
  }
  vec3 withFog(vec3 c, float depth) {
    return mix(c, uFogCol, smoothstep(uFogNear, uFogFar, depth));
  }
`;

interface Dress {
  key: string;
  /** Extra declarations for each stage. */
  vertHead?: string;
  fragHead?: string;
  /** Runs after `transformed` exists, in the mesh's own space. */
  vert?: string;
  /** May change `diffuseColor`, `rough`, `metal` and `bent`, and add to `totalEmissiveRadiance`. `vW` is the world position, `face` the way it points. */
  frag?: string;
  uniforms?: Record<string, { value: unknown }>;
}

/** Which level of detail new shaders are built for. Plain ones skip surface textures and sky reflections. */
export const detail = { uFine: { value: 1 } };
let fine = true;
const dressed = new Set<THREE.Material>();
export function setFine(on: boolean) {
  if (on === fine) return;
  fine = on;
  detail.uFine.value = on ? 1 : 0;
  for (const m of dressed) m.needsUpdate = true;
}

/** Extra tools for lit materials: reading a surface texture, and tilting the face by its bumps. */
export const LIT = /* glsl */ `
  uniform highp sampler2DArray uSurf;
  /** Lays a texture flat on a face, whichever way it points. Bumps are added to \`bent\`. Gives back shade and roughness. */
  vec2 skin(float layer, float size, float bump, vec3 p, vec3 face, inout vec3 bent) {
    vec3 T, B; vec2 at;
    float side = length(face.xz);
    if (side < 0.2) { T = vec3(1.0, 0.0, 0.0); B = vec3(0.0, 0.0, 1.0); at = p.xz; }
    else { T = vec3(face.z, 0.0, -face.x) / side; B = cross(face, T); at = vec2(dot(p, T), p.y / max(side, 0.35)); }
    vec4 t = texture(uSurf, vec3(at * size, layer));
    vec2 n = (t.xy * 2.0 - 1.0) * bump;
    bent += T * n.x + B * n.y;
    return vec2(t.z * 1.6, t.w);
  }
  /** The same from three sides at once, for curved ground. */
  vec2 wrap(float layer, float size, float bump, vec3 p, vec3 face, inout vec3 bent) {
    vec3 w = pow(abs(face), vec3(4.0)); w /= w.x + w.y + w.z;
    vec4 x = texture(uSurf, vec3(p.zy * size, layer)), y = texture(uSurf, vec3(p.xz * size, layer)), z = texture(uSurf, vec3(p.xy * size, layer));
    vec2 a = (x.xy * 2.0 - 1.0) * w.x, b = (y.xy * 2.0 - 1.0) * w.y, c = (z.xy * 2.0 - 1.0) * w.z;
    bent += (vec3(0.0, a.y, a.x) + vec3(b.x, 0.0, b.y) + vec3(c.x, c.y, 0.0)) * bump;
    vec4 t = x * w.x + y * w.y + z * w.z;
    return vec2(t.z * 1.6, t.w);
  }
`;

/**
 * Teaches a three.js material about lamp light, cloud shadows and soft shading near the ground. Physically based
 * materials also get a sky to reflect. `frag` can set `rough`, `metal` and `bent`, the world-space normal.
 */
export function dress<M extends THREE.Material>(mat: M, o: Dress): M {
  const pbr = mat instanceof THREE.MeshStandardMaterial;
  dressed.add(mat);
  mat.addEventListener('dispose', () => dressed.delete(mat));
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, env, o.uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW;\n${o.vertHead ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vert ?? ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wPos = instanceMatrix * wPos;
        #endif
        vW = (modelMatrix * wPos).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `${fine ? '#define FINE' : ''}\n#include <common>\nvarying vec3 vW;\n${GLSL}\n${LIT}\n${o.fragHead ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float mirror = 0.0, rough = 0.9, metal = 0.0;
        vec3 face = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz), bent = face;
        ${o.frag ?? ''}
        #ifndef FINE
          // The lowest level traces no reflections, so puddles are only dark and damp, or the moon would fill them with white.
          if (mirror > 0.0) rough = max(rough, 0.55);
        #endif
        diffuseColor.rgb = tone(diffuseColor.rgb) * (1.0 - 0.25 * uWet) * (1.0 - 0.7 * mirror);`)
      // Solid things have no use for alpha, so it carries how strongly a spot mirrors: 1 is not at all.
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n#ifdef OPAQUE\n gl_FragColor.a = 1.0 - mirror;\n#endif')
      .replace('#include <roughnessmap_fragment>', /* glsl */ `
        // Rain fills the pores of hard, level faces and turns them slick. Turf and soil just soak it up.
        rough = mix(rough, 0.24, uWet * 0.75 * smoothstep(0.2, 0.9, face.y) * (1.0 - smoothstep(0.84, 0.93, rough)));
        #ifdef FINE
          // Where bumps are too small to draw, count them as roughness, or distant ground would glitter.
          vec3 wild = fwidth(bent);
          rough = min(1.0, sqrt(rough * rough + min(0.5, dot(wild, wild) * 0.6)));
        #endif
        rough = mix(rough, 0.34, step(0.01, uGloss));
        float roughnessFactor = clamp(rough, 0.06, 1.0);`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal * (1.0 - max(uBands, uFlat));')
      .replace('#include <normal_fragment_maps>', '#if defined(FINE) || defined(SOFT)\n normal = normalize((viewMatrix * vec4(mix(bent, face, uFlat), 0.0)).xyz);\n#endif')
      .replace('#include <lights_fragment_maps>', /* glsl */ `
        // Strong coloured light washes out what it lands on, or orange lamps would turn grass neon.
        vec3 lamp = lampLight(vW);
        ${pbr && fine ? `
          vec3 away = (vec4(reflect(-geometryViewDir, geometryNormal), 0.0) * viewMatrix).xyz;
          radiance += skyAt(away, material.roughness) + lamp * 0.7;` : pbr ? 'radiance += mix(uFogCol, uSkyCol, 0.5) * 0.8 + lamp * 0.5;' : ''}`)
      .replace('#include <aomap_fragment>', /* glsl */ `
        float dim = cloudShade(vW.xz);
        reflectedLight.directDiffuse *= dim;
        reflectedLight.directSpecular *= dim * (1.0 - uBands) * (1.0 - 0.85 * mirror);
        // Painted wood may shine, but a lawn that does shows the moon as a great pale stain.
        reflectedLight.directSpecular *= 1.0 - 0.9 * step(0.01, uGloss) * smoothstep(0.9, 0.99, face.y);
        if (uBands > 0.0) {
          vec3 full = max(diffuseColor.rgb * uSunCol, vec3(0.0005));
          float k = dot(reflectedLight.directDiffuse, vec3(1.0)) / dot(full, vec3(1.0));
          reflectedLight.directDiffuse *= step3(k) / max(k, 0.001);
        }
        float grounded = 1.0 - 0.5 * texture2D(uSplat, vW.xz / ${N}.0).a * (1.0 - smoothstep(0.0, 0.7, vW.y));
        reflectedLight.indirectDiffuse *= grounded;
        // Standing water gets its reflection from the picture itself, later on.
        reflectedLight.indirectSpecular *= grounded * (1.0 - uBands) * (1.0 - 0.9 * mirror) * (1.0 - 0.7 * step(0.01, uGloss));
        if (uGloss > 0.0) reflectedLight.directDiffuse += uSkyCol * pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 3.0) * uGloss;
        float pale = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
        reflectedLight.indirectDiffuse += mix(diffuseColor.rgb, vec3(pale), 0.38) * (1.0 - 0.6 * metal) * lamp / (1.0 + dot(lamp, vec3(0.28)));`);
  };
  mat.customProgramCacheKey = () => `${o.key} ${fine}`;
  return mat;
}
