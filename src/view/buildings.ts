import * as THREE from 'three';
import { N, T, TILES, Z, idx, inside, sectorCentre } from '../sim/config';
import { hash01 } from '../sim/rng';
import type { Sim, Struct } from '../sim/sim';
import { COLORS as C, SINGLE_MODELS, makeModels } from './models';
import { Shape } from './geometry';

/** Lambert with vertex colours whose windows light up at dusk, but only in buildings that have power. */
export function litMaterial(dusk: { value: number }) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.uDusk = dusk;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glow;\nattribute float lit;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow * lit;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDusk;\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1.0, 0.72, 0.34) * vGlow * uDusk;');
  };
  return m;
}

/** One instanced mesh that grows as needed. */
class Batch {
  mesh!: THREE.InstancedMesh;
  private lit!: THREE.InstancedBufferAttribute;
  private cap = 0;
  n = 0;
  constructor(private parent: THREE.Object3D, private geo: THREE.BufferGeometry, private mat: THREE.Material, private shadow = true) {
    this.reserve(16);
  }
  private reserve(cap: number) {
    const old = this.mesh;
    const geo = this.geo.clone();
    this.lit = new THREE.InstancedBufferAttribute(new Float32Array(cap).fill(1), 1);
    geo.setAttribute('lit', this.lit);
    this.mesh = new THREE.InstancedMesh(geo, this.mat, cap);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.castShadow = this.mesh.receiveShadow = this.shadow;
    this.mesh.frustumCulled = false;
    if (old) {
      this.mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      this.mesh.instanceColor!.array.set(old.instanceColor!.array);
      this.lit.array.set(old.geometry.getAttribute('lit').array);
      this.parent.remove(old);
      old.geometry.dispose();
      old.dispose();
    }
    this.parent.add(this.mesh);
    this.cap = cap;
  }
  begin() { this.n = 0; }
  add(m: THREE.Matrix4, tint: THREE.Color, lit: number) {
    if (this.n >= this.cap) this.reserve(this.cap * 2);
    this.mesh.setMatrixAt(this.n, m);
    this.mesh.setColorAt(this.n, tint);
    this.lit.array[this.n] = lit;
    this.n++;
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
    this.lit.needsUpdate = true;
  }
}

const mat4 = new THREE.Matrix4(), quat = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
function place(x: number, y: number, z: number, yaw = 0, s = 1, sy = s) {
  return mat4.compose(pos.set(x, y, z), quat.setFromAxisAngle(UP, yaw), scl.set(s, sy, s));
}

export class Buildings {
  group = new THREE.Group();
  /** Scenery that stays full height at every zoom. */
  scenery = new THREE.Group();
  dusk = { value: 0 };
  private batches: Record<string, Batch> = {};
  private roads: THREE.Mesh;
  private zones: THREE.Mesh;
  private trees: THREE.InstancedMesh[] = [];
  private models = makeModels();
  private white = new THREE.Color(1, 1, 1);
  private tint = new THREE.Color();
  private roadKey = '';
  /** When each building was first drawn, so new ones can rise out of the ground. */
  private born = new Map<number, number>();
  private first = true;
  private settleAt = 0;

  constructor(private sim: Sim) {
    const mat = litMaterial(this.dusk);
    for (const [name, geo] of Object.entries(this.models)) {
      if (name === 'pine' || name === 'oak' || name === 'car') continue;
      this.batches[name] = new Batch(name === 'nest' || name === 'spire' ? this.scenery : this.group, geo, mat);
    }
    this.roads = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    this.roads.receiveShadow = true;
    this.zones = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false }));
    this.group.add(this.roads, this.zones);
  }

  carGeometry() { return this.models.car; }

  refresh(now: number) {
    const { sim } = this;
    for (const b of Object.values(this.batches)) b.begin();
    let growing = false;
    for (const s of sim.structs) {
      if (!s) continue;
      if (!this.born.has(s.id)) this.born.set(s.id, this.first ? -10 : now);
      const age = (now - this.born.get(s.id)!) / 0.6;
      let rise = 1;
      if (age < 1) { growing = true; rise = 0.15 + 0.85 * (1 - Math.pow(1 - Math.max(0, age), 3)); }
      this.addStruct(s, rise);
    }
    this.first = false;
    this.settleAt = growing ? now : 0;
    for (const n of sim.nests()) {
      const [x, z] = sectorCentre(n);
      this.batches.nest.add(place(x, 0, z, n, n === 2 ? 2.6 : 1.7), this.white, 1);
      for (let k = 0; k < 26; k++) {
        const a = hash01(k + n * 100) * 6.28, r = 5 + hash01(k * 3 + n * 50) * 13;
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (sim.terrain[idx(px | 0, pz | 0)] > T.Forest) continue;
        this.batches.spire.add(place(px, 0, pz, a * 5, 0.7 + hash01(k * 7) * 1.5), this.white, 0);
      }
    }
    for (const b of Object.values(this.batches)) b.end();
    this.drawGround();
    this.plantTrees();
  }

  /** True while new buildings are still rising and the batches need another pass. */
  get unsettled() { return this.settleAt > 0; }

  private addStruct(s: Struct, rise: number) {
    const x = s.x + s.size / 2, z = s.z + s.size / 2;
    const hurt = s.hp / s.max;
    const dark = (s.power > 0 || s.kind === 'wall' || s.kind === 'gate' ? 1 : 0.62) * (hurt < 1 ? 0.45 + 0.55 * hurt : 1);
    this.tint.setRGB(dark, dark * (hurt < 0.6 ? 0.92 : 1), dark * (hurt < 0.6 ? 0.88 : 1));
    const lit = s.power > 0 ? 1 : 0, r = hash01(s.x * 131 + s.z * 17);
    if (s.kind === 'home' || s.kind === 'shop' || s.kind === 'work') {
      const v = 0.94 + r * 0.12;
      this.tint.multiplyScalar(v);
      this.batches[`${s.kind}${s.level}${r < 0.5 ? 'a' : 'b'}`].add(place(x, 0.01, z, this.facing(s), 1, rise), this.tint, lit);
      return;
    }
    if (s.kind === 'wall') { this.addWall(s, x, z, rise); return; }
    if (s.kind === 'gate') {
      const along = this.sim.road[idx(Math.min(N - 1, s.x + 1), s.z)] || this.sim.road[idx(Math.max(0, s.x - 1), s.z)];
      this.batches.gate.add(place(x, 0.02, z, along ? Math.PI / 2 : 0, 1, rise), this.tint, lit);
      return;
    }
    // Improved towers wear a gold band per extra level.
    if (s.kind === 'gun' || s.kind === 'arc' || s.kind === 'mortar')
      for (let n = 1; n < s.level; n++) this.batches.band.add(place(x, (n - 1) * 0.2 - (s.kind === 'mortar' ? 0.2 : 0), z, 0, s.kind === 'mortar' ? 1.25 : 1, rise), this.tint, 0);
    for (const name of SINGLE_MODELS[s.kind] ?? []) this.batches[name].add(place(x, 0.01, z, 0, 1, rise), this.tint, lit);
  }

  private addWall(s: Struct, x: number, z: number, rise: number) {
    const link = (dx: number, dz: number) => {
      const k = this.sim.structAt(s.x + dx, s.z + dz)?.kind;
      return k === 'wall' || k === 'gate';
    };
    const ew = link(1, 0) || link(-1, 0), ns = link(0, 1) || link(0, -1);
    const corner = (ew && ns) || (!ew && !ns) || (s.x + s.z) % 6 === 0;
    if (ew || !ns) this.batches.wall.add(place(x, 0, z, 0, 1, rise), this.tint, 0);
    if (ns) this.batches.wall.add(place(x, 0, z, Math.PI / 2, 1, rise), this.tint, 0);
    if (corner) this.batches.wallpost.add(place(x, 0, z, 0, 1, rise), this.tint, 0);
  }

  /** Turn the front door to the nearest road. */
  private facing(s: Struct): number {
    const r = this.sim.roadNear(s.x, s.z);
    if (r < 0) return 0;
    const dx = (r % N) - s.x, dz = Math.floor(r / N) - s.z;
    return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? Math.PI / 2 : -Math.PI / 2) : dz > 0 ? 0 : Math.PI;
  }

  private drawGround() {
    const { sim } = this;
    const road = new Shape(), zone = new Shape();
    const flat = (s: Shape, x0: number, z0: number, x1: number, z1: number, y: number, c: number) =>
      s.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], c);
    const has = (x: number, z: number) => inside(x, z) && sim.road[idx(x, z)] > 0;
    let key = '';
    for (let i = 0; i < TILES; i++) if (sim.road[i] || sim.zone[i]) key += `${i}${sim.road[i]}${sim.zone[i]}${sim.at[i] ? 1 : 0},`;
    if (key === this.roadKey) return;
    this.roadKey = key;
    for (let z = 0; z < N; z++)
      for (let x = 0; x < N; x++) {
        const i = idx(x, z);
        if (sim.road[i]) {
          const t = sim.terrain[i], wet = t === T.Water || t === T.Ford, y = wet ? 0.05 : 0.015;
          if (wet) road.box(x + 0.5, -0.4, z + 0.5, 1, 0.44, 0.9, C.stoneDark);
          flat(road, x, z, x + 1, z + 1, y, C.kerb);
          const w = has(x - 1, z), e = has(x + 1, z), n = has(x, z - 1), s = has(x, z + 1), big = sim.road[i] === 2, k = big ? 0.05 : 0.13;
          flat(road, x + (w ? 0 : k), z + k, x + 1 - (e ? 0 : k), z + 1 - k, y + 0.006, C.road);
          if (n || s) flat(road, x + k, z + (n ? 0 : k), x + 1 - k, z + 1 - (s ? 0 : k), y + 0.007, C.road);
          const crossing = +w + +e + +n + +s > 2;
          if (big) {
            if (!crossing && (w || e) && !n && !s) flat(road, x, z + 0.46, x + 1, z + 0.54, y + 0.016, C.grassDark);
            if (!crossing && (n || s) && !w && !e) flat(road, x + 0.46, z, x + 0.54, z + 1, y + 0.016, C.grassDark);
            const lane = (a: number) => {
              if (!crossing && (w || e) && !n && !s) flat(road, x + 0.3, z + a - 0.012, x + 0.7, z + a + 0.012, y + 0.015, C.dash);
              if (!crossing && (n || s) && !w && !e) flat(road, x + a - 0.012, z + 0.3, x + a + 0.012, z + 0.7, y + 0.015, C.dash);
            };
            lane(0.26);
            lane(0.74);
            continue;
          }
          if (!crossing && (w || e) && !n && !s) flat(road, x + 0.28, z + 0.475, x + 0.72, z + 0.525, y + 0.014, C.dash);
          if (!crossing && (n || s) && !w && !e) flat(road, x + 0.475, z + 0.28, x + 0.525, z + 0.72, y + 0.014, C.dash);
        } else if (sim.zone[i]) {
          const c = sim.zone[i] === Z.Home ? C.home : sim.zone[i] === Z.Shop ? C.shop : C.work;
          flat(zone, x + 0.06, z + 0.06, x + 0.94, z + 0.94, 0.012, c);
        }
      }
    this.roads.geometry.dispose();
    this.roads.geometry = road.build();
    this.zones.geometry.dispose();
    this.zones.geometry = zone.build();
  }

  private treeKey = '';
  private plantTrees() {
    const { sim } = this;
    const nests = sim.nests().map(sectorCentre);
    const key = `${this.roadKey.length}|${nests.join()}|${sim.structs.length}`;
    if (key === this.treeKey) return;
    this.treeKey = key;
    // One batch per sector and species, so off-screen woods cost nothing.
    for (const t of this.trees) { this.scenery.remove(t); t.dispose(); }
    this.trees = [];
    const mat = (this.treeMat ??= new THREE.MeshLambertMaterial({ vertexColors: true }));
    for (let sx = 0; sx < 6; sx++)
      for (let sz = 0; sz < 6; sz++) {
        const lists: number[][] = [[], []];
        for (let z = sz * 24; z < sz * 24 + 24; z++)
          for (let x = sx * 24; x < sx * 24 + 24; x++) {
            const i = idx(x, z);
            if (sim.road[i] || sim.at[i] || sim.zone[i]) continue;
            const t = sim.terrain[i], r = hash01(i + 99);
            if (nests.some(([nx, nz]) => Math.hypot(nx - x, nz - z) < 16)) continue;
            if (t === T.Forest || (t === T.Grass && r < 0.03)) lists[hash01(i * 3) < 0.55 ? 0 : 1].push(i);
          }
        lists.forEach((list, k) => {
          if (!list.length) return;
          const m = new THREE.InstancedMesh(k ? this.models.oak : this.models.pine, mat, list.length);
          list.forEach((i, n) => {
            const a = hash01(i * 5), b = hash01(i * 11), s = 0.85 + hash01(i * 17) * 0.75;
            m.setMatrixAt(n, place((i % N) + 0.25 + a * 0.5, 0, Math.floor(i / N) + 0.25 + b * 0.5, a * 6, s));
            const v = 0.86 + b * 0.24;
            m.setColorAt(n, this.tint.setRGB(v, v, v * 0.96));
          });
          m.castShadow = true;
          m.computeBoundingSphere();
          this.trees.push(m);
          this.scenery.add(m);
        });
      }
  }
  private treeMat?: THREE.Material;

  /** Parts that move every frame: blades and gun heads. */
  animate(time: number, show: boolean) {
    const blades = this.batches.blades, gun = this.batches.gunhead, mortar = this.batches.mortarhead;
    blades.begin(); gun.begin(); mortar.begin();
    if (show)
      for (const s of this.sim.structs) {
        if (!s) continue;
        const x = s.x + 0.5, z = s.z + 0.5, d = s.power > 0 ? 1 : 0.55;
        this.tint.setRGB(d, d, d);
        if (s.kind === 'turbine') {
          mat4.makeRotationZ(-time * 1.8 + s.id).setPosition(x, 2.19, z + 0.2);
          blades.add(mat4, this.white, 0);
        } else if (s.kind === 'gun') gun.add(place(x, 0.01, z, s.aim), this.tint, 0);
        else if (s.kind === 'mortar') mortar.add(place(x, 0.01, z, s.aim), this.tint, 0);
      }
    blades.end(); gun.end(); mortar.end();
  }
}
