import * as THREE from 'three';
import { KINDS, N } from '../sim/config';
import type { Sim, SimEvent } from '../sim/sim';
import { COLORS } from './models';

const LINES = 500, BITS = 1400, BLASTS = 48;

/** Tracers, lightning, shells, blasts and splatter. All pooled, none of it affects the game. */
export class Effects {
  group = new THREE.Group();
  private lines: THREE.LineSegments;
  private lineLife = new Float32Array(LINES);
  private lineCol = new Float32Array(LINES * 3);
  private lineAt = 0;
  private bits: THREE.Points;
  private bitVel = new Float32Array(BITS * 3);
  private bitLife = new Float32Array(BITS);
  private bitAt = 0;
  private blasts: THREE.InstancedMesh;
  private blastList: { x: number; z: number; t: number; size: number }[] = [];
  private shells: THREE.InstancedMesh;
  private shellList: { x: number; z: number; tx: number; tz: number; t: number; time: number }[] = [];
  private cars: THREE.InstancedMesh;
  private carList: { from: number; to: number; k: number; speed: number }[] = [];
  private m = new THREE.Matrix4();

  constructor(private sim: Sim, car: THREE.BufferGeometry) {
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LINES * 6), 3));
    lg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(LINES * 6), 3));
    this.lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BITS * 3).fill(-50), 3));
    bg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(BITS * 3), 3));
    this.bits = new THREE.Points(bg, new THREE.PointsMaterial({ size: 0.13, vertexColors: true, sizeAttenuation: true }));
    this.blasts = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xff8f3a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }), BLASTS);
    this.shells = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.13, 0), new THREE.MeshBasicMaterial({ color: 0x2b2b2e }), 64);
    this.cars = new THREE.InstancedMesh(car, new THREE.MeshLambertMaterial({ vertexColors: true }), 160);
    const paint = [0xffffff, 0xd2553f, 0x2f8f8a, 0xe0ab3c, 0x4a5a63, 0xb9c4c4];
    for (let i = 0; i < 160; i++) this.cars.setColorAt(i, new THREE.Color(paint[i % paint.length]));
    for (const o of [this.lines, this.bits, this.blasts, this.shells, this.cars]) o.frustumCulled = false;
    this.blasts.count = this.shells.count = this.cars.count = 0;
    this.group.add(this.lines, this.bits, this.blasts, this.shells, this.cars);
  }

  private line(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number[], life: number) {
    const i = this.lineAt;
    this.lineAt = (i + 1) % LINES;
    (this.lines.geometry.getAttribute('position').array as Float32Array).set([x0, y0, z0, x1, y1, z1], i * 6);
    this.lineCol.set(c, i * 3);
    this.lineLife[i] = life;
  }

  burst(x: number, y: number, z: number, n: number, color: number, power: number, life = 0.7) {
    const p = this.bits.geometry.getAttribute('position').array as Float32Array;
    const c = this.bits.geometry.getAttribute('color').array as Float32Array;
    const k = new THREE.Color(color);
    for (; n > 0; n--) {
      const i = this.bitAt, a = Math.random() * 6.28, s = Math.random() * power;
      this.bitAt = (i + 1) % BITS;
      p.set([x, y, z], i * 3);
      c.set([k.r, k.g, k.b], i * 3);
      this.bitVel.set([Math.cos(a) * s, 0.8 + Math.random() * power, Math.sin(a) * s], i * 3);
      this.bitLife[i] = life * (0.6 + Math.random() * 0.8);
    }
    this.bits.geometry.getAttribute('color').needsUpdate = true;
  }

  /** `detail` is false when zoomed out far enough that sparks would be invisible. */
  play(events: SimEvent[], detail: boolean) {
    for (const e of events) {
      if (e.k === 'boom') this.blastList.push({ x: e.x, z: e.z, t: 0, size: 2 });
      else if (e.k === 'shell') this.shellList.push({ ...e, t: 0 });
      else if (e.k === 'lost') {
        const c = e.size / 2, big = e.size > 1;
        this.blastList.push({ x: e.x + c, z: e.z + c, t: 0, size: big ? 3 : 1 });
        this.burst(e.x + c, 0.4, e.z + c, big ? 60 : 14, KINDS[e.kind].power ? COLORS.steel : COLORS.clay, big ? 4 : 2.4, 1);
      } else if (!detail) continue;
      else if (e.k === 'shot') this.line(e.x, 1.3, e.z, e.tx, 0.2, e.tz, [1, 0.8, 0.4], 0.07);
      else if (e.k === 'die') this.burst(e.x, 0.2, e.z, 4, e.climber ? 0xb99a4a : 0x9a2a62, 1.7);
      else if (e.k === 'arc') {
        const [x, z] = e.pts;
        for (let k = 2; k < e.pts.length; k += 2) {
          let ax = x, ay = 1.5, az = z;
          for (let s = 1; s <= 3; s++) {
            const f = s / 3, j = s < 3 ? 0.45 : 0;
            const bx = x + (e.pts[k] - x) * f + (Math.random() - 0.5) * j, bz = z + (e.pts[k + 1] - z) * f + (Math.random() - 0.5) * j;
            const by = 1.5 + (0.2 - 1.5) * f + (Math.random() - 0.3) * j;
            this.line(ax, ay, az, bx, by, bz, [0.55, 0.9, 1], 0.16);
            ax = bx; ay = by; az = bz;
          }
        }
      }
    }
    if (this.blastList.length > BLASTS) this.blastList.splice(0, this.blastList.length - BLASTS);
    if (this.shellList.length > 64) this.shellList.splice(0, this.shellList.length - 64);
  }

  /** `dt` is game time, so effects slow down and freeze along with the battle. */
  update(dt: number, showCars: boolean, bitSize: number) {
    const lc = this.lines.geometry.getAttribute('color').array as Float32Array;
    for (let i = 0; i < LINES; i++) {
      const l = (this.lineLife[i] = Math.max(0, this.lineLife[i] - dt)), b = Math.min(1, l * 16);
      for (let k = 0; k < 6; k++) lc[i * 6 + k] = this.lineCol[i * 3 + (k % 3)] * b;
    }
    this.lines.geometry.getAttribute('color').needsUpdate = true;
    this.lines.geometry.getAttribute('position').needsUpdate = true;

    const p = this.bits.geometry.getAttribute('position').array as Float32Array;
    for (let i = 0; i < BITS; i++) {
      if (this.bitLife[i] <= 0) continue;
      this.bitLife[i] -= dt;
      const j = i * 3;
      if (this.bitLife[i] <= 0) { p[j + 1] = -50; continue; }
      this.bitVel[j + 1] -= 7 * dt;
      p[j] += this.bitVel[j] * dt;
      p[j + 1] = Math.max(0.04, p[j + 1] + this.bitVel[j + 1] * dt);
      p[j + 2] += this.bitVel[j + 2] * dt;
    }
    this.bits.geometry.getAttribute('position').needsUpdate = true;
    (this.bits.material as THREE.PointsMaterial).size = bitSize;

    this.blastList = this.blastList.filter((b) => (b.t += dt) < 0.4);
    this.blastList.forEach((b, i) => {
      const k = b.t / 0.4, s = b.size * (0.3 + 0.7 * Math.sqrt(k)) * (k > 0.7 ? 1 - (k - 0.7) / 0.35 : 1);
      this.blasts.setMatrixAt(i, this.m.makeScale(s, s * 0.7, s).setPosition(b.x, 0.2, b.z));
    });
    this.blasts.count = this.blastList.length;
    this.blasts.instanceMatrix.needsUpdate = true;

    this.shellList = this.shellList.filter((s) => (s.t += dt) < s.time);
    this.shellList.forEach((s, i) => {
      const k = s.t / s.time;
      this.shells.setMatrixAt(i, this.m.makeTranslation(s.x + (s.tx - s.x) * k, 0.8 + Math.sin(k * Math.PI) * 5 - k * 0.6, s.z + (s.tz - s.z) * k));
    });
    this.shells.count = this.shellList.length;
    this.shells.instanceMatrix.needsUpdate = true;

    this.drive(dt, showCars);
  }

  /** Cars are scenery for now: they wander the roads and stay home during an attack. */
  private drive(dt: number, show: boolean) {
    const { sim } = this;
    const want = show && !sim.attacking ? Math.min(150, Math.round(sim.people / 14)) : 0;
    while (this.carList.length > want) this.carList.pop();
    for (let tries = 0; this.carList.length < want && tries < 40; tries++) {
      const homes = sim.structs[Math.floor(Math.random() * sim.structs.length)];
      const r = homes ? sim.roadNear(homes.x, homes.z, homes.size) : -1;
      if (r >= 0) this.carList.push({ from: r, to: r, k: 1, speed: 1.5 + Math.random() });
    }
    this.cars.count = this.carList.length;
    this.cars.visible = show;
    this.carList.forEach((c, i) => {
      c.k += dt * c.speed;
      if (c.k >= 1) {
        const back = c.from, at = c.to, x = at % N, z = Math.floor(at / N);
        const opts = [at + 1, at - 1, at + N, at - N].filter((t, k) =>
          sim.road[t] && (k === 0 ? x < N - 1 : k === 1 ? x > 0 : k === 2 ? z < N - 1 : z > 0));
        const on = opts.filter((t) => t !== back);
        c.from = at;
        c.to = on.length ? on[Math.floor(Math.random() * on.length)] : opts[0] ?? at;
        c.k = 0;
      }
      const ax = c.from % N, az = Math.floor(c.from / N), dx = (c.to % N) - ax, dz = Math.floor(c.to / N) - az;
      this.m.makeRotationY(Math.atan2(dx, dz)).setPosition(ax + 0.5 + dx * c.k - dz * 0.17, 0.03, az + 0.5 + dz * c.k + dx * 0.17);
      this.cars.setMatrixAt(i, this.m);
    });
    this.cars.instanceMatrix.needsUpdate = true;
  }
}
