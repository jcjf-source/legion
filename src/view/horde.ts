import * as THREE from 'three';
import { MAX_CREATURES } from '../sim/config';
import type { Sim } from '../sim/sim';
import { GLSL, LIT, detail, env } from './env';
import { Shape } from './geometry';

/** Domed plates, spines, hooked jaws and six jointed legs. `leg` tells the shader which vertices walk, and in what phase. */
function creature(): THREE.BufferGeometry {
  const s = new Shape(), legs: number[] = [];
  const mark = (v: number) => { while (legs.length < s.pos.length / 3) legs.push(v); };
  const D = 0x2a1830, M = 0x5a2450, P = 0x8a3a6e, H = 0xff3d7a, BONE = 0xc9a98c;
  // Plates from tail to head: position, half-width, height. Each one flares out over the next.
  const plates = [[-0.46, 0.03, 0.12], [-0.34, 0.12, 0.24], [-0.2, 0.18, 0.33], [-0.05, 0.19, 0.36], [0.09, 0.15, 0.32], [0.2, 0.11, 0.25]], ARC = 6;
  const rim = (k: number, z: number, w: number, h: number) => {
    const a = (k / ARC) * Math.PI;
    return [-Math.cos(a) * w, 0.07 + Math.pow(Math.sin(a), 0.8) * (h - 0.07), z];
  };
  for (let i = 0; i < plates.length - 1; i++) {
    const [z0, w0, h0] = plates[i], [z1, w1, h1] = plates[i + 1], back = z0 - 0.015;
    for (let k = 0; k < ARC; k++) {
      const a = rim(k, back, w0 * 1.1 + 0.012, h0 + 0.022), b = rim(k + 1, back, w0 * 1.1 + 0.012, h0 + 0.022), c = rim(k + 1, z1, w1 * 0.96, h1), d = rim(k, z1, w1 * 0.96, h1);
      s.quad(d, c, b, a, k === 0 || k === ARC - 1 ? D : (i + k) % 2 ? M : P);
      // The gap under each lip glows.
      if (i > 0) s.quad(a, b, rim(k + 1, z0, w0 * 0.97, h0 - 0.004), rim(k, z0, w0 * 0.97, h0 - 0.004), H, 0.5);
    }
    if (i > 0 && i < 5) {
      const y = (h0 + h1) / 2, z = (z0 + z1) / 2, tall = 0.2 - Math.abs(i - 2.5) * 0.045;
      for (const d of [-1, 0, 1]) {
        const x = d * w0 * 0.62, base = y - Math.abs(d) * 0.07, top = [x * 1.5, base + tall * (d ? 0.7 : 1), z - 0.12];
        s.tri([x - 0.022, base, z - 0.03], [x, base, z + 0.05], top, D).tri([x, base, z + 0.05], [x + 0.022, base, z - 0.03], top, P).tri([x + 0.022, base, z - 0.03], [x - 0.022, base, z - 0.03], top, D);
      }
    }
  }
  // Barbed tail
  s.tri([-0.035, 0.11, -0.45], [0.035, 0.11, -0.45], [0, 0.3, -0.62], M).tri([0.035, 0.11, -0.45], [-0.035, 0.11, -0.45], [0, 0.3, -0.62], D).tri([-0.02, 0.27, -0.6], [0.02, 0.27, -0.6], [0, 0.36, -0.5], BONE).tri([0.02, 0.27, -0.6], [-0.02, 0.27, -0.6], [0, 0.36, -0.5], BONE);
  // Head: wedge with a brow ridge
  const nose = 0.42;
  for (const d of [-1, 1]) {
    const f = (a: number[], b: number[], c: number[], e: number[], col: number, g = 0) => (d > 0 ? s.quad(a, b, c, e, col, g) : s.quad(b, a, e, c, col, g));
    f([d * 0.05, 0.07, nose], [d * 0.12, 0.08, 0.19], [d * 0.1, 0.2, 0.19], [d * 0.04, 0.15, nose - 0.02], M);
    f([d * 0.04, 0.15, nose - 0.02], [d * 0.1, 0.2, 0.19], [0, 0.27, 0.19], [0, 0.18, nose - 0.02], P);
    // Brow, and two eyes a side
    f([d * 0.03, 0.17, 0.385], [d * 0.105, 0.2, 0.26], [d * 0.09, 0.24, 0.24], [d * 0.025, 0.205, 0.36], D);
    f([d * 0.043, 0.145, 0.405], [d * 0.074, 0.155, 0.345], [d * 0.066, 0.188, 0.335], [d * 0.038, 0.176, 0.39], H, 2.4);
    f([d * 0.082, 0.155, 0.32], [d * 0.1, 0.162, 0.275], [d * 0.094, 0.187, 0.27], [d * 0.078, 0.18, 0.31], H, 1.8);
    // Hooked jaws in two parts
    const j0 = [d * 0.05, 0.09, 0.38], j1 = [d * 0.13, 0.08, 0.48], j2 = [d * 0.03, 0.05, 0.6];
    for (const o of [0.03, -0.012]) {
      s.tri([j0[0], j0[1] + 0.03, j0[2]], [j0[0] + d * 0.03, j0[1] - 0.02, j0[2]], [j1[0], j1[1] + o, j1[2]], D).tri([j0[0] + d * 0.03, j0[1] - 0.02, j0[2]], [j0[0], j0[1] + 0.03, j0[2]], [j1[0], j1[1] + o, j1[2]], D);
      s.tri([j1[0], j1[1] + 0.03, j1[2]], [j1[0] - d * 0.03, j1[1] - 0.01, j1[2] - 0.02], [j2[0], j2[1] + o * 0.3, j2[2]], BONE).tri([j1[0] - d * 0.03, j1[1] - 0.01, j1[2] - 0.02], [j1[0], j1[1] + 0.03, j1[2]], [j2[0], j2[1] + o * 0.3, j2[2]], BONE);
    }
  }
  s.quad([-0.05, 0.07, nose], [0.05, 0.07, nose], [0.04, 0.15, nose - 0.02], [-0.04, 0.15, nose - 0.02], D).tri([-0.04, 0.15, nose - 0.02], [0.04, 0.15, nose - 0.02], [0, 0.18, nose - 0.02], D);
  mark(0);
  // Three-sided limbs: thigh, shin and claw
  const limb = (a: number[], b: number[], w0: number, w1: number, v: number, c: number) => {
    const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = new THREE.Vector3(0, 0, 1).cross(dir).normalize(), t = dir.clone().cross(u);
    const p = (o: number[], w: number, k: number) => { const g = (k / 3) * 6.283; return [o[0] + (u.x * Math.cos(g) + t.x * Math.sin(g)) * w, o[1] + (u.y * Math.cos(g) + t.y * Math.sin(g)) * w, o[2] + (u.z * Math.cos(g) + t.z * Math.sin(g)) * w]; };
    for (let k = 0; k < 3; k++) s.quad(p(a, w0, k), p(a, w0, k + 1), p(b, w1, k + 1), p(b, w1, k), k ? c : M);
    mark(v);
  };
  let n = 0;
  for (const d of [-1, 1])
    for (const z of [-0.2, 0.0, 0.17]) {
      const v = n++ % 2 ? 1 : -1, hip = [d * 0.13, 0.15, z], knee = [d * 0.31, 0.34, z * 1.6 + 0.02], shin = [d * 0.42, 0.13, z * 2.0 + 0.05], foot = [d * 0.45, 0, z * 2.1 + 0.09];
      limb(hip, knee, 0.03, 0.034, 0, P);
      limb(knee, shin, 0.034, 0.02, v, D);
      limb(shin, foot, 0.02, 0.003, v, BONE);
      s.tri([knee[0] - 0.015, knee[1], knee[2]], [knee[0] + 0.015, knee[1], knee[2]], [knee[0] + d * 0.03, knee[1] + 0.11, knee[2] - 0.05], D);
      mark(0);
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
  uniforms = { ...env, ...detail, uWalk: { value: 0 }, uScale: { value: 1 } };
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
        varying vec3 vBase, vHot, vW, vN, vO, vON; varying float vD, vGlow; flat varying vec2 vTurn;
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
          vBase = base; vHot = hot; vW = w; vN = nn; vO = p; vON = normal; vGlow = glow; vTurn = vec2(c, n);
          vec4 m = viewMatrix * vec4(w, 1.0);
          vD = -m.z;
          gl_Position = projectionMatrix * m;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        ${LIT}
        uniform float uFine;
        varying vec3 vBase, vHot, vW, vN, vO, vON; varying float vD, vGlow; flat varying vec2 vTurn;
        void main() {
          vec3 n = normalize(vN), eye = normalize(cameraPosition - vW), base = vBase;
          float body = 1.0 - min(vGlow, 1.0), rough = 0.4;
          if (uFine > 0.5) {
            // Scales follow the body as it turns.
            vec3 own = normalize(vON), bent = own;
            vec2 t = skin(9.0, 2.2, 1.1 * (1.0 - uFlat), vO, own, bent);
            n = normalize(mat3(vTurn.x, 0.0, -vTurn.y, 0.0, 1.0, 0.0, vTurn.y, 0.0, vTurn.x) * bent);
            base *= mix(t.x * 1.25, 1.0, uFlat);
            rough = 0.2 + t.y * 0.6;
          }
          if (!gl_FrontFacing) n = -n;
          float shade = cloudShade(vW.xz), sun = max(0.0, dot(n, uSunDir)), low = smoothstep(0.0, 0.3, vO.y) * 0.65 + 0.35;
          vec3 lamp = lampLight(vec3(vW.x, 0.1, vW.z));
          vec3 c = base * (uSkyCol * (0.7 + 0.3 * n.y) * low + uSunCol * step3(sun * shade) + lamp * (0.8 + 0.4 * n.y));
          float fres = 0.05 + 0.95 * pow(1.0 - max(dot(n, eye), 0.0), 5.0);
          if (uFine > 0.5) {
            float hit = max(dot(n, normalize(eye + uSunDir)), 0.0), tight = mix(120.0, 14.0, rough);
            vec3 shine = skyAt(reflect(-eye, n), rough) * low * 0.9 + lamp * 0.8;
            shine += uSunCol * pow(hit, tight) * tight * 0.12 * sun * shade;
            c += shine * fres * (1.0 - rough * 0.5) * body * (1.0 - uBands);
          }
          c += pow(1.0 - abs(dot(n, eye)), 3.0) * (uSkyCol * 0.55 + uSunCol * 0.08 + vHot * 0.13) * body;
          c += vHot * vGlow * (0.7 + uNight * 2.6) * (0.75 + 0.25 * sin(uTime * 5.0 + vO.z * 3.0));
          gl_FragColor = vec4(withFog(c, vD), 1.0);
        }`,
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
  update(alpha: number, dt: number, scale: number, visible: boolean, eye: { x: number; z: number; span: number }) {
    const { sim } = this, n = sim.count;
    this.mesh.visible = this.shadow.visible = visible && n > 0;
    if (!this.mesh.visible) return;
    this.uniforms.uScale.value = scale;
    const w = this.where.array as Float32Array, l = this.look.array as Float32Array, k = Math.min(1, dt * 9), reach = eye.span * 1.5 + 8;
    let m = 0;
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
      const x = sim.px[i] + (sim.cx[i] - sim.px[i]) * alpha, z = sim.pz[i] + (sim.cz[i] - sim.pz[i]) * alpha;
      // Out of sight costs nothing.
      if (Math.abs(x - eye.x) > reach || Math.abs(z - eye.z) > reach) continue;
      w[m * 4] = x;
      w[m * 4 + 1] = this.lift[i] * 0.78 + 0.01;
      w[m * 4 + 2] = z;
      w[m * 4 + 3] = this.yaw[i];
      l[m * 2] = (sim.cid[i] * 0.618034) % 1;
      l[m * 2 + 1] = sim.breed[i];
      m++;
    }
    this.where.clearUpdateRanges();
    this.where.addUpdateRange(0, m * 4);
    this.look.clearUpdateRanges();
    this.look.addUpdateRange(0, m * 2);
    this.where.needsUpdate = this.look.needsUpdate = true;
    this.geo.instanceCount = this.blob.instanceCount = m;
  }
}
