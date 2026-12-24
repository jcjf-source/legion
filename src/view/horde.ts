import * as THREE from 'three';
import { MAX_CREATURES } from '../sim/config';
import type { Sim } from '../sim/sim';
import { Shape } from './geometry';

/** Low, six-legged and spiny. Legs carry a phase in `leg` so the shader can walk them. */
function creature(): THREE.BufferGeometry {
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
  uniforms = {
    uTime: { value: 0 }, uScale: { value: 1 }, uSun: { value: new THREE.Vector3(0.5, 0.8, 0.3) },
    uSunColor: { value: new THREE.Color() }, uSky: { value: new THREE.Color() },
  };

  constructor(private sim: Sim) {
    const src = creature();
    for (const k of ['position', 'normal', 'color', 'glow', 'leg']) this.geo.setAttribute(k, src.getAttribute(k));
    this.where.setUsage(THREE.DynamicDrawUsage);
    this.look.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('where', this.where);
    this.geo.setAttribute('look', this.look);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexColors: true,
      vertexShader: /* glsl */ `
        attribute float glow, leg; attribute vec4 where; attribute vec2 look;
        uniform float uTime, uScale; uniform vec3 uSun, uSunColor, uSky;
        varying vec3 vC;
        void main() {
          float ph = uTime * 15.0 + look.x * 40.0;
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
          base = mix(base, color * 0.5 + vec3(0.52, 0.42, 0.2), climber * body);
          base = mix(base, color * 0.4 + vec3(0.2, 0.3, 0.36), shelled * body);
          base = mix(base, color * 0.5 + vec3(0.6, 0.12, 0.03), runner * body);
          base = mix(base, color + vec3(0.16, 0.0, 0.03), breaker * body);
          vC = base * (uSky * (0.65 + 0.35 * nn.y) + uSunColor * max(0.0, dot(nn, uSun))) + base * glow * 1.3;
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC;
        void main() { gl_FragColor = vec4(vC, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
  }

  /** `alpha` is how far we are between the last two game steps. */
  update(alpha: number, dt: number, scale: number, visible: boolean) {
    const { sim } = this, n = sim.count;
    this.mesh.visible = visible && n > 0;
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
    this.geo.instanceCount = n;
  }
}
