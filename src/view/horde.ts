import * as THREE from 'three';
import { MAX_CREATURES } from '../sim/config';
import type { Sim } from '../sim/sim';
import { GLSL, env } from './env';
import { Shape } from './geometry';

/** Plated body, hooked jaws and six jointed legs. `leg` tells the shader which vertices walk, and in what phase. */
function creature(): THREE.BufferGeometry {
  const s = new Shape(), legs: number[] = [];
  const mark = (v: number) => { while (legs.length < s.pos.length / 3) legs.push(v); };
  const D = 0x1d1120, M = 0x43193a, P = 0x6b2a55, H = 0xff3d7a;
  // Overlapping plates from tail to head: position, half-width, height
  const plates = [[-0.4, 0.05, 0.13], [-0.3, 0.13, 0.25], [-0.17, 0.18, 0.34], [-0.02, 0.17, 0.35], [0.12, 0.13, 0.29], [0.22, 0.1, 0.23]];
  for (let i = 0; i < plates.length - 1; i++) {
    const [z0, w0, h0] = plates[i], [z1, w1, h1] = plates[i + 1], c = i % 2 ? M : P, lip = 0.02, b = 0.08;
    for (const d of [-1, 1]) {
      const a = [d * w0, b, z0], e = [d * w1, b, z1 + 0.03], f = [d * w1 * 0.55, h1 * 0.86 + lip, z1 + 0.03], g = [d * w0 * 0.55, h0 * 0.86, z0];
      const t0 = [0, h0, z0], t1 = [0, h1 + lip, z1 + 0.03];
      if (d > 0) s.quad(e, a, g, f, c).quad(f, g, t0, t1, i % 2 ? D : M);
      else s.quad(a, e, f, g, c).quad(g, f, t1, t0, i % 2 ? D : M);
      // Light leaks out between the plates
      const o = 0.012;
      if (d > 0) s.quad([e[0], b, e[2]], [f[0], f[1], f[2]], [f[0] * 0.98, f[1] - 0.02, f[2] + o], [e[0] * 0.96, b, e[2] + o], H, 0.42);
      else s.quad([f[0], f[1], f[2]], [e[0], b, e[2]], [e[0] * 0.96, b, e[2] + o], [f[0] * 0.98, f[1] - 0.02, f[2] + o], H, 0.42);
    }
    if (i > 0 && i < 4) s.tri([-0.025, h1 - 0.01, z1 - 0.05], [0.025, h1 - 0.01, z1 - 0.05], [0, h1 + 0.17, z1 - 0.13], P).tri([0.025, h1 - 0.01, z1 - 0.05], [-0.025, h1 - 0.01, z1 - 0.05], [0, h1 + 0.17, z1 - 0.13], D);
  }
  // Head, jaws and eyes
  s.quad([-0.1, 0.09, 0.24], [-0.045, 0.08, 0.4], [-0.03, 0.17, 0.38], [-0.06, 0.24, 0.24], M).quad([0.045, 0.08, 0.4], [0.1, 0.09, 0.24], [0.06, 0.24, 0.24], [0.03, 0.17, 0.38], M)
    .quad([-0.03, 0.17, 0.38], [0.03, 0.17, 0.38], [0.06, 0.24, 0.24], [-0.06, 0.24, 0.24], P).quad([-0.045, 0.08, 0.4], [0.045, 0.08, 0.4], [0.03, 0.17, 0.38], [-0.03, 0.17, 0.38], D);
  for (const d of [-1, 1]) {
    s.tri([d * 0.05, 0.08, 0.38], [d * 0.09, 0.1, 0.38], [d * 0.02, 0.05, 0.55], 0xc9a98c).tri([d * 0.09, 0.1, 0.38], [d * 0.05, 0.08, 0.38], [d * 0.02, 0.05, 0.55], 0xc9a98c);
    const e = [[d * 0.036, 0.19, 0.372], [d * 0.075, 0.18, 0.31], [d * 0.062, 0.222, 0.29], [d * 0.032, 0.215, 0.345]];
    if (d > 0) s.quad(e[0], e[1], e[2], e[3], H, 2.4); else s.quad(e[1], e[0], e[3], e[2], H, 2.4);
  }
  mark(0);
  let n = 0;
  for (const d of [-1, 1])
    for (const z of [-0.2, 0.0, 0.18]) {
      const hip = [d * 0.13, 0.18, z], knee = [d * 0.31, 0.32, z * 1.5 + 0.02], foot = [d * 0.42, 0, z * 1.9 + 0.05], o = 0.03;
      const seg = (a: number[], b: number[], w: number, v: number, c: number) => {
        s.tri([a[0], a[1], a[2] - w], [a[0], a[1], a[2] + w], [b[0], b[1], b[2] + w * 0.4], c).tri([a[0], a[1], a[2] - w], [b[0], b[1], b[2] + w * 0.4], [b[0], b[1], b[2] - w * 0.4], c);
        s.tri([a[0], a[1] + w, a[2]], [a[0], a[1] - w, a[2]], b, c);
        mark(v);
      };
      seg(hip, knee, o, 0, M);
      seg(knee, foot, o * 0.8, n++ % 2 ? 1 : -1, D);
    }
  const g = s.build();
  g.setAttribute('leg', new THREE.Float32BufferAttribute(legs, 1));
  return g;
}

/** Plain version for the middle distance. */
function farCreature(): THREE.BufferGeometry {
  const s = new Shape();
  const legs: number[] = [];
  const mark = (v: number) => { while (legs.length < s.pos.length / 3) legs.push(v); };
  const D = 0x2b1a2e, M = 0x55254a, H = 0xff5a7d;
  const shell = (z0: number, z1: number, w0: number, w1: number, y0: number, y1: number, c: number) => {
    const b = 0.09;
    s.quad([-w0, b, z0], [-w1, b, z1], [0, y1, z1], [0, y0, z0], c);
    s.quad([w1, b, z1], [w0, b, z0], [0, y0, z0], [0, y1, z1], c);
  };
  shell(-0.36, -0.08, 0.03, 0.17, 0.16, 0.34, M);
  shell(-0.08, 0.2, 0.17, 0.12, 0.34, 0.27, D);
  shell(0.2, 0.36, 0.12, 0.05, 0.27, 0.15, M);
  s.tri([-0.05, 0.09, 0.36], [0.05, 0.09, 0.36], [0, 0.15, 0.36], H, 1);
  s.quad([-0.075, 0.19, 0.29], [-0.03, 0.17, 0.35], [-0.02, 0.21, 0.33], [-0.05, 0.24, 0.27], H, 1);
  s.quad([0.03, 0.17, 0.35], [0.075, 0.19, 0.29], [0.05, 0.24, 0.27], [0.02, 0.21, 0.33], H, 1);
  s.tri([-0.03, 0.33, -0.12], [0.03, 0.33, -0.12], [0, 0.5, -0.2], M).tri([0.03, 0.33, -0.12], [-0.03, 0.33, -0.12], [0, 0.5, -0.2], M);
  mark(0);
  let n = 0;
  for (const side of [-1, 1])
    for (const z of [-0.18, 0.02, 0.2]) {
      const a = [side * 0.12, 0.2, z], k = [side * 0.27, 0.27, z + 0.03], f = [side * 0.36, 0, z + 0.05];
      const o = 0.028;
      s.tri([a[0], a[1], a[2] - o], [a[0], a[1], a[2] + o], k, D).tri([a[0], a[1], a[2] + o], [a[0], a[1], a[2] - o], k, D);
      mark(0);
      s.tri([k[0], k[1], k[2] - o], [k[0], k[1], k[2] + o], f, D).tri([k[0], k[1], k[2] + o], [k[0], k[1], k[2] - o], f, D);
      mark(n++ % 2 ? 1 : -1);
    }
  const g = s.build();
  g.setAttribute('leg', new THREE.Float32BufferAttribute(legs, 1));
  return g;
}

export class HordeView {
  mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private where = new THREE.InstancedBufferAttribute(new Float32Array(MAX_CREATURES * 4), 4); // x, y, z, heading
  private look = new THREE.InstancedBufferAttribute(new Float32Array(MAX_CREATURES * 2), 2); // phase, breed
  private yaw = new Float32Array(MAX_CREATURES);
  private ids = new Int32Array(MAX_CREATURES);
  private lift = new Float32Array(MAX_CREATURES);
  uniforms = { ...env, uWalk: { value: 0 }, uScale: { value: 1 } };
  shadow: THREE.Mesh;
  private blob = new THREE.InstancedBufferGeometry();
  private near = creature();
  private far = farCreature();
  private isFar = true;

  constructor(private sim: Sim) {
    this.setFar(false);
    this.where.setUsage(THREE.DynamicDrawUsage);
    this.look.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('where', this.where);
    this.geo.setAttribute('look', this.look);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexColors: true, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute float glow, leg; attribute vec4 where; attribute vec2 look;
        uniform float uWalk, uScale;
        ${GLSL}
        varying vec3 vC; varying float vD;
        void main() {
          float ph = uWalk * 15.0 + look.x * 40.0;
          vec3 p = position;
          p.y += max(0.0, sin(ph) * leg) * 0.09;
          p.z += cos(ph) * leg * 0.07;
          p.y += abs(sin(ph * 0.5)) * 0.03 * (1.0 - abs(leg));
          // Climbers are longer and leaner, and pale enough to pick out in a crowd.
          // Shellbacks are humped, runners slim, and breakers tower over everything.
          float climber = step(0.5, look.y) * step(look.y, 1.5), shelled = step(1.5, look.y) * step(look.y, 2.5);
          float runner = step(2.5, look.y) * step(look.y, 3.5), breaker = step(3.5, look.y);
          p.xz *= 1.0 + climber * vec2(0.2, 0.12) + shelled * vec2(0.3, 0.05) + runner * vec2(-0.3, 0.2);
          p.y *= 1.0 + shelled * 0.45 + breaker * 0.25;
          float s = uScale * (0.85 + look.x * 0.4) * (1.0 + breaker * 2.4 / max(1.0, uScale * 0.7) - runner * 0.12);
          float c = cos(where.w), n = sin(where.w);
          mat3 r = mat3(c, 0.0, -n, 0.0, 1.0, 0.0, n, 0.0, c);
          vec3 w = r * p * s + where.xyz;
          vec3 nn = r * normal;
          vec3 base = color;
          float body = 1.0 - glow;
          base = mix(base, color * 0.5 + vec3(0.4, 0.27, 0.1), climber * body);
          base = mix(base, color * 0.5 + vec3(0.13, 0.22, 0.28), shelled * body);
          base = mix(base, color * 0.5 + vec3(0.6, 0.12, 0.03), runner * body);
          base = mix(base, color + vec3(0.16, 0.0, 0.03), breaker * body);
          base = tone(base);
          vec3 hot = mix(mix(mix(vec3(1.0, 0.09, 0.3), vec3(1.0, 0.55, 0.08), climber), vec3(0.15, 0.7, 1.0), shelled), vec3(1.0, 0.25, 0.03), runner);
          vec3 eye = normalize(cameraPosition - w);
          float rim = pow(1.0 - abs(dot(nn, eye)), 3.0);
          float shade = cloudShade(w.xz);
          vC = base * (uSkyCol * (0.7 + 0.3 * nn.y) + uSunCol * step3(max(0.0, dot(nn, uSunDir)) * shade) + lampLight(vec3(w.x, 0.1, w.z)) * (0.8 + 0.4 * nn.y));
          vC += rim * (uSkyCol * 0.9 + uSunCol * 0.15 + hot * 0.1) * body;
          vC += hot * glow * (0.7 + uNight * 2.6) * (0.75 + 0.25 * sin(uTime * 5.0 + look.x * 30.0));
          vec4 m = viewMatrix * vec4(w, 1.0);
          vD = -m.z;
          gl_Position = projectionMatrix * m;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        varying vec3 vC; varying float vD;
        void main() { gl_FragColor = vec4(withFog(vC, vD), 1.0); }`,
    });

    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;

    // A soft dark patch under each one, which plants it on the ground.
    this.blob.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1], 3));
    this.blob.setIndex([0, 1, 2, 0, 2, 3]);
    this.blob.setAttribute('where', this.where);
    this.blob.setAttribute('look', this.look);
    this.shadow = new THREE.Mesh(this.blob, new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: `attribute vec4 where; attribute vec2 look; uniform float uScale; varying vec2 vQ;
        void main() { vQ = position.xz; float s = uScale * 0.42 * (1.0 + step(3.5, look.y) * 2.2); gl_Position = projectionMatrix * viewMatrix * vec4(where.x + position.x * s, 0.025 + step(0.1, where.y) * where.y, where.z + position.z * s, 1.0); }`,
      fragmentShader: 'varying vec2 vQ; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 0.55 * smoothstep(1.0, 0.2, length(vQ))); }',
    }));
    this.shadow.frustumCulled = false;
    this.shadow.renderOrder = 3;
  }

  setFar(far: boolean) {
    if (far === this.isFar) return;
    this.isFar = far;
    const src = far ? this.far : this.near;
    for (const k of ['position', 'normal', 'color', 'glow', 'leg']) this.geo.setAttribute(k, src.getAttribute(k));
  }

  /** `alpha` is how far we are between the last two game steps. */
  update(alpha: number, dt: number, scale: number, visible: boolean) {
    const { sim } = this, n = sim.count;
    this.mesh.visible = this.shadow.visible = visible && n > 0;
    if (!this.mesh.visible) return;
    this.uniforms.uScale.value = scale;
    const w = this.where.array as Float32Array, l = this.look.array as Float32Array, k = Math.min(1, dt * 9);
    for (let i = 0; i < n; i++) {
      const want = Math.atan2(sim.vx[i], sim.vz[i]);
      if (this.ids[i] !== sim.cid[i]) {
        this.ids[i] = sim.cid[i];
        this.yaw[i] = want;
        this.lift[i] = sim.onWall[i];
      } else {
        const d = want - this.yaw[i];
        this.yaw[i] += Math.atan2(Math.sin(d), Math.cos(d)) * k;
        this.lift[i] += (sim.onWall[i] - this.lift[i]) * k;
      }
      w[i * 4] = sim.px[i] + (sim.cx[i] - sim.px[i]) * alpha;
      w[i * 4 + 1] = this.lift[i] * 0.78 + 0.01;
      w[i * 4 + 2] = sim.pz[i] + (sim.cz[i] - sim.pz[i]) * alpha;
      w[i * 4 + 3] = this.yaw[i];
      l[i * 2] = (sim.cid[i] * 0.618034) % 1;
      l[i * 2 + 1] = sim.breed[i];
    }
    this.where.clearUpdateRanges();
    this.where.addUpdateRange(0, n * 4);
    this.look.clearUpdateRanges();
    this.look.addUpdateRange(0, n * 2);
    this.where.needsUpdate = this.look.needsUpdate = true;
    this.geo.instanceCount = this.blob.instanceCount = n;
  }
}
