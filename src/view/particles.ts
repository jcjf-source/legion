import * as THREE from 'three';
import { N } from '../sim/config';
import { GLSL, env } from './env';

const quad = () => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};
const instanced = (n: number, size: number) => {
  const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size);
  a.setUsage(THREE.DynamicDrawUsage);
  return a;
};

export interface Puff {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  size: number; grow: number; life: number; r: number; g: number; b: number; a: number;
  /** Pulls down when positive, lifts when negative. */
  weight: number; drag: number;
}

/** Soft camera-facing puffs. `fire` ones add light, the rest are lit smoke. */
export class Puffs {
  mesh: THREE.Mesh;
  private list: (Puff & { age: number; spin: number })[] = [];
  private geo = quad();
  private at: THREE.InstancedBufferAttribute;
  private tint: THREE.InstancedBufferAttribute;

  constructor(private most: number, private fire: boolean) {
    this.at = instanced(most, 4);
    this.tint = instanced(most, 4);
    this.geo.setAttribute('at', this.at);
    this.geo.setAttribute('tint', this.tint);
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      uniforms: env, transparent: true, depthWrite: false,
      // Fire leaves alpha alone, since that is where wet ground keeps its reflections.
      blending: fire ? THREE.AdditiveBlending : THREE.NormalBlending, premultipliedAlpha: fire,
      vertexShader: /* glsl */ `
        attribute vec4 at, tint; varying vec2 vQ; varying vec4 vT; varying vec3 vW, vS; varying float vD; uniform vec3 uSunDir;
        void main() {
          vS = mat3(viewMatrix) * uSunDir;
          vec4 m = viewMatrix * vec4(at.xyz, 1.0);
          m.xy += position.xy * at.w;
          vQ = position.xy; vT = tint; vW = at.xyz; vD = -m.z;
          gl_Position = projectionMatrix * m;
          // Sorted as if nearer by its own radius, so the ground never slices a puff in half.
          vec4 near = projectionMatrix * vec4(m.xy, m.z + at.w, 1.0);
          if (near.w > 0.5) gl_Position.z = near.z / near.w * gl_Position.w;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        varying vec2 vQ; varying vec4 vT; varying vec3 vW, vS; varying float vD;
        void main() {
          float d = dot(vQ, vQ);
          if (d > 1.0) discard;
          float lump = texture2D(uNoise, vQ * 0.16 + vW.xz * 0.13 + vec2(0.0, uTime * 0.03)).r;
          ${fire
    ? 'float a = pow(1.0 - d, 2.0) * (0.25 + 2.0 * smoothstep(0.3, 0.75, lump - d * 0.12)); gl_FragColor = vec4(vT.rgb * a * vT.a, 0.0);'
    : `// Eaten away at the edges by noise, and lit as a ball, so it billows instead of showing as a disc.
          float a = smoothstep(0.06, 0.8, (1.0 - d) * 1.15 - (1.0 - lump) * 0.75) * vT.a;
          vec3 ball = normalize(vec3(vQ + (lump - 0.5) * 1.2, 1.1 - d));
          vec3 lamp = lampLight(vW);
          vec3 c = vT.rgb * (uSkyCol * (0.95 + 0.3 * vQ.y) + uSunCol * (0.2 + 0.75 * max(dot(ball, vS), 0.0)) + lamp / (1.0 + dot(lamp, vec3(0.45))) * 0.65);
          gl_FragColor = vec4(withFog(c, vD), a);`}
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = fire ? 8 : 7;
  }

  add(p: Partial<Puff> & { x: number; y: number; z: number; size: number; life: number }) {
    if (this.list.length >= this.most) this.list.shift();
    this.list.push({ vx: 0, vy: 0, vz: 0, grow: 0, r: 1, g: 1, b: 1, a: 1, weight: 0, drag: 0, ...p, age: 0, spin: 0 });
  }

  update(dt: number) {
    if (!this.list.length && !this.mesh.visible) return;
    const at = this.at.array as Float32Array, tint = this.tint.array as Float32Array;
    let n = 0;
    for (const p of this.list) {
      if ((p.age += dt) >= p.life) continue;
      this.list[n] = p;
      const slow = Math.exp(-p.drag * dt), k = p.age / p.life;
      p.vx *= slow; p.vz *= slow;
      p.vy = p.vy * slow - p.weight * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.03) { p.y = 0.03; p.vy = 0; }
      const fade = Math.min(1, k * 8) * (this.fire ? (1 - k) * (1 - k) : 1 - k);
      const o = n++ * 4;
      at[o] = p.x; at[o + 1] = p.y; at[o + 2] = p.z; at[o + 3] = p.size + p.grow * Math.sqrt(k);
      // Fire cools from white through orange to red.
      tint[o] = p.r;
      tint[o + 1] = this.fire ? p.g * (1 - k * 0.65) : p.g;
      tint[o + 2] = this.fire ? p.b * (1 - k) : p.b;
      tint[o + 3] = p.a * fade;
    }
    this.list.length = n;
    this.geo.instanceCount = this.list.length;
    this.mesh.visible = this.list.length > 0;
    for (const a of [this.at, this.tint]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.list.length * 4); a.needsUpdate = true; }
  }
}

/** Glowing ribbons that always turn to face the camera: tracers and lightning. */
export class Beams {
  mesh: THREE.Mesh;
  private geo = quad();
  private a: THREE.InstancedBufferAttribute;
  private b: THREE.InstancedBufferAttribute;
  private c: THREE.InstancedBufferAttribute;
  private list: { v: number[]; c: number[]; w: number; life: number; age: number }[] = [];

  constructor(private most: number) {
    this.a = instanced(most, 4); this.b = instanced(most, 3); this.c = instanced(most, 3);
    this.geo.setAttribute('from', this.a);
    this.geo.setAttribute('to', this.b);
    this.geo.setAttribute('tint', this.c);
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 from; attribute vec3 to, tint; varying vec2 vQ; varying vec3 vT;
        void main() {
          vec3 p = mix(from.xyz, to, position.x * 0.5 + 0.5);
          vec3 side = normalize(cross(to - from.xyz, cameraPosition - p) + vec3(0.0001));
          vQ = position.xy; vT = tint;
          gl_Position = projectionMatrix * viewMatrix * vec4(p + side * position.y * from.w, 1.0);
        }`,
      fragmentShader: `varying vec2 vQ; varying vec3 vT;
        void main() { float e = 1.0 - abs(vQ.y); float core = pow(e, 6.0); gl_FragColor = vec4(vT * (e * e * 0.35) + (vT + 0.6) * core * 1.6 * min(1.0, dot(vT, vec3(1.0))), 0.0); }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
  }

  add(v: number[], c: number[], w: number, life: number) {
    if (this.list.length >= this.most) this.list.shift();
    this.list.push({ v, c, w, life, age: 0 });
  }

  update(dt: number) {
    if (!this.list.length && !this.mesh.visible) return;
    const a = this.a.array as Float32Array, b = this.b.array as Float32Array, c = this.c.array as Float32Array;
    let n = 0;
    for (const l of this.list) {
      l.age += dt;
      if (l.age >= l.life && l.age !== dt) continue;
      this.list[n] = l;
      const f = Math.max(0, 1 - l.age / l.life), o = n * 4, q = n++ * 3;
      a[o] = l.v[0]; a[o + 1] = l.v[1]; a[o + 2] = l.v[2]; a[o + 3] = l.w;
      b[q] = l.v[3]; b[q + 1] = l.v[4]; b[q + 2] = l.v[5];
      c[q] = l.c[0] * f; c[q + 1] = l.c[1] * f; c[q + 2] = l.c[2] * f;
    }
    this.list.length = n;
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    for (const t of [this.a, this.b, this.c]) { t.clearUpdateRanges(); t.addUpdateRange(0, n * t.itemSize); t.needsUpdate = true; }
  }
}

/** Scorch marks and splashes left on the ground. They fade over a minute or so. */
export class Stains {
  mesh: THREE.Mesh;
  private geo = quad();
  private at: THREE.InstancedBufferAttribute;
  private tint: THREE.InstancedBufferAttribute;
  private next = 0;
  private clock = { value: 0 };

  constructor(private most: number) {
    this.at = instanced(most, 4); this.tint = instanced(most, 4);
    (this.tint.array as Float32Array).fill(-999);
    this.geo.setAttribute('at', this.at);
    this.geo.setAttribute('tint', this.tint);
    this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      uniforms: { ...env, uClock: this.clock }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      vertexShader: /* glsl */ `
        attribute vec4 at, tint; uniform float uClock; varying vec2 vQ; varying vec4 vT; varying vec3 vW;
        void main() {
          float c = cos(at.w), s = sin(at.w);
          vec2 p = mat2(c, s, -s, c) * position.xy * at.z;
          vQ = position.xy; vW = vec3(at.x + p.x, 0.022, at.y + p.y);
          vT = vec4(tint.rgb, 1.0 - (uClock - tint.a) / 75.0);
          gl_Position = vT.a <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vW, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        varying vec2 vQ; varying vec4 vT; varying vec3 vW;
        void main() {
          float n = texture2D(uNoise, vW.xz * 0.35).r;
          float a = smoothstep(0.1, 0.5, (1.0 - length(vQ)) + (n - 0.5) * 0.9) * min(1.0, vT.a * 2.0) * 0.85;
          vec3 c = vT.rgb * (uSkyCol + uSunCol * 0.7 + lampLight(vW));
          gl_FragColor = vec4(c, a);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  add(x: number, z: number, size: number, c: number[]) {
    if (x < 0 || z < 0 || x > N || z > N) return;
    const i = this.next;
    this.next = (i + 1) % this.most;
    this.geo.instanceCount = Math.max(this.geo.instanceCount, i + 1);
    const at = this.at.array as Float32Array, tint = this.tint.array as Float32Array, o = i * 4;
    at[o] = x; at[o + 1] = z; at[o + 2] = size; at[o + 3] = Math.random() * 6.28;
    tint[o] = c[0]; tint[o + 1] = c[1]; tint[o + 2] = c[2]; tint[o + 3] = this.clock.value;
    for (const a of [this.at, this.tint]) { a.addUpdateRange(o, 4); a.needsUpdate = true; }
  }

  update(dt: number) { this.clock.value += dt; }
}
