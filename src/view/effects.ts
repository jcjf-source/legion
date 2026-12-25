import * as THREE from 'three';
import { Breed, KINDS, N, SQUAD, idx, sectorCentre } from '../sim/config';
import type { FlowField } from '../sim/flow';
import type { Sim, SimEvent } from '../sim/sim';
import { dress, env } from './env';
import type { LightField } from './lightfield';
import { Beams, Puffs, Stains } from './particles';
import { type Buildings, litMaterial } from './buildings';
import { hash01 } from '../sim/rng';
import { release } from './geometry';

/** Splash colour by breed. */
const GOO = [[0.32, 0.02, 0.16], [0.36, 0.24, 0.05], [0.08, 0.16, 0.24], [0.42, 0.1, 0.02], [0.4, 0.02, 0.12], [0.05, 0.26, 0.17], [0.24, 0.12, 0.34], [0.22, 0.34, 0.02], [0.42, 0.3, 0.3], [0.45, 0.16, 0.02]];
const FIRE = [1, 0.42, 0.12], VOLT = [0.35, 0.75, 1], ACID = [0.55, 1, 0.1];
/** How high the winged fly, for aiming at them. */
const ALOFT = 1.9;
const CHUNKS = 160, RUINS = 140, WALKERS = 90, BIRDS = 14;
/** Seconds a ruin stays before it is cleared away. */
const RUIN_LIFE = 50;
const CLOTHES = [0xb8483a, 0x2f6f8f, 0xe0b04a, 0xe9e2d2, 0x4c7a4a, 0x6a4a7a, 0x39434c].map((c) => new THREE.Color(c));
const COAT = new THREE.Color(0x3f6fb0);
const PAINT = [0xf5f5f2, 0xc23b27, 0x1f6f78, 0xe0a030, 0x2f3b44, 0x9fb1b8, 0x3c6e47, 0x7c2f3e].map((c) => new THREE.Color(c));
/** Whether a spot is within `margin` tiles of the screen. */
type Sees = (x: number, z: number, margin: number) => boolean;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Everything that flashes, burns, smokes or drives past. All for show: none of it affects the game. */
export class Effects {
  group = new THREE.Group();
  /** How hard the camera should be shaking right now. */
  shake = 0;
  private fire = new Puffs(900, true);
  private smoke = new Puffs(600, false);
  private beams = new Beams(500);
  private stains = new Stains(600);
  private shells: THREE.InstancedMesh;
  private shellList: { x: number; z: number; tx: number; tz: number; t: number; time: number }[] = [];
  private flashes: { x: number; z: number; r: number; c: number[]; k: number; t: number; life: number }[] = [];
  private burns: { x: number; z: number; t: number; life: number; size: number }[] = [];
  private chunks: THREE.InstancedMesh;
  private chunkList: { p: THREE.Vector3; v: THREE.Vector3; spin: number; size: number; t: number; hot: boolean }[] = [];
  private cones: THREE.InstancedMesh;
  private cars: THREE.InstancedMesh;
  private carList: { from: number; to: number; k: number; field: FlowField }[] = [];
  private ruins: THREE.InstancedMesh[];
  private ruinList: { x: number; z: number; size: number; t: number; wall: boolean }[] = [];
  private ruinWait = 0;
  private walkers: THREE.InstancedMesh;
  private walkList: { from: number; to: number; k: number; side: number; pace: number }[] = [];
  private birds: THREE.InstancedMesh;
  private squad: THREE.InstancedMesh;
  private globs: { x: number; z: number; tx: number; tz: number; t: number; time: number }[] = [];
  private m = new THREE.Matrix4();
  private puffWait = 0;
  private clock = 0;

  constructor(private sim: Sim, buildings: Buildings, private lights: LightField, private sees: Sees) {
    this.shells = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.2, 0.7) }), 64);
    this.chunks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.6, 0.8), dress(new THREE.MeshStandardMaterial({ color: 0x5d5148 }), { key: 'chunk' }), CHUNKS);
    const solid = litMaterial(), copies = (name: 'car' | 'ruin' | 'rubble' | 'walker' | 'trooper', n: number, lit: number) => {
      const geo = buildings.model(name).clone();
      geo.setAttribute('lit', new THREE.InstancedBufferAttribute(new Float32Array(n).fill(lit), 1));
      return new THREE.InstancedMesh(geo, solid, n);
    };
    this.cars = copies('car', 160, 1);
    // Ruins are charred half through, which is what the tens in `lit` say.
    this.ruins = [copies('ruin', RUINS, 40), copies('rubble', RUINS, 20)];
    this.walkers = copies('walker', WALKERS, 1);
    this.walkers.setColorAt(0, CLOTHES[0]);
    this.squad = copies('trooper', SQUAD.most, 1);
    this.squad.setColorAt(0, CLOTHES[0]);
    for (const o of [...this.ruins, this.walkers, this.squad]) o.receiveShadow = true;
    // Gulls over the roofs: two wings each, flapped by the shader
    const wings = new THREE.BufferGeometry();
    wings.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.05, 0, 0, -0.035, 0.2, 0, -0.045, 0, 0, -0.035, 0, 0, 0.05, -0.2, 0, -0.045], 3));
    this.birds = new THREE.InstancedMesh(wings, new THREE.ShaderMaterial({
      uniforms: env, side: THREE.DoubleSide,
      vertexShader: 'uniform float uTime; void main() { vec3 p = position; float id = float(gl_InstanceID), beat = sin(uTime * 9.0 + id * 1.9) * smoothstep(-0.3, 0.4, sin(uTime * 0.7 + id)); p.y += abs(p.x) * (0.15 + beat * 0.45); gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(p, 1.0); }',
      fragmentShader: 'uniform vec3 uSunCol, uSkyCol; void main() { gl_FragColor = vec4(uSkyCol * 0.8 + uSunCol * 0.55, 1.0); }',
    }), BIRDS);
    // The shadow picture is only redrawn when the view moves, so a driving car would leave its shadow behind.
    this.cars.receiveShadow = true;
    this.cars.setColorAt(0, PAINT[0]);

    const beam = new THREE.CylinderGeometry(1, 0.05, 1, 20, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    this.cones = new THREE.InstancedMesh(beam, new THREE.ShaderMaterial({
      uniforms: env, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true, side: THREE.DoubleSide,
      vertexShader: `varying float vL; varying vec3 vN, vV;
        void main() { vL = position.z; vec4 w = instanceMatrix * vec4(position, 1.0); vN = normalize(mat3(instanceMatrix) * vec3(position.xy, 0.0)); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float uNight, uRain; varying float vL; varying vec3 vN, vV;
        void main() { float rim = pow(abs(dot(normalize(vN), vV)), 1.6); gl_FragColor = vec4(vec3(0.75, 0.88, 1.0) * rim * pow(1.0 - vL, 1.4) * 0.42 * uNight * (1.0 + uRain * 0.6), 0.0); }`,
    }), 120);
    this.cones.renderOrder = 6;
    for (const o of [this.shells, this.chunks, this.cones, this.cars, this.walkers, this.squad, this.birds, ...this.ruins]) { o.frustumCulled = false; o.count = 0; }
    this.group.add(this.stains.mesh, ...this.ruins, this.shells, this.chunks, this.cones, this.cars, this.walkers, this.squad, this.birds, this.smoke.mesh, this.fire.mesh, this.beams.mesh);
  }

  dispose() { release(this.group); }

  private flash(x: number, z: number, r: number, c: number[], k: number, life: number) {
    if (this.flashes.length > 260) this.flashes.shift();
    this.flashes.push({ x, z, r, c, k, t: 0, life });
  }

  /** Bits of ground or building thrown into the air. */
  private fling(x: number, z: number, n: number, power: number, y = 0.2) {
    for (let i = 0; i < n; i++) {
      if (this.chunkList.length >= CHUNKS) this.chunkList.shift();
      const a = rnd(0, 6.28), v = rnd(0.6, 2.6) * power;
      this.chunkList.push({ p: new THREE.Vector3(x, y + rnd(0, 0.4), z), v: new THREE.Vector3(Math.cos(a) * v, rnd(2.4, 5.2) * Math.sqrt(power), Math.sin(a) * v), spin: rnd(-9, 9), size: rnd(0.05, 0.13) * Math.sqrt(power), t: 0, hot: Math.random() < 0.3 });
    }
  }

  private tumble(dt: number) {
    this.chunkList = this.chunkList.filter((c) => (c.t += dt) < 5);
    const q = new THREE.Quaternion(), axis = new THREE.Vector3(0.6, 0.3, 0.74), s = new THREE.Vector3();
    this.chunkList.forEach((c, i) => {
      if (c.v.lengthSq() > 0) {
        c.v.y -= 11 * dt;
        c.p.addScaledVector(c.v, dt);
        if (c.hot && dt > 0 && c.t < 1.2) this.fire.add({ x: c.p.x, y: c.p.y, z: c.p.z, size: 0.09, life: 0.3, r: 3, g: 1.2, b: 0.3 });
        if (c.p.y < 0.04) {
          c.p.y = 0.04;
          if (c.v.y < -1.4) { c.v.y *= -0.3; c.v.x *= 0.5; c.v.z *= 0.5; } else c.v.set(0, 0, 0);
        }
      }
      const moving = c.v.lengthSq() > 0 ? c.t : 0;
      this.chunks.setMatrixAt(i, this.m.compose(c.p, q.setFromAxisAngle(axis, c.spin * (moving || 1)), s.setScalar(c.size * Math.min(1, (5 - c.t) * 2))));
    });
    this.chunks.count = this.chunkList.length;
    this.chunks.instanceMatrix.needsUpdate = true;
  }

  /** Patches of ground that keep burning for a few seconds after a hit. Rain puts them out sooner. */
  private smoulderGround(dt: number, puff: boolean) {
    this.burns = this.burns.filter((b) => (b.t += dt * (1 + env.uRain.value * 0.8)) < b.life);
    for (const b of this.burns) {
      const k = 1 - b.t / b.life;
      this.lights.add(b.x, b.z, b.size * 3, FIRE, k * (1.1 + Math.sin(this.clock * 19 + b.x * 7) * 0.25));
      if (!puff) continue;
      for (let i = 0; i < 2; i++) this.fire.add({ x: b.x + rnd(-1, 1) * b.size * 0.5, y: 0.05, z: b.z + rnd(-1, 1) * b.size * 0.5, vy: rnd(0.5, 1.2), size: rnd(0.12, 0.26) * (0.5 + k), life: rnd(0.3, 0.6), r: 4, g: 1.5, b: 0.4 });
      if (Math.random() < 0.35) this.smoke.add({ x: b.x, y: 0.4, z: b.z, vy: rnd(0.6, 1), vx: 0.35, vz: 0.15, size: 0.2, grow: 0.8, life: rnd(1.6, 3), r: 0.16, g: 0.14, b: 0.13, a: 0.42 });
      if (Math.random() < 0.5) this.fire.add({ x: b.x, y: 0.3, z: b.z, vy: rnd(0.7, 1.6), vx: rnd(0, 0.8), vz: rnd(-0.2, 0.5), size: 0.03, life: rnd(1.2, 2.6), r: 6, g: 2.4, b: 0.7 });
    }
  }

  /** A fireball: white flash, rolling flame, flung sparks, then smoke that hangs about. */
  private blast(x: number, z: number, size: number, y = 0.2) {
    this.fire.add({ x, y: y + 0.3, z, size: size * 1.05, life: 0.12, r: 7, g: 5, b: 2.8 });
    for (let i = 0; i < 7 + size * 3; i++) {
      const a = rnd(0, 6.28), v = rnd(0.4, 2.2) * size;
      this.fire.add({ x, y: y + rnd(0, 0.3), z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(0.8, 2.6) * Math.sqrt(size), size: size * rnd(0.16, 0.34), grow: size * 0.3, life: rnd(0.3, 0.75), r: 2.5, g: 0.95, b: 0.26, drag: 3.2 });
    }
    for (let i = 0; i < 8 + size * 4; i++) {
      const a = rnd(0, 6.28), v = rnd(2, 6) * Math.sqrt(size);
      this.fire.add({ x, y, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(2, 5.5), size: 0.05, life: rnd(0.4, 1), r: 8, g: 4, b: 1.4, weight: 9, drag: 0.8 });
    }
    for (let i = 0; i < 4 + size * 2; i++) {
      const a = rnd(0, 6.28), v = rnd(0.2, 1) * size;
      this.smoke.add({ x, y: y + 0.2, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(0.5, 1.4), size: size * 0.28, grow: size * 0.75, life: rnd(1.2, 2.6), r: 0.12, g: 0.105, b: 0.1, a: 0.55, drag: 1.4 });
    }
    // Dust ring racing outwards
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.28, v = 4.2 * size;
      this.smoke.add({ x, y: 0.1, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, size: 0.16 * size, grow: 0.4 * size, life: 0.7, r: 0.3, g: 0.24, b: 0.17, a: 0.34, drag: 5 });
    }
    this.flash(x, z, size * 3.6, FIRE, 3.6, 0.45);
    this.stains.add(x, z, size * 0.95, [0.035, 0.028, 0.025]);
  }

  /** `near` is false when zoomed out far enough that small effects would be invisible. */
  play(events: SimEvent[], near: boolean, eye: { x: number; z: number; span: number }) {
    const jolt = (x: number, z: number, k: number) => {
      this.shake = Math.min(1, this.shake + k * Math.max(0, 1 - Math.hypot(x - eye.x, z - eye.z) / (eye.span * 0.9 + 4)));
    };
    for (const e of events) {
      if (e.k === 'boom') {
        this.blast(e.x, e.z, e.big ? 2.1 : 1.25);
        this.fling(e.x, e.z, e.big ? 9 : 5, e.big ? 1.4 : 1);
        if (this.burns.length < 26) this.burns.push({ x: e.x, z: e.z, t: 0, life: rnd(2.5, 5), size: rnd(0.4, 0.75) });
        jolt(e.x, e.z, 0.22);
      } else if (e.k === 'burn') {
        for (let i = 0; i < 4; i++) { const a = rnd(0, 6.28), r = rnd(0, 1.2); if (this.burns.length < 60) this.burns.push({ x: e.x + Math.cos(a) * r, z: e.z + Math.sin(a) * r, t: 0, life: e.time, size: rnd(0.7, 1) }); }
      } else if (e.k === 'spit') {
        if (this.globs.length < 120) this.globs.push({ ...e, t: 0, time: 0.45 });
      } else if (e.k === 'mend') {
        this.flash(e.x, e.z, 2.6, [1, 0.6, 0.7], 1.1, 0.5);
        if (near) for (let i = 0; i < 7; i++) { const a = rnd(0, 6.28), r = rnd(0.4, 2.2); this.fire.add({ x: e.x + Math.cos(a) * r, y: 0.25, z: e.z + Math.sin(a) * r, vy: rnd(0.5, 1), size: 0.07, life: rnd(0.5, 0.9), r: 3.4, g: 1.9, b: 2.2 }); }
      } else if (e.k === 'rifle') {
        const y = e.air ? ALOFT : 0.25;
        this.beams.add([e.x, 0.42, e.z, e.tx, y, e.tz], [3, 2, 0.9], near ? 0.03 : 0.1, 0.06);
        if (near) this.fire.add({ x: e.x + (e.tx - e.x) * 0.15, y: 0.42, z: e.z + (e.tz - e.z) * 0.15, size: 0.13, life: 0.05, r: 7, g: 5, b: 2 });
      } else if (e.k === 'fall') {
        this.stains.add(e.x, e.z, 0.3, [0.2, 0.03, 0.03]);
      } else if (e.k === 'shell') {
        this.shellList.push({ ...e, t: 0 });
        this.fire.add({ x: e.x, y: 0.9, z: e.z, size: 0.55, life: 0.16, r: 7, g: 4, b: 1.6 });
        for (let i = 0; i < 4; i++) this.smoke.add({ x: e.x, y: 0.8, z: e.z, vx: rnd(-0.6, 0.6), vz: rnd(-0.6, 0.6), vy: rnd(0.6, 1.8), size: 0.16, grow: 0.5, life: rnd(0.7, 1.4), r: 0.55, g: 0.52, b: 0.5, a: 0.45, drag: 2 });
        this.flash(e.x, e.z, 3, FIRE, 2.6, 0.2);
      } else if (e.k === 'lost') {
        const c = e.size / 2, wall = e.kind === 'wall' || e.kind === 'gate';
        this.blast(e.x + c, e.z + c, e.size > 1 ? 2.6 : wall ? 0.7 : 1.4, 0.4);
        for (let i = 0; i < (e.size > 1 ? 14 : 6); i++) this.smoke.add({ x: e.x + rnd(0, e.size), y: rnd(0.1, 0.8), z: e.z + rnd(0, e.size), vy: rnd(0.2, 0.8), vx: rnd(-0.4, 0.4), vz: rnd(-0.4, 0.4), size: 0.35 * c + 0.2, grow: 1.1, life: rnd(2, 4.5), r: 0.17, g: 0.15, b: 0.14, a: 0.55, drag: 0.8 });
        if (this.ruinList.length >= RUINS) this.ruinList.shift();
        this.ruinList.push({ x: e.x + c, z: e.z + c, size: e.size, t: 0, wall });
        this.ruinWait = 0;
        this.fling(e.x + c, e.z + c, wall ? 5 : 8 * e.size, e.size > 1 ? 1.5 : 1, 0.4);
        if (!wall && this.burns.length < 30) this.burns.push({ x: e.x + c, z: e.z + c, t: 0, life: rnd(6, 11), size: 0.6 * e.size });
        jolt(e.x, e.z, KINDS[e.kind].size > 1 ? 0.8 : 0.12);
      } else if (e.k === 'shot') {
        const d = Math.hypot(e.tx - e.x, e.tz - e.z) || 1, ux = (e.tx - e.x) / d, uz = (e.tz - e.z) / d, side = Math.random() < 0.5 ? 0.09 : -0.09;
        const mx = e.x + ux * 0.75 - uz * side, mz = e.z + uz * 0.75 + ux * side;
        const ty = e.air ? ALOFT : 0.2;
        this.flash(mx, mz, e.form === 2 ? 3 : 1.9, FIRE, e.form === 2 ? 3 : 1.7, 0.09);
        if (e.form === 1) for (let i = 0; i < 2; i++) this.fire.add({ x: e.tx + rnd(-0.9, 0.9), y: ty + rnd(-0.1, 0.4), z: e.tz + rnd(-0.9, 0.9), size: rnd(0.25, 0.5), life: 0.13, r: 5, g: 3, b: 1.2 });
        if (e.form === 1 && e.air && near && Math.random() < 0.5) this.smoke.add({ x: e.tx, y: ty + 0.2, z: e.tz, size: 0.2, grow: 0.5, life: 1.1, r: 0.1, g: 0.1, b: 0.1, a: 0.5 });
        if (e.form === 2) { this.beams.add([mx, 1.4, mz, e.tx, ty, e.tz], [4, 3, 2], near ? 0.05 : 0.16, 0.16); this.fire.add({ x: e.tx, y: ty, z: e.tz, size: 0.6, life: 0.12, r: 6, g: 4, b: 2 }); }
        if (!near) { this.beams.add([mx, 1.4, mz, e.tx, ty, e.tz], [2.2, 1.2, 0.4], 0.16, 0.07); continue; }
        // A short streak somewhere along the path reads as a bullet; a full line reads as a laser.
        const k = rnd(0.15, 0.6), at = (q: number) => [mx + (e.tx - mx) * q, 1.4 + (ty - 1.4) * q, mz + (e.tz - mz) * q];
        this.beams.add([...at(k), ...at(Math.min(1, k + 0.38))], [5, 2.6, 0.8], 0.045, 0.07);
        this.fire.add({ x: mx, y: 1.4, z: mz, size: rnd(0.16, 0.3), life: 0.06, r: 8, g: 5, b: 2 });
        this.fire.add({ x: e.tx, y: ty, z: e.tz, vy: 2, vx: rnd(-1.5, 1.5), vz: rnd(-1.5, 1.5), size: 0.04, life: 0.25, r: 7, g: 4, b: 1.5, weight: 7 });
      } else if (e.k === 'die') {
        const c = GOO[e.breed] ?? GOO[0], big = e.breed === Breed.Breaker || e.breed === Breed.Carrier, y = e.breed === Breed.Winged ? ALOFT : 0.2;
        if (big || Math.random() < 0.55) this.stains.add(e.x + rnd(-0.1, 0.1), e.z + rnd(-0.1, 0.1), big ? 1.9 : rnd(0.2, 0.42), c);
        if (big) { this.blast(e.x, e.z, 1.9, 0.6); jolt(e.x, e.z, 0.4); }
        if (!near) continue;
        for (let i = 0; i < (big ? 26 : 3); i++) this.smoke.add({ x: e.x, y, z: e.z, vx: rnd(-1.6, 1.6), vz: rnd(-1.6, 1.6), vy: rnd(0.8, 2.6), size: big ? 0.14 : 0.055, life: rnd(0.35, 0.8), r: c[0] * 2.5, g: c[1] * 2.5, b: c[2] * 2.5, a: 1.6, weight: 7 });
      } else if (e.k === 'arc') {
        const [x, z] = e.pts;
        const tint = e.form === 1 ? [2.2, 1.6, 5.4] : e.form === 2 ? [0.9, 4.2, 2.8] : [1.1, 2.6, 5];
        this.flash(x, z, 4, VOLT, 3, 0.18);
        for (let k = 2; k < e.pts.length; k += 2) {
          const tx = e.pts[k], tz = e.pts[k + 1], steps = 5, ty = e.air?.[k / 2 - 1] ? ALOFT : 0.2;
          let p = [x, 1.68, z];
          for (let i = 1; i <= steps; i++) {
            const f = i / steps, j = i < steps ? 0.42 : 0;
            const q = [x + (tx - x) * f + rnd(-j, j), 1.68 + (ty - 1.68) * f + rnd(-j, j) * 0.7, z + (tz - z) * f + rnd(-j, j)];
            this.beams.add([...p, ...q], tint, near ? 0.06 : 0.16, 0.2);
            p = q;
          }
          this.flash(tx, tz, 1.6, VOLT, 1.6, 0.16);
          this.fire.add({ x: tx, y: ty + 0.05, z: tz, size: 0.32, life: 0.14, r: 1.4, g: 3.4, b: 6 });
        }
      }
    }
    if (this.shellList.length > 64) this.shellList.splice(0, this.shellList.length - 64);
  }

  /** `dt` is game time, so effects slow down and freeze along with the battle. */
  /** `life` is the share of people and birds to show, and `still` leaves out the birds for those who asked for calm. */
  update(dt: number, near: boolean, eye: { x: number; z: number; span: number }, life: number, still = false, alpha = 1) {
    this.clock += dt;
    this.march(alpha);
    this.lob(dt);
    this.shake *= Math.exp(-dt * 5);
    this.shellList = this.shellList.filter((s) => (s.t += dt) < s.time);
    this.shellList.forEach((s, i) => {
      const k = s.t / s.time, x = s.x + (s.tx - s.x) * k, z = s.z + (s.tz - s.z) * k, y = 0.8 + Math.sin(k * Math.PI) * 5 - k * 0.6;
      this.shells.setMatrixAt(i, this.m.makeTranslation(x, y, z));
      if (dt > 0) for (let j = 0; j < 3; j++) {
        const q = Math.max(0, k - (j * dt) / s.time / 3);
        this.fire.add({ x: s.x + (s.tx - s.x) * q, y: 0.8 + Math.sin(q * Math.PI) * 5 - q * 0.6, z: s.z + (s.tz - s.z) * q, size: 0.13, life: 0.3, r: 2.4, g: 1, b: 0.3 });
      }
      this.lights.add(x, z, 2, FIRE, 0.7);
    });
    this.shells.count = this.shellList.length;
    this.shells.instanceMatrix.needsUpdate = true;

    this.smoulder(dt, eye, life);
    this.tumble(dt);
    this.searchlights(eye);
    this.flashes = this.flashes.filter((f) => (f.t += dt) < f.life || dt === 0);
    for (const f of this.flashes) this.lights.add(f.x, f.z, f.r, f.c, f.k * (1 - f.t / f.life));
    this.fire.update(dt);
    this.smoke.update(dt);
    this.beams.update(dt);
    this.stains.update(dt);
    this.drive(dt, near);
    this.decay(dt);
    this.stroll(dt, eye.span < 32 ? life : 0, eye);
    this.wheel(!still && eye.span > 11 && eye.span < 48 ? life : 0);
  }

  /** The militia, where the rules have them. */
  private march(alpha: number) {
    const { troops } = this.sim;
    let n = 0;
    for (const t of troops) {
      const x = t.px + (t.x - t.px) * alpha, z = t.pz + (t.z - t.pz) * alpha, moving = Math.hypot(t.x - t.px, t.z - t.pz) > 0.005;
      if (n >= SQUAD.most || !this.sees(x, z, 0.6)) continue;
      this.squad.setMatrixAt(n, this.m.compose(this.spot.set(x, 0.02 + (moving ? Math.abs(Math.sin(this.clock * 11 + n)) * 0.04 : 0), z), this.turn.setFromEuler(this.tilt.set(0, t.aim, 0)), this.size.setScalar(1.15)));
      this.squad.setColorAt(n++, COAT);
    }
    this.squad.count = n;
    this.squad.visible = n > 0;
    if (n) this.squad.instanceMatrix.needsUpdate = this.squad.instanceColor!.needsUpdate = true;
  }

  /** Acid on its way from spitters to buildings. */
  private lob(dt: number) {
    this.globs = this.globs.filter((g) => {
      const was = g.t;
      g.t += dt;
      const k = Math.min(1, g.t / g.time);
      if (dt > 0) this.fire.add({ x: g.x + (g.tx - g.x) * k, y: 0.4 + Math.sin(k * Math.PI) * 1.4 + k * 0.3, z: g.z + (g.tz - g.z) * k, size: 0.2, life: 0.18, r: 1.6, g: 3.2, b: 0.2 });
      if (g.t < g.time) return true;
      if (was < g.time) {
        this.flash(g.tx, g.tz, 1.8, ACID, 1.4, 0.3);
        for (let i = 0; i < 5; i++) this.fire.add({ x: g.tx, y: 0.7, z: g.tz, vx: rnd(-1.5, 1.5), vz: rnd(-1.5, 1.5), vy: rnd(0.8, 2), size: 0.1, life: 0.45, r: 1.3, g: 2.6, b: 0.2, weight: 7 });
      }
      return false;
    });
  }

  /** Keeps ruins where things fell, until they sink away or something is built on them. */
  private decay(dt: number) {
    for (const r of this.ruinList) r.t += dt;
    if (!this.ruinList.length && !this.ruins[0].visible && !this.ruins[1].visible) return;
    const sinking = this.ruinList.some((r) => r.t > RUIN_LIFE - 3);
    if ((this.ruinWait -= dt) > 0 && !sinking) return;
    this.ruinWait = 0.5;
    const { sim } = this;
    this.ruinList = this.ruinList.filter((r) => { const i = idx(r.x | 0, r.z | 0); return r.t < RUIN_LIFE && !sim.at[i] && !sim.road[i]; });
    const n = [0, 0];
    for (const r of this.ruinList) {
      const k = +r.wall, turn = (Math.floor(hash01(r.x * 31 + r.z * 7) * 4) * Math.PI) / 2, sink = Math.max(0, r.t - RUIN_LIFE + 3) / 3;
      this.ruins[k].setMatrixAt(n[k]++, this.m.compose(this.spot.set(r.x, 0.01 - sink * 0.6 * r.size, r.z), this.turn.setFromEuler(this.tilt.set(0, r.wall ? turn / 3 : turn, 0, 'YXZ')), this.size.setScalar(r.size)));
    }
    this.ruins.forEach((o, k) => { o.count = n[k]; o.visible = n[k] > 0; o.instanceMatrix.needsUpdate = true; });
  }

  /** People on the pavements of streets with something built beside them. Everyone is indoors during a siege. */
  private stroll(dt: number, share: number, eye: { x: number; z: number; span: number }) {
    const { sim } = this, want = sim.attacking ? 0 : Math.min(WALKERS * share, sim.people / 7) | 0, reach = eye.span * 0.75 + 3;
    this.walkers.visible = want > 0;
    if (!want) { this.walkList.length = 0; return; }
    const next = (from: number, was: number) => {
      const x = from % N, z = (from - x) / N, ways = [x > 0 ? from - 1 : -1, x < N - 1 ? from + 1 : -1, z > 0 ? from - N : -1, z < N - 1 ? from + N : -1].filter((t) => t >= 0 && sim.road[t] && t !== was);
      return ways.length ? ways[(Math.random() * ways.length) | 0] : was;
    };
    for (let tries = 0; this.walkList.length < want && tries < 30; tries++) {
      const x = Math.floor(eye.x + rnd(-reach, reach)), z = Math.floor(eye.z + rnd(-reach, reach));
      if (x < 1 || z < 1 || x >= N - 1 || z >= N - 1) continue;
      const i = idx(x, z);
      if (!sim.road[i] || !(sim.at[i + 1] || sim.at[i - 1] || sim.at[i + N] || sim.at[i - N])) continue;
      const to = next(i, -1);
      if (to >= 0) this.walkList.push({ from: i, to, k: Math.random(), side: Math.random() < 0.5 ? 1 : -1, pace: rnd(0.32, 0.55) });
    }
    if (this.walkList.length > want) this.walkList.length = want;
    this.walkList = this.walkList.filter((w) => {
      if ((w.k += dt * w.pace) >= 1) { const was = w.from; w.from = w.to; w.to = next(w.from, was); w.k = 0; }
      return w.to >= 0 && sim.road[w.from] && sim.road[w.to] && Math.abs((w.from % N) - eye.x) < reach + 3 && Math.abs(Math.floor(w.from / N) - eye.z) < reach + 3;
    });
    let n = 0;
    this.walkList.forEach((w, i) => {
      const ax = w.from % N, az = Math.floor(w.from / N), dx = (w.to % N) - ax, dz = Math.floor(w.to / N) - az, edge = sim.road[w.from] === 2 ? 0.475 : 0.43;
      const x = ax + 0.5 + dx * w.k + dz * edge * w.side, z = az + 0.5 + dz * w.k - dx * edge * w.side;
      if (!this.sees(x, z, 0.5)) return;
      this.walkers.setMatrixAt(n, this.m.makeRotationY(Math.atan2(dx, dz)).setPosition(x, 0.02 + Math.abs(Math.sin(this.clock * 9 + i)) * 0.008, z));
      this.walkers.setColorAt(n++, CLOTHES[i % CLOTHES.length]);
    });
    this.walkers.count = n;
    this.walkers.visible = n > 0;
    this.walkers.instanceMatrix.needsUpdate = this.walkers.instanceColor!.needsUpdate = true;
  }

  /** Gulls wheeling over the town by day. */
  private wheel(share: number) {
    const { sim } = this, hall = sim.structs.find((s) => s?.kind === 'hall'), n = hall && !sim.attacking && env.uNight.value < 0.7 && env.uRain.value < 0.3 ? Math.floor(BIRDS * share) : 0;
    this.birds.visible = n > 0;
    if (!n || !hall) return;
    for (let i = 0; i < n; i++) {
      const flock = i % 2, a = this.clock * (0.16 + flock * 0.03) + flock * 2.6 + hash01(i * 7) * 1.1, r = 4.5 + flock * 5 + hash01(i * 3) * 1.6, way = flock ? -1 : 1;
      this.birds.setMatrixAt(i, this.m.makeRotationY((flock ? Math.PI : 0) + Math.PI / 2 + a * way).setPosition(hall.x + 1.5 + Math.sin(a * way) * r, 5 + flock * 1.2 + hash01(i * 5) * 0.8 + Math.sin(this.clock * 0.5 + i) * 0.2, hall.z + 1.5 + Math.cos(a * way) * r));
    }
    this.birds.count = n;
    this.birds.instanceMatrix.needsUpdate = true;
  }

  /** Chimneys, burning buildings, and spores drifting off the hive. */
  private smoulder(dt: number, eye: { x: number; z: number; span: number }, life: number) {
    this.puffWait -= dt;
    const puff = this.puffWait <= 0 && dt > 0, reach = eye.span * 1.1 + 6;
    if (puff) this.puffWait = 0.11;
    this.smoulderGround(dt, puff);
    for (const s of this.sim.structs) {
      if (!s) continue;
      const x = s.x + s.size / 2, z = s.z + s.size / 2;
      if (Math.abs(x - eye.x) > reach || Math.abs(z - eye.z) > reach) continue;
      const hurt = s.hp / s.max;
      if (hurt < 0.7 && s.kind !== 'wall' && s.kind !== 'gate') {
        const heat = 1 - hurt;
        this.lights.add(x, z, 2.2 + s.size, FIRE, heat * (1.6 + Math.sin(this.clock * 17 + s.id) * 0.4));
        if (puff) {
          const w = s.size * 0.35, tall = s.size > 1 ? 1.2 : 0.35 * s.level;
          this.fire.add({ x: x + rnd(-w, w), y: rnd(0.15, tall + 0.2), z: z + rnd(-w, w), vy: rnd(0.7, 1.5), size: rnd(0.14, 0.3) * (1 + heat), life: rnd(0.35, 0.7), r: 4, g: 1.6, b: 0.4 });
          if (Math.random() < 0.6) this.smoke.add({ x, y: tall + 0.4, z, vy: rnd(0.8, 1.3), vx: 0.35, vz: 0.15, size: 0.25, grow: 0.9, life: rnd(1.6, 3), r: 0.13, g: 0.12, b: 0.12, a: 0.6 });
        }
      } else if (hurt < 0.92 && puff && eye.span < 60 && Math.random() < (0.03 + (1 - hurt) * 0.14) * (0.3 + 0.7 * life)) {
        // Not on fire yet, or stone that never will be: a thread of smoke is enough to say it is hurt.
        this.smoke.add({ x: x + rnd(-0.2, 0.2), y: s.size > 1 ? 1.1 : 0.7, z: z + rnd(-0.2, 0.2), vy: rnd(0.5, 0.9), vx: 0.3, vz: 0.12, size: 0.12, grow: 0.5, life: rnd(1.2, 2.2), r: 0.18, g: 0.17, b: 0.17, a: 0.5 });
      } else if (puff && s.power > 0 && eye.span < 60) {
        if (s.kind === 'foundry' && s.power > 0.5 && Math.random() < 0.35) this.smoke.add({ x: x + 0.78, y: 1.8, z: z - 0.7, vy: 0.6, vx: rnd(0.2, 0.4), vz: 0.12, size: 0.12, grow: 0.7, life: 2.6, r: 0.4, g: 0.36, b: 0.34, a: 0.45 });
        if (s.kind === 'coal' && Math.random() < 0.5) for (const [dx, dz] of [[-0.9, -1.05], [-0.3, -1.05]]) this.smoke.add({ x: x + dx, y: 2.75, z: z + dz, vy: 0.75, vx: rnd(0.25, 0.45), vz: 0.15, size: 0.18, grow: 0.95, life: 3.4, r: 0.45, g: 0.43, b: 0.42, a: 0.5 });
        else if (s.kind === 'work' && Math.random() < 0.09) this.smoke.add({ x, y: s.level > 3 ? 3 : 0.75 + s.level * 0.4, z, vy: 0.5, vx: rnd(0.2, 0.4), vz: 0.12, size: 0.1, grow: 0.5, life: 2.6, r: 0.62, g: 0.6, b: 0.58, a: 0.36 });
        else if (s.kind === 'home' && s.level === 1 && s.id % 3 === 0 && life > 0 && eye.span < 26 && Math.random() < 0.06) this.smoke.add({ x, y: 0.75, z, vy: 0.35, vx: rnd(0.12, 0.22), vz: 0.08, size: 0.05, grow: 0.22, life: 2.4, r: 0.8, g: 0.8, b: 0.8, a: 0.4 });
      }
    }
    if (!puff) return;
    for (const n of this.sim.nests()) {
      const [x, z] = sectorCentre(n);
      if (Math.abs(x - eye.x) > reach + 14 || Math.abs(z - eye.z) > reach + 14) continue;
      const a = rnd(0, 6.28), r = rnd(1, 15);
      this.fire.add({ x: x + Math.cos(a) * r, y: 0.2, z: z + Math.sin(a) * r, vy: rnd(0.3, 0.9), vx: rnd(-0.3, 0.3), vz: rnd(-0.3, 0.3), size: rnd(0.05, 0.1), life: rnd(1.5, 3.5), r: 5, g: 0.9, b: 2.4 });
    }
  }

  private tilt = new THREE.Euler();
  private turn = new THREE.Quaternion();
  private spot = new THREE.Vector3();
  private size = new THREE.Vector3();
  /** At night every powered gun tower sweeps a beam over the ground ahead of it. */
  private searchlights(eye: { x: number; z: number; span: number }) {
    let n = 0;
    if (env.uNight.value > 0.45 && eye.span < 90)
      for (const s of this.sim.structs) {
        if (!s || s.kind !== 'gun' || s.power <= 0 || n >= 120) continue;
        const a = s.aim + Math.sin(this.clock * 0.6 + s.id * 1.7) * 0.3, far = 6 + Math.sin(this.clock * 0.43 + s.id) * 1.5;
        const x = s.x + 0.5, z = s.z + 0.5, tx = x + Math.sin(a) * far, tz = z + Math.cos(a) * far, len = Math.hypot(far, 1.6);
        if (this.sees(x, z, 2) || this.sees(tx, tz, 2)) {
          this.turn.setFromEuler(this.tilt.set(Math.atan2(1.6, far), a, 0, 'YXZ'));
          this.m.compose(this.spot.set(x + Math.sin(a) * 0.15, 1.62, z + Math.cos(a) * 0.15), this.turn, this.size.set(1.15, 1.15, len));
          this.cones.setMatrixAt(n++, this.m);
        }
        this.lights.add(tx, tz, 1.9, [0.75, 0.88, 1], 1.5 * env.uNight.value);
      }
    this.cones.count = n;
    this.cones.visible = n > 0;
    this.cones.instanceMatrix.needsUpdate = true;
  }

  /**
   * Cars show real trips: people to work and shops, goods to shops, ammunition to towers. They follow the
   * same routes the traffic rules use, and crawl where those rules say a road is full.
   */
  private drive(dt: number, show: boolean) {
    const { sim } = this, t = sim.traffic;
    const quiet = sim.attacking && sim.policies.curfew;
    const want = show ? Math.min(150, quiet ? 12 : Math.round(sim.people / 9)) : 0;
    while (this.carList.length > want) this.carList.pop();
    for (let tries = 0; this.carList.length < want && tries < 40; tries++) {
      const s = sim.structs[Math.floor(Math.random() * sim.structs.length)];
      if (!s) continue;
      const field = s.kind === 'home' ? (Math.random() < 0.55 ? t.toWork : t.toShop) : s.kind === 'work' ? t.toShop
        : sim.usesAmmo(s) && s.ammo < 0.95 ? t.toDepot : null;
      if (!field || (quiet && field !== t.toDepot)) continue;
      const r = sim.roadNear(s.x, s.z, s.size);
      if (r >= 0 && field.next[r] >= 0) this.carList.push({ from: r, to: field.next[r], k: Math.random(), field });
    }
    this.carList = this.carList.filter((c) => {
      const road = sim.road[c.from];
      if (!road || !sim.road[c.to]) return false;
      const full = t.fullness(c.from, road);
      c.k += dt * 2.6 / (1 + Math.min(6, Math.max(0, full - 0.6) * 3));
      if (c.k < 1) return true;
      c.from = c.to;
      c.to = c.field.next[c.from];
      c.k = 0;
      return c.to >= 0;
    });
    let n = 0;
    this.carList.forEach((c, i) => {
      const ax = c.from % N, az = Math.floor(c.from / N), dx = (c.to % N) - ax, dz = Math.floor(c.to / N) - az;
      const side = sim.road[c.from] === 2 ? (i % 2 ? 0.15 : 0.33) : 0.17; // keep left
      const x = ax + 0.5 + dx * c.k + dz * side, z = az + 0.5 + dz * c.k - dx * side;
      if (this.sees(x, z, 2.5)) {
        this.cars.setMatrixAt(n, this.m.makeRotationY(Math.atan2(dx, dz)).setPosition(x, 0.03, z));
        this.cars.setColorAt(n++, PAINT[i % PAINT.length]);
      }
      if (env.uNight.value > 0.3 && i % 2 === 0) {
        const l = Math.hypot(dx, dz) || 1;
        this.lights.add(x + (dx / l) * 0.6, z + (dz / l) * 0.6, 0.8, [1, 0.85, 0.6], 0.8 * env.uNight.value);
      }
    });
    this.cars.count = n;
    this.cars.visible = show && n > 0;
    this.cars.instanceMatrix.needsUpdate = this.cars.instanceColor!.needsUpdate = true;
  }
}
