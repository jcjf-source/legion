import * as THREE from 'three';
import { GLSL, env } from './env';
import { N } from '../sim/config';
import type { Style } from './style';

const VERT = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LEVELS = 5;

/** Draws the scene in high range, then adds glow, a shallow-focus edge blur, film-like tone and a vignette. */
export class Post {
  private hdr!: THREE.WebGLRenderTarget;
  private down: THREE.WebGLRenderTarget[] = [];
  private up: THREE.WebGLRenderTarget[] = [];
  private scene = new THREE.Scene();
  private cam = new THREE.Camera();
  private quad: THREE.Mesh;
  private shrink = this.pass(`uniform sampler2D tex; uniform vec2 px; varying vec2 vUv;
    vec3 tap(vec2 o) { return min(texture2D(tex, vUv + o * px).rgb, vec3(24.0)); }
    void main() {
      vec3 c = tap(vec2(0.0)) * 0.25;
      c += (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 0.125;
      c += (tap(vec2(-2.0, 0.0)) + tap(vec2(2.0, 0.0)) + tap(vec2(0.0, -2.0)) + tap(vec2(0.0, 2.0))) * 0.0625;
      gl_FragColor = vec4(c, 1.0);
    }`, { tex: { value: null }, px: { value: new THREE.Vector2() } });
  private grow = this.pass(`uniform sampler2D tex, base; uniform vec2 px; uniform float keep; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tex, vUv).rgb * 4.0;
      c += (texture2D(tex, vUv + vec2(px.x, 0.0)).rgb + texture2D(tex, vUv - vec2(px.x, 0.0)).rgb + texture2D(tex, vUv + vec2(0.0, px.y)).rgb + texture2D(tex, vUv - vec2(0.0, px.y)).rgb) * 2.0;
      c += texture2D(tex, vUv + px).rgb + texture2D(tex, vUv - px).rgb + texture2D(tex, vUv + vec2(px.x, -px.y)).rgb + texture2D(tex, vUv + vec2(-px.x, px.y)).rgb;
      gl_FragColor = vec4(mix(texture2D(base, vUv).rgb, c / 16.0, keep), 1.0);
    }`, { tex: { value: null }, base: { value: null }, px: { value: new THREE.Vector2() }, keep: { value: 0.62 } });
  /** Contact shading: darkens corners, eaves and the foot of walls, worked out from depth alone. */
  private nook = this.pass(`uniform sampler2D depth; uniform vec2 px, uClip, uTan; uniform float uReach; varying vec2 vUv;
    float far(vec2 p) { float d = texture2D(depth, p).r; return uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x)); }
    vec3 at(vec2 p) { return vec3((p * 2.0 - 1.0) * uTan, -1.0) * far(p); }
    void main() {
      vec3 o = at(vUv), r = at(vUv + vec2(px.x, 0.0)), l = at(vUv - vec2(px.x, 0.0)), u = at(vUv + vec2(0.0, px.y)), b = at(vUv - vec2(0.0, px.y));
      vec3 dx = abs(r.z - o.z) < abs(o.z - l.z) ? r - o : o - l, dy = abs(u.z - o.z) < abs(o.z - b.z) ? u - o : o - b;
      vec3 n = normalize(cross(dx, dy));
      vec2 cell = mod(gl_FragCoord.xy, 4.0);
      float turn = fract(52.98 * fract(dot(cell, vec2(0.0671, 0.00584)))) * 6.28, dark = 0.0;
      vec2 size = uReach / (-o.z * uTan) * 0.5;
      for (int i = 0; i < 8; i++) {
        float a = turn + float(i) * 2.4, k = sqrt((float(i) + 0.5) / 8.0);
        vec3 v = at(vUv + vec2(cos(a), sin(a)) * k * size) - o;
        float d = length(v) + 0.0001;
        dark += max(0.0, dot(n, v) / d - 0.12) * (1.0 - smoothstep(uReach * 0.6, uReach * 1.8, d));
      }
      gl_FragColor = vec4(vec3(max(0.0, 1.0 - dark / 8.0 * 2.1)), 1.0);
    }`, { depth: { value: null }, px: { value: new THREE.Vector2() }, uClip: { value: new THREE.Vector2() }, uTan: { value: new THREE.Vector2() }, uReach: { value: 0.5 } });
  /** Reflections on wet ground: follows each mirrored ray across the picture until it meets something. */
  private wet = this.pass(`uniform sampler2D tex, img, depth, uNoise; uniform vec2 uClip, uTan; uniform mat4 uInv; uniform vec3 uSkyCol, uFogCol; uniform float uTime, uRain, uNight; varying vec2 vUv;
    float far(vec2 p) { float d = texture2D(depth, p).r; return uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x)); }
    void main() {
      float m = 1.0 - texture2D(tex, vUv).a;
      gl_FragColor = vec4(0.0);
      if (m < 0.03) return;
      vec3 o = vec3((vUv * 2.0 - 1.0) * uTan, -1.0) * far(vUv);
      vec2 g = (uInv * vec4(o, 1.0)).xz;
      vec2 ripple = (texture2D(uNoise, g * 0.9 + uTime * vec2(0.11, 0.17)).rg - 0.5) * (0.03 + uRain * 0.1) + (texture2D(uNoise, g * 0.3).ba - 0.5) * 0.05;
      vec3 n = normalize((vec4(ripple.x, 1.0, ripple.y, 0.0) * uInv).xyz), eye = normalize(o), r = reflect(eye, n);
      float t = 0.07 * (0.8 + 0.5 * fract(52.98 * fract(dot(mod(gl_FragCoord.xy, 4.0), vec2(0.0671, 0.00584)))));
      vec3 c = mix(uSkyCol, uFogCol, 0.5) * mix(0.55, 0.28, uNight);
      for (int i = 0; i < 13; i++) {
        vec3 p = o + r * t;
        if (p.z > -uClip.x) break;
        vec2 uv = p.xy / (-p.z * uTan) * 0.5 + 0.5;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y > 1.0 || uv.y < 0.0) break;
        float gap = -p.z - far(uv);
        if (gap > 0.0 && gap < 0.12 + t * 0.5) {
          // Close in on where the ray really met it, or the uneven steps show as a woven pattern.
          float near = t / 1.48, past = t;
          for (int k = 0; k < 4; k++) {
            float at = (near + past) * 0.5; vec3 q = o + r * at; vec2 b = q.xy / (-q.z * uTan) * 0.5 + 0.5;
            if (-q.z > far(b)) { past = at; uv = b; } else near = at;
          }
          vec2 rim = smoothstep(vec2(0.0), vec2(0.08), uv) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - uv);
          c = mix(c, min(texture2D(img, uv).rgb, vec3(5.0)), rim.x * rim.y);
          break;
        }
        t *= 1.48;
      }
      float k = m * (0.72 + 0.28 * pow(1.0 - max(dot(-eye, n), 0.0), 3.0));
      gl_FragColor = vec4(c * k, k);
    }`, { tex: { value: null }, img: { value: null }, depth: { value: null }, uNoise: env.uNoise, uClip: { value: new THREE.Vector2() }, uTan: { value: new THREE.Vector2() }, uInv: { value: new THREE.Matrix4() }, uSkyCol: env.uSkyCol, uFogCol: env.uFogCol, uTime: env.uTime, uRain: env.uRain, uNight: env.uNight });
  /** Light in the air: walks each line of sight through the haze near the ground, gathering sun that gets past roofs and clouds, and the glow of lamps and blasts. */
  private air = this.pass(`precision highp sampler2DShadow; ${GLSL}
    uniform sampler2D depth; uniform sampler2DShadow uShadow; uniform vec2 uClip, uTan; uniform mat4 uInv, uSunView; uniform vec3 uEye; uniform float uDense, uSteps, uShade; varying vec2 vUv;
    const float TOP = 8.0;
    void main() {
      float d = texture2D(depth, vUv).r, far = uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x));
      vec3 end = (uInv * vec4(vec3((vUv * 2.0 - 1.0) * uTan, -1.0) * far, 1.0)).xyz, ray = end - uEye;
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      if (end.y > TOP) return;
      float from = uEye.y > TOP ? (uEye.y - TOP) / (uEye.y - end.y) : 0.0;
      // The sea of cloud under the map has no lit haze of its own.
      if (end.y < -4.0) return;
      vec3 a = uEye + ray * from, leg = (end - a) / uSteps;
      float len = length(leg), turn = fract(52.98 * fract(dot(mod(gl_FragCoord.xy, 4.0), vec2(0.0671, 0.00584) * 7.0)));
      float toSun = dot(normalize(ray), uSunDir), lobe = 0.45 + 0.75 * pow(max(toSun * 0.5 + 0.5, 0.0), 3.0);
      vec2 slope = uSunDir.xz / max(uSunDir.y, 0.2);
      vec3 sum = vec3(0.0); float clear = 1.0;
      for (int i = 0; i < 16; i++) {
        if (float(i) >= uSteps) break;
        vec3 p = a + leg * (float(i) + turn);
        vec3 s = (uSunView * vec4(p, 1.0)).xyz;
        float lit = 1.0;
        if (s.x > 0.0 && s.x < 1.0 && s.y > 0.0 && s.y < 1.0) lit = mix(1.0, texture(uShadow, vec3(s.xy, s.z - 0.0006)), uShade);
        lit *= cloudShade(p.xz - slope * p.y);
        float puff = texture2D(uNoise, p.xz * 0.028 + vec2(uTime * 0.004, p.y * 0.03)).r * 1.3 + 0.2;
        float thick = uDense * exp(-max(p.y, 0.0) * 0.3) * puff * len;
        vec3 glow = texture2D(uLight, p.xz / ${N}.0).rgb * exp(-max(p.y, 0.0) * 0.8);
        sum += clear * thick * (uSunCol * lit * lobe * 2.0 + uSkyCol * 0.16 + glow * mix(0.25, 1.5, uNight));
        clear *= exp(-thick);
      }
      gl_FragColor = vec4(min(sum, vec3(6.0)), clear);
    }`, { ...env, depth: { value: null }, uShadow: { value: null }, uClip: { value: new THREE.Vector2() }, uTan: { value: new THREE.Vector2() }, uInv: { value: new THREE.Matrix4() }, uSunView: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() }, uDense: { value: 0 }, uSteps: { value: 14 }, uShade: { value: 1 } });
  private haze!: THREE.WebGLRenderTarget;
  private shine!: THREE.WebGLRenderTarget;
  private ao!: THREE.WebGLRenderTarget;
  private dpr = 1;
  private finish = this.pass(`uniform sampler2D tex, soft, glow, depth, nook, shine, air; uniform float uAir, uShine, uMoon, uExposure, uGlow, uFocus, uSeed, uNook, uInk, uDots, uContrast, uSaturation, uVignette, uGrain, uDot; uniform vec2 uClip, uPx, uHalf; uniform vec3 uLift, uShade, uLight; varying vec2 vUv;
    float far(vec2 p) { float d = texture2D(depth, p).r; return uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x)); }
    vec3 film(vec3 x) {
      // Narkowicz fit of the ACES curve
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }
    void main() {
      vec4 seen = texture2D(tex, vUv);
      vec3 c = seen.rgb;
      if (uNook > 0.0) {
        float a = (texture2D(nook, vUv + uHalf).r + texture2D(nook, vUv - uHalf).r + texture2D(nook, vUv + vec2(uHalf.x, -uHalf.y)).r + texture2D(nook, vUv + vec2(-uHalf.x, uHalf.y)).r) * 0.25;
        // Leave anything that shines alone.
        c *= mix(1.0, a, uNook * (1.0 - smoothstep(0.7, 1.6, max(c.r, max(c.g, c.b)))));
      }
      if (uShine > 0.0) {
        // Stretched up and down, the way lights smear on wet tarmac.
        vec4 s = vec4(0.0);
        for (int i = 0; i < 4; i++) s += texture2D(shine, vUv + uHalf * vec2(i % 2 == 0 ? 0.5 : -0.5, float(i) * 1.5 - 2.25));
        s *= 0.25;
        c = c * (1.0 - s.a * 0.55) + s.rgb;
      }
      if (uAir > 0.0) {
        // Soften the coarse picture, but only between points at about the same distance, so edges stay clean.
        float here = far(vUv), all = 0.001; vec4 v = vec4(0.0);
        for (int i = 0; i < 4; i++) {
          vec2 at = vUv + uHalf * vec2(i % 2 == 0 ? 1.0 : -1.0, i < 2 ? 1.0 : -1.0);
          float k = 1.0 / (0.02 + abs(far(at) - here) / here);
          v += texture2D(air, at) * k; all += k;
        }
        v /= all;
        c = c * v.a + v.rgb;
      }
      float ink = 0.0;
      if (uInk > 0.0) {
        // Depth on a flat face changes evenly in 1/z, so any bend in it is a crease or an outline.
        float m = 1.0 / far(vUv);
        float h = 1.0 / far(vUv + vec2(uPx.x, 0.0)) + 1.0 / far(vUv - vec2(uPx.x, 0.0)) - 2.0 * m;
        float v = 1.0 / far(vUv + vec2(0.0, uPx.y)) + 1.0 / far(vUv - vec2(0.0, uPx.y)) - 2.0 * m;
        ink = smoothstep(0.0022, 0.0065, (abs(h) + abs(v)) / m) * uInk;
        // A crowd inked in full is one black blot.
        ink *= 1.0 - 0.6 * smoothstep(1.05, 1.4, seen.a);
        // Glowing eyes and muzzle flashes stay bright inside a dark crowd.
        ink *= 1.0 - smoothstep(0.7, 1.5, max(c.r, max(c.g, c.b)));
      }
      float edge = smoothstep(0.3, 0.54, abs(vUv.y - 0.48)) * uFocus;
      c = mix(c, texture2D(soft, vUv).rgb, edge);
      vec3 g = texture2D(glow, vUv).rgb;
      c = mix(c, g, 0.06) + max(g - 0.55, 0.0) * uGlow;
      c *= uExposure * 0.78;
      vec2 v = vUv - 0.5;
      c *= 1.0 - dot(v, v) * 0.75 * uVignette;
      c *= mix(vec3(1.0), uLight, smoothstep(0.1, 0.7, dot(c, vec3(0.33))));
      c = film(c);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, 1.16 * uSaturation);
      // By moonlight only what is lit keeps its colour. The rest falls to slate blue, so fires and creatures own the hues.
      c = mix(c, l * vec3(0.82, 1.0, 1.42), uMoon * (1.0 - smoothstep(0.03, 0.3, max(c.r, l * 1.4))));
      c = mix(vec3(0.18), c, uContrast) + uShade * (1.0 - l) * (1.0 - l);
      c += uLift * (1.0 - l) * (1.0 - l) * 0.28;
      c = pow(max(c, 0.0), vec3(1.0 / 2.2));
      if (uDots > 0.0) {
        // Printed dots, bigger where it is darker.
        vec2 g = mat2(0.7071, 0.7071, -0.7071, 0.7071) * gl_FragCoord.xy / uDot;
        float lum = dot(c, vec3(0.3, 0.6, 0.1)), r = length(fract(g) - 0.5);
        c *= 1.0 - 0.2 * uDots * smoothstep(0.62, 0.3, lum) * (1.0 - smoothstep(0.28, 0.4, r));
      }
      c = mix(c, vec3(0.045, 0.035, 0.09), ink * 0.92);
      c += (fract(sin(dot(gl_FragCoord.xy + uSeed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.012 * (1.0 + uGrain);
      gl_FragColor = vec4(c, 1.0);
    }`, {
    tex: { value: null }, soft: { value: null }, glow: { value: null }, uExposure: { value: 1 }, uGlow: { value: 0.5 },
    depth: { value: null }, nook: { value: null }, shine: { value: null }, air: { value: null }, uAir: { value: 0 }, uMoon: { value: 0 }, uShine: { value: 0 }, uNook: { value: 0 }, uInk: { value: 0 }, uDots: { value: 0 }, uDot: { value: 4 }, uContrast: { value: 1 }, uSaturation: { value: 1 }, uVignette: { value: 1 }, uGrain: { value: 0 },
    uClip: { value: new THREE.Vector2() }, uPx: { value: new THREE.Vector2() }, uHalf: { value: new THREE.Vector2() }, uShade: { value: new THREE.Vector3() }, uLight: { value: new THREE.Vector3(1, 1, 1) },
    uFocus: { value: 0 }, uSeed: { value: 0 }, uLift: { value: new THREE.Color() },
  });

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(g, this.shrink);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  private pass(fragmentShader: string, uniforms: Record<string, { value: unknown }>) {
    return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });
  }

  resize(w: number, h: number, samples: number, dpr: number) {
    this.dpr = dpr;
    this.hdr?.depthTexture?.dispose();
    for (const t of [this.hdr, this.ao, this.haze, this.shine, ...this.down, ...this.up]) t?.dispose();
    this.hdr = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples });
    this.hdr.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.ao = new THREE.WebGLRenderTarget(Math.max(2, w >> 1), Math.max(2, h >> 1), { depthBuffer: false });
    this.shine = new THREE.WebGLRenderTarget(this.ao.width, this.ao.height, { type: THREE.HalfFloatType, depthBuffer: false });
    this.haze = new THREE.WebGLRenderTarget(this.ao.width, this.ao.height, { type: THREE.HalfFloatType, depthBuffer: false });
    this.down = [];
    this.up = [];
    for (let i = 0; i < LEVELS; i++) {
      w = Math.max(2, w >> 1);
      h = Math.max(2, h >> 1);
      const o = { type: THREE.HalfFloatType, depthBuffer: false } as const;
      this.down.push(new THREE.WebGLRenderTarget(w, h, o));
      if (i < LEVELS - 1) this.up.push(new THREE.WebGLRenderTarget(w, h, o));
    }
  }

  private blit(r: THREE.WebGLRenderer, mat: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = mat;
    r.setRenderTarget(to);
    r.render(this.scene, this.cam);
  }

  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, o: { exposure: number; lift: THREE.Color; focus: number; glow: number; nook: number; ink: number; mirror: boolean; reach: number; air: number; steps: number; sun: THREE.DirectionalLight; style: Style }) {
    r.setRenderTarget(this.hdr);
    r.render(scene, cam);
    const scene3d = { ...r.info.render };
    const s = this.shrink.uniforms, g = this.grow.uniforms, f = this.finish.uniforms;
    let from = this.hdr;
    for (const t of this.down) {
      s.tex.value = from.texture;
      s.px.value.set(1 / from.width, 1 / from.height);
      this.blit(r, this.shrink, t);
      from = t;
    }
    for (let i = this.up.length - 1; i >= 0; i--) {
      g.tex.value = from.texture;
      g.base.value = this.down[i].texture;
      g.px.value.set(1 / from.width, 1 / from.height);
      this.blit(r, this.grow, this.up[i]);
      from = this.up[i];
    }
    const st = o.style;
    f.uClip.value.set(cam.near, cam.far);
    f.uNook.value = o.nook;
    if (o.nook > 0) {
      const n = this.nook.uniforms, tan = Math.tan((cam.fov * Math.PI) / 360);
      n.depth.value = this.hdr.depthTexture;
      n.px.value.set(1 / this.ao.width, 1 / this.ao.height);
      n.uClip.value.set(cam.near, cam.far);
      n.uTan.value.set(tan * cam.aspect, tan);
      n.uReach.value = o.reach;
      this.blit(r, this.nook, this.ao);
      f.nook.value = this.ao.texture;
      f.uHalf.value.set(1 / this.ao.width, 1 / this.ao.height);
    }
    const mirror = o.mirror && env.uWet.value > 0.02;
    f.uShine.value = mirror ? 1 : 0;
    if (mirror) {
      const w = this.wet.uniforms, tan = Math.tan((cam.fov * Math.PI) / 360);
      w.tex.value = this.hdr.texture;
      w.img.value = this.down[0].texture;
      w.depth.value = this.hdr.depthTexture;
      w.uClip.value.set(cam.near, cam.far);
      w.uTan.value.set(tan * cam.aspect, tan);
      w.uInv.value.copy(cam.matrixWorld);
      this.blit(r, this.wet, this.shine);
      f.shine.value = this.shine.texture;
      f.uHalf.value.set(1 / this.ao.width, 1 / this.ao.height);
    }
    const shadow = o.sun.shadow, map = shadow.map?.depthTexture;
    f.uAir.value = o.air > 0.0005 && map ? 1 : 0;
    if (f.uAir.value) {
      const a = this.air.uniforms, tan = Math.tan((cam.fov * Math.PI) / 360);
      a.depth.value = this.hdr.depthTexture;
      a.uShadow.value = map;
      a.uSunView.value.copy(shadow.matrix);
      a.uShade.value = shadow.intensity;
      a.uClip.value.set(cam.near, cam.far);
      a.uTan.value.set(tan * cam.aspect, tan);
      a.uInv.value.copy(cam.matrixWorld);
      a.uEye.value.setFromMatrixPosition(cam.matrixWorld);
      a.uDense.value = o.air;
      a.uSteps.value = o.steps;
      this.blit(r, this.air, this.haze);
      f.air.value = this.haze.texture;
      f.uHalf.value.set(1 / this.ao.width, 1 / this.ao.height);
    }
    f.depth.value = this.hdr.depthTexture;
    const line = Math.max(1, this.dpr * 0.7);
    f.uPx.value.set(line / this.hdr.width, line / this.hdr.height);
    f.uInk.value = o.ink * st.ink;
    f.uDots.value = st.dots;
    f.uDot.value = 3.2 * this.dpr;
    f.uContrast.value = st.contrast;
    f.uSaturation.value = st.saturation;
    f.uVignette.value = st.vignette;
    f.uGrain.value = st.grain;
    f.uShade.value.fromArray(st.shade);
    f.uLight.value.fromArray(st.light);
    f.tex.value = this.hdr.texture;
    f.soft.value = this.down[1].texture;
    f.glow.value = from.texture;
    f.uExposure.value = o.exposure * st.exposure;
    f.uLift.value.copy(o.lift);
    f.uFocus.value = Math.min(1, o.focus * st.focus);
    f.uGlow.value = o.glow * st.glow;
    f.uMoon.value = st.moon * env.uNight.value;
    f.uSeed.value = (f.uSeed.value + 1.7) % 61;
    this.blit(r, this.finish, null);
    return scene3d;
  }
}
