import * as THREE from 'three';
import { Breed, MAX_CREATURES } from '../sim/config';
import type { Sim } from '../sim/sim';
import { GLSL, LIT, detail, env } from './env';
import { Shape, release } from './geometry';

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
  const D = 0x2a1830, M = 0x5a2450, P = 0x8a3a6e, H = 0xff3d7a, BONE = 0xc9a98c;
  // The same outline as the detailed one, in broad strokes, so the change from one to the other is hard to spot.
  const ribs = [[-0.6, 0.02, 0.28], [-0.36, 0.13, 0.25], [-0.12, 0.21, 0.37], [0.09, 0.17, 0.34], [0.24, 0.11, 0.24], [0.43, 0.045, 0.15]];
  const arch = (k: number, [z, w, h]: number[]) => [[-w, 0.08, z], [-w * 0.7, h * 0.78, z], [0, h, z], [w * 0.7, h * 0.78, z], [w, 0.08, z]][k];
  for (let i = 0; i < ribs.length - 1; i++)
    for (let k = 0; k < 4; k++) s.quad(arch(k, ribs[i + 1]), arch(k + 1, ribs[i + 1]), arch(k + 1, ribs[i]), arch(k, ribs[i]), k === 0 || k === 3 ? D : (i + k) % 2 ? M : P);
  for (const d of [-1, 1]) {
    s.quad([d * 0.05, 0.14, 0.41], [d * 0.1, 0.155, 0.28], [d * 0.092, 0.195, 0.27], [d * 0.042, 0.18, 0.39], H, 2);
    s.tri([d * 0.05, 0.11, 0.38], [d * 0.08, 0.06, 0.4], [d * 0.06, 0.06, 0.58], D);
    for (const z of [-0.24, 0.0]) s.tri([d * 0.1, 0.27, z - 0.05], [d * 0.1, 0.27, z + 0.06], [d * 0.17, 0.44, z - 0.12], P);
  }
  for (const z of [-0.26, -0.08, 0.08]) s.tri([0, 0.32, z - 0.05], [0, 0.32, z + 0.06], [0, 0.53, z - 0.12], M);
  mark(0);
  // The material shows both sides, so each limb is a single blade.
  let n = 0;
  for (const d of [-1, 1])
    for (const z of [-0.2, 0.0, 0.17]) {
      const v = n++ % 2 ? 1 : -1, o = 0.034, hip = [d * 0.13, 0.15, z], knee = [d * 0.31, 0.36, z * 1.6 + 0.02], foot = [d * 0.45, 0, z * 2.1 + 0.09];
      s.quad([hip[0], hip[1], hip[2] - o], [hip[0], hip[1], hip[2] + o], [knee[0], knee[1], knee[2] + o], [knee[0], knee[1], knee[2] - o], P);
      mark(0);
      s.quad([knee[0], knee[1], knee[2] - o], [knee[0], knee[1], knee[2] + o], [foot[0] * 0.95, 0.12, foot[2] + 0.016], [foot[0] * 0.95, 0.12, foot[2] - 0.016], D);
      s.tri([foot[0] * 0.95, 0.12, foot[2] - 0.016], [foot[0] * 0.95, 0.12, foot[2] + 0.016], foot, BONE);
      mark(v);
    }
  const g = s.build();
  g.setAttribute('leg', new THREE.Float32BufferAttribute(legs, 1));
  return g;
}

/** Two pairs of ragged wings, for the creatures that fly. A `leg` of 2 tells the shader to beat them. */
function wings(): THREE.BufferGeometry {
  const s = new Shape(), V = 0xb9a3d6, D = 0x5b3f78, H = 0xd9a6ff;
  for (const d of [-1, 1]) {
    const root = [d * 0.06, 0.3, 0.12], back = [d * 0.06, 0.3, -0.12], elbow = [d * 0.55, 0.42, 0.3], tip = [d * 1.15, 0.36, -0.02], notch = [d * 0.7, 0.34, -0.16], heel = [d * 0.42, 0.32, -0.34];
    s.tri(root, elbow, notch, V).tri(elbow, tip, notch, V).tri(root, notch, heel, V).tri(root, heel, back, D);
    // Veins along the leading edge
    s.quad(root, elbow, [elbow[0], elbow[1] + 0.01, elbow[2] - 0.035], [root[0], root[1] + 0.01, root[2] - 0.05], D).quad(elbow, tip, tip, [elbow[0], elbow[1] + 0.01, elbow[2] - 0.035], H, 0.5);
    s.tri([d * 0.05, 0.28, -0.14], [d * 0.6, 0.3, -0.42], [d * 0.24, 0.27, -0.52], V);
  }
  const g = s.build();
  g.setAttribute('leg', new THREE.Float32BufferAttribute(new Array(g.getAttribute('position').count).fill(2), 1));
  return g;
}

/** The closest this many creatures get the detailed model, and keep it until they fall behind the second number. */
const NEAR = 660, NEAR_KEEP = 800, NEAR_MOST = 1000;
const BINS = 128;
/** How high the winged fly, in wall heights. */
const ALOFT = 2.2;

/** One model drawn many times over, with a shadow under each. */
class Crowd {
  geo = new THREE.InstancedBufferGeometry();
  private blob = new THREE.InstancedBufferGeometry();
  private where: THREE.InstancedBufferAttribute; // x, y, z, heading
  private look: THREE.InstancedBufferAttribute; // phase, breed
  body: THREE.Mesh;
  shadow: THREE.Mesh;
  at: Float32Array;
  kind: Float32Array;
  n = 0;

  constructor(most: number, model: THREE.BufferGeometry, mat: THREE.Material, dark: THREE.Material) {
    this.at = new Float32Array(most * 4);
    this.kind = new Float32Array(most * 2);
    this.where = new THREE.InstancedBufferAttribute(this.at, 4);
    this.look = new THREE.InstancedBufferAttribute(this.kind, 2);
    for (const k of ['position', 'normal', 'color', 'glow', 'leg']) this.geo.setAttribute(k, model.getAttribute(k));
    this.blob.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1], 3));
    this.blob.setIndex([0, 1, 2, 0, 2, 3]);
    for (const g of [this.geo, this.blob]) g.setAttribute('where', this.where).setAttribute('look', this.look);
    for (const a of [this.where, this.look]) a.setUsage(THREE.DynamicDrawUsage);
    this.body = new THREE.Mesh(this.geo, mat);
    this.shadow = new THREE.Mesh(this.blob, dark);
    this.shadow.renderOrder = 3;
    this.body.frustumCulled = this.shadow.frustumCulled = false;
  }

  finish() {
    this.body.visible = this.shadow.visible = this.n > 0;
    if (!this.n) return;
    for (const a of [this.where, this.look]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
    this.geo.instanceCount = this.blob.instanceCount = this.n;
  }
}

export class HordeView {
  group = new THREE.Group();
  private near: Crowd;
  private far: Crowd;
  private wings: Crowd;
  private yaw = new Float32Array(MAX_CREATURES);
  private ids = new Int32Array(MAX_CREATURES);
  private lift = new Float32Array(MAX_CREATURES);
  /** Who is drawn in detail, how far each one is from the camera (-1 when out of view), and where detail ends. */
  private fine = new Uint8Array(MAX_CREATURES);
  private away = new Float32Array(MAX_CREATURES);
  private bins = new Uint16Array(BINS);
  private edge = 0;
  uniforms = { ...env, ...detail, uWalk: { value: 0 }, uScale: { value: 1 } };

  constructor(private sim: Sim) {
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
          float wing = step(1.5, leg), step1 = leg * (1.0 - wing);
          p.y += max(0.0, sin(ph) * step1) * 0.09;
          p.z += cos(ph) * step1 * 0.07;
          p.y += abs(sin(ph * 0.5)) * 0.03 * (1.0 - abs(step1)) * (1.0 - wing);
          p.y += wing * abs(p.x) * (0.1 + 0.75 * sin(uWalk * 21.0 + look.x * 40.0));
          // Climbers are longer and leaner, and pale enough to pick out in a crowd.
          // Shellbacks are humped, runners slim, and breakers tower over everything.
          float climber = step(0.5, look.y) * step(look.y, 1.5), shelled = step(1.5, look.y) * step(look.y, 2.5);
          float runner = step(2.5, look.y) * step(look.y, 3.5), breaker = step(3.5, look.y) * step(look.y, 4.5);
          // Grounded ones hug the floor under broad plates of green copper.
          float copper = step(4.5, look.y) * step(look.y, 5.5);
          // Winged ones are slight, spitters carry a raised sac, menders are pale and round, and carriers drag a huge swollen belly.
          float flyer = step(5.5, look.y) * step(look.y, 6.5), spitter = step(6.5, look.y) * step(look.y, 7.5), mender = step(7.5, look.y) * step(look.y, 8.5), carrier = step(8.5, look.y);
          float rear = (1.0 - smoothstep(-0.25, 0.1, position.z)) * (1.0 - abs(step1));
          p.xz *= 1.0 + climber * vec2(0.2, 0.12) + shelled * vec2(0.34, 0.05) + runner * vec2(-0.34, 0.3) + copper * vec2(0.42, 0.16) - flyer * vec2(0.25, 0.0) * (1.0 - wing) + mender * vec2(0.3, -0.05) + rear * (spitter * vec2(0.35, 0.1) + carrier * vec2(1.0, 0.3));
          p.y *= 1.0 + shelled * 0.6 + breaker * 0.25 - copper * 0.32 + climber * 0.18 + mender * 0.35 + rear * (spitter * 0.8 + carrier * 0.9);
          float s = uScale * (0.85 + look.x * 0.4) * (1.0 + breaker * 2.4 / max(1.0, uScale * 0.7) - runner * 0.12 + copper * 0.16 + carrier * 1.5 / max(1.0, uScale * 0.7) + mender * 0.15);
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
          base = mix(base, color * 0.35 + vec3(0.04, 0.16, 0.12), copper * body);
          base = mix(base, color * 0.5 + vec3(0.3, 0.24, 0.42), flyer * body);
          base = mix(base, color * 0.5 + vec3(0.22, 0.34, 0.02), spitter * body);
          base = mix(base, color * 0.4 + vec3(0.62, 0.5, 0.52), mender * body);
          base = mix(base, mix(color * 0.7, vec3(0.62, 0.24, 0.05), rear * smoothstep(0.1, 0.3, position.y)), carrier * body);
          // From play distance a crowd is only backs, so each kind wears its own colour there, paler or darker
          // than its neighbours as well as a different hue.
          vec3 mark = vec3(0.5, 0.05, 0.3) + climber * vec3(0.42, 0.46, 0.04) + shelled * vec3(-0.36, 0.2, 0.34) + runner * vec3(0.48, 0.08, -0.28) + breaker * vec3(0.14, 0.0, 0.0) + copper * vec3(-0.32, 0.8, 0.22) + flyer * vec3(0.12, 0.3, 0.6) + spitter * vec3(0.08, 0.75, -0.26) + mender * vec3(0.5, 0.85, 0.65) + carrier * vec3(0.2, 0.2, -0.24);
          base = mix(base, mark * (0.55 + 0.9 * smoothstep(0.12, 0.42, position.y)), body * (0.22 + 0.45 * smoothstep(1.08, 1.7, uScale)) * smoothstep(0.08, 0.3, position.y));
          base = tone(base);
          vec3 hot = mix(mix(mix(vec3(1.0, 0.09, 0.3), vec3(1.0, 0.55, 0.08), climber), vec3(0.15, 0.7, 1.0), shelled), vec3(1.0, 0.25, 0.03), runner);
          hot = mix(hot, vec3(0.15, 1.0, 0.5), copper);
          hot = mix(mix(mix(mix(hot, vec3(0.7, 0.4, 1.0), flyer), vec3(0.6, 1.0, 0.05), spitter), vec3(1.0, 0.8, 0.85), mender), vec3(1.0, 0.45, 0.05) * 1.6, carrier);
          // A heap of them only reads if neighbours differ, so each has its own shade.
          base *= 0.68 + 0.64 * fract(look.x * 7.31);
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
          float shade = cloudShade(vW.xz), sun = max(0.0, dot(n, uSunDir)), low = smoothstep(0.04, 0.34, vO.y) * 0.84 + 0.16;
          low = mix(low, 1.0, uBands * 0.6);
          vec3 lamp = lampLight(vec3(vW.x, 0.1, vW.z));
          // Under a searchlight or a blast they should brighten, not bleach.
          lamp /= 1.0 + dot(lamp, vec3(0.45));
          // Bellies and legs stay dark whatever shines on the crowd, which cuts every back out from the one behind.
          vec3 c = base * low * (uSkyCol * (0.7 + 0.3 * n.y) + uSunCol * step3(sun * shade) + lamp * (0.6 + 0.6 * n.y));
          float fres = 0.05 + 0.95 * pow(1.0 - max(dot(n, eye), 0.0), 5.0);
          if (uFine > 0.5) {
            float hit = max(dot(n, normalize(eye + uSunDir)), 0.0), tight = mix(120.0, 14.0, rough);
            vec3 shine = skyAt(reflect(-eye, n), rough) * low * 0.9 + lamp * 0.8;
            shine += uSunCol * pow(hit, tight) * tight * 0.12 * sun * shade;
            c += shine * fres * (1.0 - rough * 0.5) * body * (1.0 - uBands);
          }
          c += pow(1.0 - abs(dot(n, eye)), 3.0) * (uSkyCol * 0.42 + uSunCol * 0.08 + vHot * 0.13) * body * low;
          // Seams smoulder, eyes burn.
          c += vHot * vGlow * min(1.0, vGlow + 0.1) * (0.7 + uNight * 2.6) * (0.75 + 0.25 * sin(uTime * 5.0 + vO.z * 3.0));
          // Alpha above 1 marks a creature, so the comic style can go easy on its outlines there.
          gl_FragColor = vec4(withFog(c, vD), 1.5);
        }`,
    });

    // A soft dark patch under each one, which plants it on the ground.
    const dark = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: `attribute vec4 where; attribute vec2 look; uniform float uScale; varying vec2 vQ;
        void main() { vQ = position.xz; float s = uScale * 0.42 * (1.0 + step(3.5, look.y) * step(look.y, 4.5) * 2.2 + step(8.5, look.y) * 1.6); gl_Position = projectionMatrix * viewMatrix * vec4(where.x + position.x * s, 0.025 + step(0.1, where.y) * where.y * (1.0 - step(5.5, look.y) * step(look.y, 6.5)), where.z + position.z * s, 1.0); }`,
      fragmentShader: 'varying vec2 vQ; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 0.55 * smoothstep(1.0, 0.2, length(vQ))); }',
    });
    this.near = new Crowd(NEAR_MOST, creature(), mat, dark);
    this.far = new Crowd(MAX_CREATURES, farCreature(), mat, dark);
    this.wings = new Crowd(MAX_CREATURES / 2, wings(), mat, dark);
    this.group.add(this.near.body, this.near.shadow, this.far.body, this.far.shadow, this.wings.body);
  }

  dispose() { release(this.group); }

  /**
   * `alpha` is how far we are between the last two game steps. `rich` is the share of the detailed models
   * to use, 0 to 1, and the closest creatures get them. Below 0 nobody does, not even breakers.
   */
  update(alpha: number, dt: number, scale: number, visible: boolean, rich: number, eye: THREE.Vector3, walls: Float64Array) {
    const { sim, near, far, wings, away, fine, bins } = this, n = sim.count;
    this.group.visible = visible && n > 0;
    if (!this.group.visible) return;
    this.uniforms.uScale.value = scale;
    const k = Math.min(1, dt * 9), margin = 1 + scale * 0.5, TURN = Math.PI * 2;
    const ex = eye.x, ez = eye.z, up = eye.y * eye.y;
    let lo = Infinity, hi = 0, shown = 0;
    everyone: for (let i = 0; i < n; i++) {
      const x = sim.px[i] + (sim.cx[i] - sim.px[i]) * alpha, z = sim.pz[i] + (sim.cz[i] - sim.pz[i]) * alpha;
      // Out of sight costs nothing. Breakers are big enough to reach in from further off.
      const breed = sim.breed[i], m = breed === Breed.Breaker || breed === Breed.Carrier || breed === Breed.Winged ? margin + 2 : margin;
      for (let p = 0; p < 24; p += 4)
        if (walls[p] * x + walls[p + 1] * 0.5 + walls[p + 2] * z + walls[p + 3] < -m) { away[i] = -1; this.ids[i] = -1; continue everyone; }
      const want = Math.atan2(sim.vx[i], sim.vz[i]), up1 = breed === Breed.Winged ? ALOFT : sim.onWall[i];
      // Everyone's own idea of distance is a little off, so detail never ends in a clean line.
      const d = Math.sqrt((x - ex) * (x - ex) + up + (z - ez) * (z - ez)) * (0.94 + 0.12 * ((sim.cid[i] * 0.618034) % 1));
      if (this.ids[i] !== sim.cid[i]) {
        this.ids[i] = sim.cid[i];
        this.yaw[i] = want;
        this.lift[i] = up1;
        fine[i] = d < this.edge ? 1 : 0;
      } else {
        const turn = want - this.yaw[i];
        this.yaw[i] += (turn - TURN * Math.round(turn / TURN)) * k;
        this.lift[i] += (up1 - this.lift[i]) * k;
      }
      away[i] = d;
      shown++;
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }

    // Find the distances that leave the right numbers inside them.
    const per = BINS / (hi - lo + 0.001);
    const reach = (most: number) => {
      if (most <= 0) return 0;
      let sum = 0, b = 0;
      while (b < BINS && sum + bins[b] <= most) sum += bins[b++];
      return b < BINS ? lo + b / per : Infinity;
    };
    if (shown > NEAR * rich && rich > 0) {
      bins.fill(0);
      for (let i = 0; i < n; i++) if (away[i] >= 0) bins[((away[i] - lo) * per) | 0]++;
      this.edge = reach(NEAR * rich);
    } else this.edge = rich > 0 ? Infinity : 0;
    const edge = this.edge, keep = edge && edge < Infinity ? reach(NEAR_KEEP * rich) : edge;

    near.n = far.n = wings.n = 0;
    for (let i = 0; i < n; i++) {
      const d = away[i];
      if (d < 0) continue;
      // Once drawn one way, stay that way until well past the edge.
      if (fine[i] ? d >= keep : d < edge) fine[i] ^= 1;
      // Breakers and carriers are few, and far too big for the plain model to pass.
      if (sim.breed[i] === Breed.Breaker || sim.breed[i] === Breed.Carrier) fine[i] = rich < 0 ? 0 : 1;
      const c = fine[i] && near.n < NEAR_MOST ? near : far, o = c.n * 4, q = c.n++ * 2;
      c.at[o] = sim.px[i] + (sim.cx[i] - sim.px[i]) * alpha;
      c.at[o + 1] = this.lift[i] * 0.78 + 0.01;
      c.at[o + 2] = sim.pz[i] + (sim.cz[i] - sim.pz[i]) * alpha;
      c.at[o + 3] = this.yaw[i];
      c.kind[q] = (sim.cid[i] * 0.618034) % 1;
      c.kind[q + 1] = sim.breed[i];
      if (sim.breed[i] !== Breed.Winged || wings.n >= MAX_CREATURES / 2) continue;
      const w = wings.n++;
      for (let e = 0; e < 4; e++) wings.at[w * 4 + e] = c.at[o + e];
      wings.kind[w * 2] = c.kind[q];
      wings.kind[w * 2 + 1] = c.kind[q + 1];
    }
    near.finish();
    far.finish();
    wings.finish();
  }
}
