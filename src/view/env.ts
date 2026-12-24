import * as THREE from 'three';
import { N } from '../sim/config';
import { hash01 } from '../sim/rng';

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
  /** May change `diffuseColor` and add to `totalEmissiveRadiance`. `vW` is the world position. */
  frag?: string;
  uniforms?: Record<string, { value: unknown }>;
}

/** Teaches a standard three.js material about lamp light, cloud shadows and soft shading near the ground. */
export function dress<M extends THREE.Material>(mat: M, o: Dress): M {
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
      .replace('#include <common>', `#include <common>\nvarying vec3 vW;\n${GLSL}\n${o.fragHead ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat mirror = 0.0;\n${o.frag ?? ''}\ndiffuseColor.rgb = tone(diffuseColor.rgb) * (1.0 - 0.25 * uWet) * (1.0 - 0.7 * mirror);`)
      // Solid things have no use for alpha, so it carries how strongly a spot mirrors: 1 is not at all.
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n#ifdef OPAQUE\n gl_FragColor.a = 1.0 - mirror;\n#endif')
      .replace('#include <aomap_fragment>', /* glsl */ `
        reflectedLight.directDiffuse *= cloudShade(vW.xz);
        if (uBands > 0.0) {
          vec3 full = max(diffuseColor.rgb * uSunCol, vec3(0.0005));
          float k = dot(reflectedLight.directDiffuse, vec3(1.0)) / dot(full, vec3(1.0));
          reflectedLight.directDiffuse *= step3(k) / max(k, 0.001);
        }
        float grounded = 1.0 - 0.5 * texture2D(uSplat, vW.xz / ${N}.0).a * (1.0 - smoothstep(0.0, 0.7, vW.y));
        reflectedLight.indirectDiffuse *= grounded;
        if (uGloss > 0.0) {
          vec3 eyeward = normalize(vViewPosition);
          float sheen = pow(max(dot(normal, normalize(eyeward + (viewMatrix * vec4(uSunDir, 0.0)).xyz)), 0.0), 18.0);
          reflectedLight.directDiffuse += (uSunCol * sheen * 0.8 + uSkyCol * pow(1.0 - max(dot(normal, eyeward), 0.0), 3.0)) * uGloss;
        }
        // Strong coloured light washes out what it lands on, or orange lamps would turn grass neon.
        vec3 lamp = lampLight(vW);
        float pale = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
        reflectedLight.indirectDiffuse += mix(diffuseColor.rgb, vec3(pale), 0.38) * lamp / (1.0 + dot(lamp, vec3(0.28)));`);
  };
  mat.customProgramCacheKey = () => o.key;
  return mat;
}
