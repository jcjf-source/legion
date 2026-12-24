import * as THREE from 'three';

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
  private finish = this.pass(`uniform sampler2D tex, soft, glow; uniform float uExposure, uGlow, uFocus, uSeed; uniform vec3 uLift; varying vec2 vUv;
    vec3 film(vec3 x) {
      // Narkowicz fit of the ACES curve
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }
    void main() {
      vec3 c = texture2D(tex, vUv).rgb;
      float edge = smoothstep(0.3, 0.54, abs(vUv.y - 0.48)) * uFocus;
      c = mix(c, texture2D(soft, vUv).rgb, edge);
      vec3 g = texture2D(glow, vUv).rgb;
      c = mix(c, g, 0.06) + max(g - 0.55, 0.0) * uGlow;
      c *= uExposure * 0.78;
      vec2 v = vUv - 0.5;
      c *= 1.0 - dot(v, v) * 0.75;
      c = film(c);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, 1.16);
      c += uLift * (1.0 - l) * (1.0 - l) * 0.28;
      c = pow(max(c, 0.0), vec3(1.0 / 2.2));
      c += (fract(sin(dot(gl_FragCoord.xy + uSeed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.018;
      gl_FragColor = vec4(c, 1.0);
    }`, {
    tex: { value: null }, soft: { value: null }, glow: { value: null }, uExposure: { value: 1 }, uGlow: { value: 0.5 },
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

  resize(w: number, h: number, samples: number) {
    for (const t of [this.hdr, ...this.down, ...this.up]) t?.dispose();
    this.hdr = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples });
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

  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, o: { exposure: number; lift: THREE.Color; focus: number; glow: number }) {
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
    f.tex.value = this.hdr.texture;
    f.soft.value = this.down[1].texture;
    f.glow.value = from.texture;
    f.uExposure.value = o.exposure;
    f.uLift.value.copy(o.lift);
    f.uFocus.value = o.focus;
    f.uGlow.value = o.glow;
    f.uSeed.value = (f.uSeed.value + 1.7) % 61;
    this.blit(r, this.finish, null);
    return scene3d;
  }
}
