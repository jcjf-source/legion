import {
  AGES, AVENUE_COST, BIG_EVERY, BLIGHT_AT, BLIGHT_EVERY, BREAKER_EVERY, BREAKOUT, CLAIM_EVERY, HEART_HIT, HEART_HP, HEART_LOSS, HEART_RAGE, HEART_REACH, HEART_ROOM, CROWD, MARCH_COST, TOWER_WAVE, UNLOCK, BREAKER_FROM, BREEDS, BRIDGE_COST, Breed, CREATURE, DAY, DT, FIRST_SIEGE_DAYS,
  HIVE_HEARTS, HIVE_SECTOR, HOME_SECTOR, KINDS, type Kind, LEVEL_PEOPLE, MAGAZINE, MAX_BRED, MAX_CREATURES,
  MAX_TOWER, N, Owner, PATH, PEOPLE, type PolicyId, RESUPPLY, ROAD_COST, SECTORS, SLOW_LEARNER, SECTOR_DEFS, SHOP_JOBS,
  SIEGE_GAP_DAYS, SIEGE_TIMEOUT, T, TAX, TECHS, TILES, TOWER_UP, type TechId, type Trait,
  WEAPONS, WORK_JOBS, Z, ZONE_COST, ZONE_POWER, ZONE_REACH, idx, inside, sectorAt, sectorCentre, sectorsTouch,
  siegeBase,
} from './config';
import { DX, DZ, FlowField, UNREACHED } from './flow';
import { Rng, hash01 } from './rng';
import { makeTerrain } from './terrain';
import { Traffic } from './traffic';

export interface Struct {
  id: number;
  kind: Kind;
  x: number; // north-west tile
  z: number;
  size: number;
  hp: number;
  max: number;
  level: number;
  net: number; // road network it is wired to, -1 if none
  power: number; // 0..1
  cool: number;
  aim: number;
  ammo: number; // 0..1
}

export type SimEvent =
  | { k: 'shot'; x: number; z: number; tx: number; tz: number }
  | { k: 'arc'; pts: number[] }
  | { k: 'shell'; x: number; z: number; tx: number; tz: number; time: number }
  | { k: 'boom'; x: number; z: number }
  | { k: 'die'; x: number; z: number; breed: Breed }
  | { k: 'lost'; kind: Kind; x: number; z: number; size: number }
  | { k: 'msg'; text: string; tone: 'info' | 'good' | 'bad' };

export interface SiegeReport {
  n: number;
  killed: number;
  sent: number;
  lost: number;
  lostPeople: number;
  before: Record<Trait, number>;
  after: Record<Trait, number>;
  /** What did the work: share of the horde stopped by walls, and share of damage by weapon. */
  wallShare: number;
  damage: Record<Weapon, number>;
  /** It was the hive's answer to a broken heart. */
  heart: boolean;
}

export type Weapon = 'gun' | 'arc' | 'mortar';

export type Tool =
  | 'road' | 'avenue' | 'depot' | 'wall' | 'zoneHome' | 'zoneShop' | 'zoneWork' | 'clear'
  | 'turbine' | 'coal' | 'gun' | 'arc' | 'mortar';

export interface Plan {
  tool: Tool;
  tiles: { x: number; z: number; ok: boolean }[];
  cost: number;
  why: string; // reason nothing (or not everything) can be placed
}

interface Lost { kind: Kind; x: number; z: number }

interface UndoStep { structs: number[]; roads: [number, number][]; zones: [number, number][]; walls: number[]; cost: number }

export interface SaveData {
  v: 1;
  seed: number;
  rng: number;
  time: number;
  money: number;
  roads: number[];
  zones: [number, number][];
  structs: [Kind, number, number, number, number][];
  owners: number[];
  hive: Hive;
  siege: number;
  nextSiege: number;
  lost: Lost[];
  // Added after the first release, so older saves may lack them
  avenues?: number[];
  techs?: TechId[];
  policies?: Record<PolicyId, boolean>;
  won?: boolean;
}

interface Hive {
  /** Shares of the next horde bred to climb walls, shrug off guns, and outrun mortars. */
  climb: number;
  shell: number;
  run: number;
  /** Hearts still beating, and what is left of the one in front. */
  hearts: number;
  heart: number;
  /** The city has marched into the Maw and may build there. */
  open: boolean;
  /** What the hive has seen so far, shown to the player. */
  note: string;
}

const isWeapon = (k: Kind): k is Weapon => k === 'gun' || k === 'arc' || k === 'mortar';
const isBarrier = (k: Kind) => k === 'wall' || k === 'gate';

export class Sim {
  readonly seed: number;
  rng: Rng;
  terrain: Uint8Array;
  road = new Uint8Array(TILES);
  zone = new Uint8Array(TILES);
  /** Structure id + 1 per tile, 0 when empty. */
  at = new Int32Array(TILES);
  net = new Int32Array(TILES).fill(-1);
  waste = new Float32Array(TILES);
  structs: (Struct | null)[] = [];
  owners = new Uint8Array(SECTORS * SECTORS);

  time = 0;
  money = 5000;
  over = false;
  won = false;
  /** This siege was provoked by breaking a heart. */
  raging = false;
  techs = new Set<TechId>();
  policies: Record<PolicyId, boolean> = { curfew: false, conscription: false, rationing: false };
  traffic = new Traffic();

  people = 0;
  jobs = 0;
  shopJobs = 0;
  supply = 0;
  demandPower = 0;
  income = 0;
  want = { home: 0, shop: 0, work: 0 };
  wasteTotal = 0;

  hive: Hive = { climb: 0, shell: 0, run: 0, hearts: HIVE_HEARTS, heart: HEART_HP, open: false, note: 'It has not tested you yet.' };
  siege = 0; // sieges survived so far
  nextSiege = FIRST_SIEGE_DAYS * DAY;
  attacking = false;
  attackStart = 0;
  private spawnLeft = 0;
  private spawnWait = 0;
  private breakers = 0;
  private scouted = false;
  private tally = { sent: 0, killed: 0, lost: 0, people: 0, walled: 0, damage: { gun: 0, arc: 0, mortar: 0 } };
  /** Seconds that towers with a target in mind spent out of ammo this siege. */
  dry = 0;
  report: SiegeReport | null = null;
  lost: Lost[] = [];

  // Creatures, packed so index 0..count-1 are alive
  count = 0;
  cx = new Float32Array(MAX_CREATURES);
  cz = new Float32Array(MAX_CREATURES);
  px = new Float32Array(MAX_CREATURES); // position last tick, for smooth drawing
  pz = new Float32Array(MAX_CREATURES);
  vx = new Float32Array(MAX_CREATURES);
  vz = new Float32Array(MAX_CREATURES);
  chp = new Float32Array(MAX_CREATURES);
  cid = new Int32Array(MAX_CREATURES);
  breed = new Uint8Array(MAX_CREATURES);
  onWall = new Uint8Array(MAX_CREATURES);
  walled = new Uint8Array(MAX_CREATURES); // has been stopped by a wall
  private nextCid = 1;
  private head = new Int32Array(TILES).fill(-1);
  private link = new Int32Array(MAX_CREATURES);
  crowd = new Uint16Array(TILES);
  private shells: { x: number; z: number; t: number; damage: number }[] = [];

  ground = new FlowField();
  climbing = new FlowField();
  private flowDirty = true;
  private flowAge = 0;
  private wiringDirty = true;
  private slow = 0;

  events: SimEvent[] = [];
  /** Bumped whenever something the renderer draws as static has changed. */
  version = 1;
  private undoStep: UndoStep | null = null;

  constructor(seed: number, fresh = true) {
    this.seed = seed;
    this.rng = new Rng(seed);
    this.terrain = makeTerrain(seed);
    this.owners[HOME_SECTOR] = Owner.City;
    this.owners[HIVE_SECTOR] = Owner.Hive;
    if (fresh) this.foundTown();
    this.refresh();
  }

  private foundTown() {
    const [cx, cz] = sectorCentre(HOME_SECTOR);
    this.addStruct('hall', cx - 1, cz - 1);
    const lay = (x: number, z: number) => {
      const i = idx(x, z);
      if (this.terrain[i] === T.Mountain) this.terrain[i] = T.Grass;
      this.road[i] = 1;
    };
    for (let x = cx - 12; x <= cx + 12; x++) lay(x, cz + 2);
    for (let z = cz - 9; z <= cz + 10; z++) lay(cx + 2, z);
    for (let x = cx - 10; x <= cx + 2; x++) lay(x, cz - 5);
    for (let z = cz - 5; z <= cz + 2; z++) lay(cx - 7, z);
    const zone = (x0: number, z0: number, x1: number, z1: number, k: Z) => {
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) {
          const i = idx(x, z);
          if (!this.road[i] && !this.at[i] && this.terrain[i] <= T.Forest) this.zone[i] = k;
        }
    };
    zone(cx - 10, cz - 7, cx - 1, cz - 4, Z.Home);
    zone(cx - 9, cz - 3, cx - 5, cz + 1, Z.Home);
    zone(cx - 4, cz + 3, cx + 1, cz + 4, Z.Shop);
    zone(cx + 5, cz + 3, cx + 9, cz + 4, Z.Work);
    for (let i = 0; i < TILES; i++) {
      if (this.zone[i] && this.rng.next() < 0.5) this.growAt(i);
    }
    this.addStruct('gun', cx + 11, cz + 1);
  }

  // ---------------------------------------------------------------- building

  private addStruct(kind: Kind, x: number, z: number, level = 1): Struct {
    const def = KINDS[kind];
    const id = this.structs.length;
    const max = this.maxHp(kind, level);
    const s: Struct = {
      id, kind, x, z, size: def.size, hp: max, max, level, net: -1, power: 0, cool: 0, aim: hash01(id) * 6.28, ammo: 1,
    };
    this.structs.push(s);
    for (let dz = 0; dz < s.size; dz++) for (let dx = 0; dx < s.size; dx++) this.at[idx(x + dx, z + dz)] = id + 1;
    this.touch();
    return s;
  }

  private maxHp(kind: Kind, level: number): number {
    const step = isZoned(kind) ? 0.8 : isWeapon(kind) ? TOWER_UP.hp : 0;
    return KINDS[kind].hp * (1 + (level - 1) * step) * (isBarrier(kind) ? (this.techs.has('masonry') ? 1.6 : 1) * (this.techs.has('concrete') ? 2 : 1) : 1);
  }

  private removeStruct(s: Struct) {
    for (let dz = 0; dz < s.size; dz++) for (let dx = 0; dx < s.size; dx++) this.at[idx(s.x + dx, s.z + dz)] = 0;
    this.structs[s.id] = null;
    this.touch();
  }

  private touch() {
    this.version++;
    this.flowDirty = true;
    this.wiringDirty = true;
  }

  structAt(x: number, z: number): Struct | null {
    if (!inside(x, z)) return null;
    const v = this.at[idx(x, z)];
    return v ? this.structs[v - 1] : null;
  }

  /** Nearest road tile within reach of a footprint, or -1. */
  roadNear(x: number, z: number, size = 1, reach = ZONE_REACH): number {
    let best = -1, bestD = 99;
    for (let zz = z - reach; zz < z + size + reach; zz++)
      for (let xx = x - reach; xx < x + size + reach; xx++) {
        if (!inside(xx, zz) || !this.road[idx(xx, zz)]) continue;
        const dx = Math.max(x - xx, xx - (x + size - 1), 0), dz = Math.max(z - zz, zz - (z + size - 1), 0);
        if (dx + dz < bestD) { bestD = dx + dz; best = idx(xx, zz); }
      }
    return best;
  }

  /** Why a tool cannot be used yet, or ''. */
  locked(tool: Tool): string {
    const at = UNLOCK[tool] ?? 0;
    return this.siege >= at ? '' : `Opens after siege ${at}`;
  }

  /** Works out what a drag from one tile to another would do, without doing it. */
  plan(tool: Tool, x0: number, z0: number, x1: number, z1: number): Plan {
    const p: Plan = { tool, tiles: [], cost: 0, why: this.locked(tool) };
    if (p.why) return p;
    const add = (x: number, z: number, problem: string, cost: number) => {
      p.tiles.push({ x, z, ok: !problem });
      if (problem) p.why ||= problem;
      else p.cost += cost;
    };

    if (tool === 'road' || tool === 'avenue' || tool === 'wall') {
      const lay = tool === 'avenue' ? 2 : 1, price = tool === 'avenue' ? AVENUE_COST : ROAD_COST;
      // An L: along the longer side first, so it follows the finger.
      const line: [number, number][] = [];
      const sx = Math.sign(x1 - x0), sz = Math.sign(z1 - z0);
      if (Math.abs(x1 - x0) >= Math.abs(z1 - z0)) {
        for (let x = x0; x !== x1; x += sx) line.push([x, z0]);
        for (let z = z0; z !== z1; z += sz) line.push([x1, z]);
      } else {
        for (let z = z0; z !== z1; z += sz) line.push([x0, z]);
        for (let x = x0; x !== x1; x += sx) line.push([x, z1]);
      }
      line.push([x1, z1]);
      for (const [x, z] of line) {
        if (!inside(x, z)) continue;
        const i = idx(x, z), t = this.terrain[i], s = this.structAt(x, z);
        const bad = this.groundProblem(x, z);
        if (tool !== 'wall') {
          if (this.road[i] >= lay) add(x, z, '', 0);
          else if (this.road[i]) add(x, z, '', AVENUE_COST - ROAD_COST);
          else if (bad) add(x, z, bad, 0);
          else if (s && s.kind !== 'wall') add(x, z, 'A building is in the way', 0);
          else add(x, z, '', t === T.Water || t === T.Ford ? BRIDGE_COST + price - ROAD_COST : price);
        } else {
          if (s && isBarrier(s.kind)) add(x, z, '', 0);
          else if (bad) add(x, z, bad, 0);
          else if (t === T.Water) add(x, z, 'Walls cannot stand in deep water', 0);
          else if (s) add(x, z, 'A building is in the way', 0);
          else add(x, z, '', this.road[i] ? KINDS.gate.cost : KINDS.wall.cost);
        }
      }
      return p;
    }

    if (tool === 'zoneHome' || tool === 'zoneShop' || tool === 'zoneWork' || tool === 'clear') {
      const want = tool === 'zoneHome' ? Z.Home : tool === 'zoneShop' ? Z.Shop : Z.Work;
      for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++)
        for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) {
          if (!inside(x, z)) continue;
          const i = idx(x, z), s = this.structAt(x, z);
          if (tool === 'clear') {
            if (s?.kind === 'hall' || s?.kind === 'outpost') add(x, z, `The ${KINDS[s.kind].name.toLowerCase()} has to stay`, 0);
            else if (s || this.road[i] || this.zone[i]) add(x, z, '', 0);
            continue;
          }
          if (this.road[i] || (s && !isZoned(s.kind)) || this.terrain[i] === T.Water || this.terrain[i] === T.Ford) continue;
          const bad = this.groundProblem(x, z);
          if (bad) add(x, z, bad, 0);
          else if (this.roadNear(x, z) < 0) add(x, z, 'Zones must be within 2 tiles of a road', 0);
          else if (this.zone[i] !== want) add(x, z, '', ZONE_COST);
        }
      if (!p.tiles.length) p.why = tool === 'clear' ? 'Nothing to clear here' : 'Nothing to zone here';
      return p;
    }

    // Single buildings follow the end of the drag.
    const def = KINDS[tool];
    const ox = x1 - Math.floor((def.size - 1) / 2), oz = z1 - Math.floor((def.size - 1) / 2);
    let problem = '';
    for (let dz = 0; dz < def.size; dz++)
      for (let dx = 0; dx < def.size; dx++) {
        const x = ox + dx, z = oz + dz;
        if (!inside(x, z)) { problem ||= 'Off the edge of the map'; continue; }
        const i = idx(x, z), s = this.structAt(x, z);
        problem ||= this.groundProblem(x, z);
        if (this.terrain[i] === T.Water || this.terrain[i] === T.Ford) problem ||= 'Needs dry land';
        if (this.road[i]) problem ||= 'A road is in the way';
        if (s && !isZoned(s.kind)) problem ||= 'A building is in the way';
      }
    if (this.roadNear(ox, oz, def.size) < 0) problem ||= 'Must be within 2 tiles of a road, which carries the power';
    for (let dz = 0; dz < def.size; dz++)
      for (let dx = 0; dx < def.size; dx++) if (inside(ox + dx, oz + dz)) add(ox + dx, oz + dz, problem, 0);
    if (!problem) p.cost = def.cost;
    return p;
  }

  private groundProblem(x: number, z: number): string {
    if (this.terrain[idx(x, z)] === T.Mountain) return 'Too steep to build on';
    const s = sectorAt(x, z);
    if (s === HIVE_SECTOR && this.hive.open) {
      const [hx, hz] = sectorCentre(s);
      return Math.hypot(x + 0.5 - hx, z + 0.5 - hz) < HEART_ROOM ? 'Too close to the heart' : '';
    }
    if (this.owners[s] !== Owner.City) return this.siege < BREAKOUT ? `The city cannot spread until it has survived siege ${BREAKOUT}` : `Claim ${SECTOR_DEFS[s].name} before building there`;
    return '';
  }

  /** Carries out a plan. Returns a reason if nothing was built. */
  apply(p: Plan): string {
    const good = p.tiles.filter((t) => t.ok);
    if (!good.length) return p.why || 'Nothing to build';
    if (p.cost > this.money) return `That costs $${p.cost}, and you have $${Math.floor(this.money)}`;
    const u: UndoStep = { structs: [], roads: [], zones: [], walls: [], cost: p.cost };
    const setZone = (i: number, k: number) => {
      if (this.zone[i] !== k) { u.zones.push([i, this.zone[i]]); this.zone[i] = k; }
    };
    const razeZoned = (x: number, z: number) => {
      const s = this.structAt(x, z);
      if (s && isZoned(s.kind)) this.removeStruct(s);
    };

    switch (p.tool) {
      case 'road': case 'avenue':
        for (const { x, z } of good) {
          const i = idx(x, z), lay = p.tool === 'avenue' ? 2 : 1;
          if (this.road[i] >= lay) continue;
          setZone(i, 0);
          const s = this.structAt(x, z);
          u.roads.push([i, this.road[i]]);
          this.road[i] = lay;
          if (s?.kind === 'wall') {
            this.removeStruct(s);
            this.addStruct('gate', x, z);
            u.walls.push(i);
          }
        }
        break;
      case 'wall':
        for (const { x, z } of good) {
          const i = idx(x, z);
          if (this.at[i]) continue;
          setZone(i, 0);
          u.structs.push(this.addStruct(this.road[i] ? 'gate' : 'wall', x, z).id);
        }
        break;
      case 'zoneHome': case 'zoneShop': case 'zoneWork': {
        const k = p.tool === 'zoneHome' ? Z.Home : p.tool === 'zoneShop' ? Z.Shop : Z.Work;
        for (const { x, z } of good) { razeZoned(x, z); setZone(idx(x, z), k); }
        break;
      }
      case 'clear':
        for (const { x, z } of good) {
          const i = idx(x, z), s = this.structAt(x, z);
          if (s) {
            this.money += Math.round(KINDS[s.kind].cost * 0.5 * (s.hp / s.max));
            this.removeStruct(s);
            // Clearing a building keeps its road and zone; clear again to remove those.
            if (!isZoned(s.kind)) continue;
          }
          this.zone[i] = 0;
          this.road[i] = 0;
        }
        this.undoStep = null;
        this.touch();
        this.refresh();
        return '';
      default: {
        for (const { x, z } of good) { razeZoned(x, z); setZone(idx(x, z), 0); }
        u.structs.push(this.addStruct(p.tool, good[0].x, good[0].z).id);
      }
    }
    this.money -= p.cost;
    this.undoStep = u;
    this.touch();
    this.refresh();
    return '';
  }

  get canUndo() { return this.undoStep !== null; }

  /** Takes back the last thing built, at full price. Anything damaged or destroyed since is not refunded. */
  undo() {
    const u = this.undoStep;
    if (!u) return;
    this.undoStep = null;
    let refund = u.cost;
    for (const id of u.structs) {
      const s = this.structs[id];
      if (!s || s.hp < s.max) refund -= s ? KINDS[s.kind].cost * (1 - s.hp / s.max) : 0;
      if (s) this.removeStruct(s);
      else refund = 0;
    }
    for (const i of u.walls) {
      const s = this.structAt(i % N, (i / N) | 0);
      if (s?.kind === 'gate') { this.removeStruct(s); this.addStruct('wall', i % N, (i / N) | 0); }
    }
    for (const [i, was] of u.roads) this.road[i] = was;
    for (const [i, k] of u.zones) {
      const s = this.structAt(i % N, (i / N) | 0);
      if (s && isZoned(s.kind)) this.removeStruct(s);
      this.zone[i] = k;
    }
    this.money += Math.max(0, Math.round(refund));
    this.touch();
    this.refresh();
  }

  claimCost(s: number) {
    return KINDS.outpost.cost * (this.owners[s] === Owner.Hive ? 2 : 1);
  }

  /** Outposts the city may still found. */
  get claims(): number {
    if (this.siege < BREAKOUT) return 0;
    let held = -1;
    for (const o of this.owners) if (o === Owner.City) held++;
    return Math.max(0, 1 + Math.floor((this.siege - BREAKOUT) / CLAIM_EVERY) - held);
  }

  claimProblem(s: number): string {
    if (this.owners[s] === Owner.City) return 'Already yours';
    if (s === HIVE_SECTOR) return 'No outpost can stand here while the hive lives';
    if (this.siege < BREAKOUT) return `Survive siege ${BREAKOUT} to break out of ${SECTOR_DEFS[HOME_SECTOR].name}`;
    if (!this.claims) return `Your next outpost comes after siege ${this.siege + CLAIM_EVERY - ((this.siege - BREAKOUT) % CLAIM_EVERY)}`;
    let next = false;
    for (let o = 0; o < this.owners.length; o++) if (this.owners[o] === Owner.City && sectorsTouch(o, s)) next = true;
    if (!next) return 'Claim a neighbouring sector first';
    if (this.attacking) return 'Settlers will not leave during an attack';
    if (this.money < this.claimCost(s)) return `Needs $${this.claimCost(s)}`;
    return '';
  }

  claim(s: number): string {
    const problem = this.claimProblem(s);
    if (problem) return problem;
    this.money -= this.claimCost(s);
    const burned = this.owners[s] === Owner.Hive;
    this.owners[s] = Owner.City;
    const [x, z] = sectorCentre(s);
    // Roads or walls from an earlier outpost may still be standing on the site.
    for (let dz = -1; dz <= 0; dz++) for (let dx = -1; dx <= 0; dx++) {
      const old = this.structAt(x + dx, z + dz);
      if (old) this.removeStruct(old);
      this.road[idx(x + dx, z + dz)] = 0;
      this.zone[idx(x + dx, z + dz)] = 0;
    }
    this.addStruct('outpost', x - 1, z - 1);
    this.undoStep = null;
    this.refresh();
    this.say(burned ? `The blight in ${SECTOR_DEFS[s].name} has been burned out.` : `${SECTOR_DEFS[s].name} is yours. Run a road to it.`, 'good');
    return '';
  }

  towerWait(s: Struct): string {
    if (s.level >= MAX_TOWER) return 'Already at its best';
    return this.siege >= TOWER_WAVE[s.level + 1] ? '' : `Level ${s.level + 1} opens after siege ${TOWER_WAVE[s.level + 1]}`;
  }

  towerCost(s: Struct): number {
    return Math.round((KINDS[s.kind].cost * TOWER_UP.cost * s.level) / 10) * 10;
  }

  /** Improves a tower by one level. Returns a reason if it cannot. */
  improve(s: Struct): string {
    if (!isWeapon(s.kind)) return 'Only towers can be improved';
    const later = this.towerWait(s);
    if (later) return later;
    const cost = this.towerCost(s);
    if (this.money < cost) return `Needs $${cost}`;
    this.money -= cost;
    const frac = s.hp / s.max;
    s.level++;
    s.max = this.maxHp(s.kind, s.level);
    s.hp = s.max * frac;
    this.undoStep = null;
    this.touch();
    this.refresh();
    return '';
  }

  range(s: Struct): number {
    if (!isWeapon(s.kind)) return 0;
    const step = s.kind === 'mortar' ? 2 : 1;
    return (WEAPONS[s.kind].range + (s.level - 1) * TOWER_UP.range * step) * (this.techs.has('optics') ? 1.15 : 1);
  }

  usesAmmo(s: Struct): boolean { return s.kind in MAGAZINE; }

  /** Index into AGES that the city has grown into. */
  get age(): number {
    let a = 0;
    while (a + 1 < AGES.length && this.people >= AGES[a + 1].people) a++;
    return a;
  }

  setPolicy(id: PolicyId, on: boolean) {
    this.policies[id] = on;
    this.refresh();
  }

  techProblem(id: TechId): string {
    const t = TECHS.find((x) => x.id === id)!;
    if (this.techs.has(id)) return 'Known';
    if (this.siege < t.wave) return `After siege ${t.wave}`;
    if (this.age < t.age) return `Needs ${AGES[t.age].people.toLocaleString('en')} people`;
    if (this.money < t.cost) return `Needs $${t.cost.toLocaleString('en')}`;
    return '';
  }

  research(id: TechId): string {
    const why = this.techProblem(id);
    if (why) return why;
    this.money -= TECHS.find((x) => x.id === id)!.cost;
    this.techs.add(id);
    for (const s of this.structs) {
      if (!s) continue;
      const frac = s.hp / s.max;
      s.max = this.maxHp(s.kind, s.level);
      s.hp = s.max * frac;
    }
    this.undoStep = null;
    this.touch();
    this.refresh();
    return '';
  }

  marchProblem(): string {
    if (this.won) return 'The hive is already dead';
    if (this.hive.open) return 'The way is already open';
    if (!this.techs.has('expedition')) return 'Research the expedition force first';
    if (this.attacking) return 'Wait until this siege is over';
    let near = false;
    this.owners.forEach((o, s) => { if (o === Owner.City && sectorsTouch(s, HIVE_SECTOR)) near = true; });
    if (!near) return `Hold ${SECTOR_DEFS[HIVE_SECTOR - 1].name} or ${SECTOR_DEFS[HIVE_SECTOR + SECTORS].name} first`;
    if (this.money < MARCH_COST) return `Needs $${MARCH_COST.toLocaleString('en')}`;
    return '';
  }

  /** Opens the Maw for building. From here on the city wins by bringing its own towers within range of the heart. */
  march(): string {
    const why = this.marchProblem();
    if (why) return why;
    this.money -= MARCH_COST;
    this.hive.open = true;
    this.touch();
    this.say('The Maw is open. Run a road in and bring your towers up to the heart.', 'good');
    return '';
  }

  /** Towers with nothing else to shoot at fire on the heart. It is only exposed between sieges. */
  private batter() {
    const [hx, hz] = sectorCentre(HIVE_SECTOR), haste = this.policies.conscription ? 1.25 : 1;
    for (const s of this.structs) {
      if (!s || !isWeapon(s.kind)) continue;
      const x = s.x + 0.5, z = s.z + 0.5, d = Math.hypot(hx - x, hz - z);
      // The nest is a couple of tiles across, so its edge is what has to be in range.
      if (d - 2.5 > this.range(s) || d > HEART_REACH || s.power <= 0) continue;
      s.cool -= DT * s.power * haste;
      if (s.cool > 0 || (s.kind !== 'arc' && s.ammo <= 0)) continue;
      const w = WEAPONS[s.kind], tx = hx - ((hx - x) / d) * 1.6, tz = hz - ((hz - z) / d) * 1.6;
      s.cool = w.cooldown;
      s.aim = Math.atan2(hx - x, hz - z);
      if (s.kind === 'gun') this.emit({ k: 'shot', x, z, tx, tz });
      else if (s.kind === 'arc') this.emit({ k: 'arc', pts: [x, z, tx, tz] });
      else {
        this.shells.push({ x: tx, z: tz, t: WEAPONS.mortar.flight, damage: 0 });
        this.emit({ k: 'shell', x, z, tx, tz, time: WEAPONS.mortar.flight });
      }
      if (s.kind !== 'arc') s.ammo = Math.max(0, s.ammo - 1 / this.magazine(s.kind));
      this.hive.heart -= w.damage * (1 + (s.level - 1) * TOWER_UP.damage) * HEART_HIT[s.kind];
      if (this.hive.heart <= 0) { this.breakHeart(); return; }
    }
  }

  private breakHeart() {
    const h = this.hive;
    h.hearts--;
    h.heart = HEART_HP;
    if (h.hearts <= 0) { h.heart = 0; this.winGame(); return; }
    this.callSiege(Math.min(MAX_CREATURES - 200, Math.round(this.nextSize * HEART_RAGE)));
    this.raging = true;
    this.say(`A heart has burst! ${h.hearts} still ${h.hearts === 1 ? 'beats' : 'beat'}, and the hive is furious.`, 'good');
  }

  private magazine(k: 'gun' | 'mortar') { return MAGAZINE[k] * (this.techs.has('magazines') ? 1.6 : 1); }

  get rebuildCost() {
    return this.lost.reduce((n, l) => n + KINDS[l.kind].cost, 0);
  }

  /** Puts back defences and power lost in earlier attacks, as far as the money goes. */
  rebuild(): number {
    let done = 0;
    const left: Lost[] = [];
    for (const l of this.lost) {
      const def = KINDS[l.kind];
      let free = true;
      for (let dz = 0; dz < def.size; dz++)
        for (let dx = 0; dx < def.size; dx++) {
          const s = this.structAt(l.x + dx, l.z + dz);
          if ((s && !isZoned(s.kind)) || (this.road[idx(l.x + dx, l.z + dz)] && l.kind !== 'gate')) free = false;
        }
      if (!free || this.groundProblem(l.x, l.z)) continue;
      if (this.money < def.cost) { left.push(l); continue; }
      for (let dz = 0; dz < def.size; dz++)
        for (let dx = 0; dx < def.size; dx++) {
          const s = this.structAt(l.x + dx, l.z + dz);
          if (s) this.removeStruct(s);
          this.zone[idx(l.x + dx, l.z + dz)] = 0;
        }
      this.money -= def.cost;
      this.addStruct(l.kind === 'gate' && !this.road[idx(l.x, l.z)] ? 'wall' : l.kind, l.x, l.z);
      done++;
    }
    this.lost = left;
    this.undoStep = null;
    this.refresh();
    return done;
  }

  // ---------------------------------------------------------------- city

  private refresh() {
    this.wire();
    this.traffic.update(this);
    this.census();
    this.rebuildFlow();
  }

  /** Power runs along roads: each connected stretch of road is one grid. Towers are served first. */
  private wire() {
    this.wiringDirty = false;
    this.net.fill(-1);
    const stack: number[] = [];
    let nets = 0;
    for (let i = 0; i < TILES; i++) {
      if (!this.road[i] || this.net[i] >= 0) continue;
      stack.push(i);
      this.net[i] = nets;
      while (stack.length) {
        const c = stack.pop()!;
        const x = c % N, z = (c / N) | 0;
        for (let k = 0; k < 4; k++) {
          const nx = x + DX[k], nz = z + DZ[k];
          if (!inside(nx, nz)) continue;
          const j = idx(nx, nz);
          if (this.road[j] && this.net[j] < 0) { this.net[j] = nets; stack.push(j); }
        }
      }
      nets++;
    }
    const supply = new Float32Array(nets), towers = new Float32Array(nets), zones = new Float32Array(nets);
    this.supply = 0;
    this.demandPower = 0;
    for (const s of this.structs) {
      if (!s || isBarrier(s.kind)) continue;
      const r = this.roadNear(s.x, s.z, s.size);
      s.net = r < 0 ? -1 : this.net[r];
      const make = this.output(s), use = this.usage(s);
      this.supply += make;
      this.demandPower += use;
      if (s.net < 0) continue;
      supply[s.net] += make;
      if (KINDS[s.kind].power) towers[s.net] += use;
      else zones[s.net] += use;
    }
    for (const s of this.structs) {
      if (!s) continue;
      const before = s.power;
      if (s.net < 0) s.power = this.output(s) > 0 ? 1 : 0;
      else if (KINDS[s.kind].power) s.power = supply[s.net] <= 0 ? 0 : Math.min(1, supply[s.net] / Math.max(0.01, towers[s.net]));
      else if (isZoned(s.kind)) {
        const spare = Math.max(0, supply[s.net] - towers[s.net]);
        const share = spare / Math.max(0.01, zones[s.net]);
        s.power = share >= 1 || hash01(s.id) < share ? 1 : 0;
      } else s.power = 1;
      if (before > 0 !== s.power > 0) this.version++;
    }
  }

  output(s: Struct): number {
    const base = KINDS[s.kind].supply ?? 0;
    return s.kind === 'turbine' ? base * (SECTOR_DEFS[sectorAt(s.x, s.z)].perk === 'wind' ? 2 : 1) * (this.techs.has('turbines') ? 1.6 : 1) : base;
  }

  usage(s: Struct): number {
    if (isZoned(s.kind)) return ZONE_POWER[s.level] * (this.policies.rationing ? 0.6 : 1);
    const base = KINDS[s.kind].power ?? 0;
    return isWeapon(s.kind) ? base * (1 + (s.level - 1) * TOWER_UP.power) * (this.techs.has('grid') ? 0.6 : 1) : base;
  }

  residents(s: Struct): number {
    return Math.round(PEOPLE[s.level] * (SECTOR_DEFS[sectorAt(s.x, s.z)].perk === 'farm' ? 1.25 : 1));
  }

  private census() {
    let people = 0, shop = 0, work = 0, ore = 0, upkeep = 0, waste = 0, homesLit = 0;
    this.waste.fill(0);
    for (const s of this.structs) {
      if (!s) continue;
      upkeep += KINDS[s.kind].upkeep;
      const lit = s.power > 0;
      if (s.kind === 'home') { const n = this.residents(s); people += n; if (lit) homesLit += n; }
      else if (s.kind === 'shop') shop += lit ? SHOP_JOBS[s.level] : 0;
      else if (s.kind === 'work') {
        const n = lit ? WORK_JOBS[s.level] : 0;
        work += n;
        if (SECTOR_DEFS[sectorAt(s.x, s.z)].perk === 'ore') ore += n;
      }
      const w = (KINDS[s.kind].waste ?? 0) * (s.kind === 'work' ? s.level : 1) * (this.techs.has('filters') ? 0.5 : 1);
      if (w > 0) {
        waste += w;
        const r = s.kind === 'coal' ? 9 : 4, cx = s.x + s.size / 2, cz = s.z + s.size / 2;
        for (let z = Math.floor(cz - r); z <= cz + r; z++)
          for (let x = Math.floor(cx - r); x <= cx + r; x++) {
            if (!inside(x, z)) continue;
            const d = Math.hypot(x + 0.5 - cx, z + 0.5 - cz);
            if (d < r) this.waste[idx(x, z)] += (s.kind === 'coal' ? 1.2 : 0.22 * s.level) * (1 - d / r);
          }
      }
    }
    let roads = 0;
    for (let i = 0; i < TILES; i++) roads += this.road[i] === 2 ? 3 : this.road[i];
    const jobs = shop + work;
    const staffed = jobs ? Math.min(1, people / jobs) : 0;
    this.people = people;
    this.jobs = jobs;
    this.shopJobs = shop;
    this.wasteTotal = waste + people * 0.02;
    // Jams cost money: late workers and late goods.
    const gross = (homesLit * TAX.home + (shop * TAX.shop + (work + ore * 0.5) * TAX.work) * staffed) * (0.35 + 0.65 * this.traffic.flow) / (1 + people / CROWD);
    const kept = (this.policies.conscription ? 0.8 : 1) * (this.policies.curfew && this.attacking ? 0.5 : 1);
    this.income = gross * kept - upkeep - roads * 0.15;
    // New arrivals come even without jobs at first, so a small town can always restart.
    this.want.home = jobs * 1.05 + 40 - people;
    this.want.shop = people * 0.4 + 6 - shop;
    this.want.work = people * 0.65 + 6 - work;
  }

  private growAt(i: number) {
    const kind: Kind = this.zone[i] === Z.Home ? 'home' : this.zone[i] === Z.Shop ? 'shop' : 'work';
    this.addStruct(kind, i % N, (i / N) | 0);
  }

  private grow() {
    if (this.supply - this.demandPower < -2) return;
    const empty: number[][] = [[], [], [], []];
    for (let i = 0; i < TILES; i++) {
      if (this.zone[i] && !this.at[i] && this.roadNear(i % N, (i / N) | 0) >= 0) empty[this.zone[i]].push(i);
    }
    const kinds: [Z, Kind, number][] = [
      [Z.Home, 'home', this.want.home], [Z.Shop, 'shop', this.want.shop], [Z.Work, 'work', this.want.work],
    ];
    for (const [z, kind, want] of kinds) {
      if (want <= 0) continue;
      const tries = this.rng.next() < 0.3 ? 1 + Math.min(2, Math.floor(this.people / 1200)) : 0;
      for (let n = 0; n < tries; n++) {
        if (empty[z].length) {
          const k = this.rng.int(empty[z].length);
          this.growAt(empty[z][k]);
          empty[z].splice(k, 1);
          continue;
        }
        // No free land: build upwards instead.
        const s = this.structs[this.rng.int(this.structs.length)];
        if (s && s.kind === kind) this.upgrade(s);
      }
    }
    for (let n = 0; n < 2; n++) {
      const s = this.structs[this.rng.int(this.structs.length)];
      if (s && isZoned(s.kind)) {
        const want = s.kind === 'home' ? this.want.home : s.kind === 'shop' ? this.want.shop : this.want.work;
        if (want > 0) this.upgrade(s);
      }
    }
  }

  private upgrade(s: Struct) {
    if (this.growthBlock(s)) return;
    const frac = s.hp / s.max;
    s.level++;
    s.max = this.maxHp(s.kind, s.level);
    s.hp = s.max * frac;
    this.touch();
  }

  /** Why a zoned building is not growing, or '' when it can. */
  growthBlock(s: Struct): string {
    if (s.level >= 3) return 'Fully grown';
    if (s.power <= 0) return 'No power';
    if (this.policies.rationing) return 'Held back by power rationing';
    if (s.kind === 'home' && this.waste[idx(s.x, s.z)] > 0.35) return 'Too much pollution nearby';
    if (this.people < LEVEL_PEOPLE[s.level]) return `Grows once the city reaches ${LEVEL_PEOPLE[s.level]} people`;
    if (s.hp < s.max * 0.9) return 'Damaged';
    return '';
  }

  // ---------------------------------------------------------------- hive

  /** How many creatures the next siege will bring, given how much waste the city makes. */
  get nextSize() {
    const full = Math.min(MAX_CREATURES - 200, siegeBase(this.siege + 1) * (1 + this.wasteTotal / 250));
    return Math.round(full * (1 - HEART_LOSS * (HIVE_HEARTS - this.hive.hearts)));
  }

  /** How far through the current siege we are. */
  get progress() {
    return { sent: this.tally.sent, left: this.spawnLeft + this.count };
  }

  peopleIn(sector: number): number {
    let n = 0;
    for (const s of this.structs) if (s?.kind === 'home' && sectorAt(s.x, s.z) === sector) n += this.residents(s);
    return n;
  }

  nests(): number[] {
    const out: number[] = [];
    this.owners.forEach((o, s) => { if (o === Owner.Hive) out.push(s); });
    return out;
  }

  /** Expected route from each nest, following the same field the horde uses. */
  routes(): number[][] {
    return this.nests().map((s) => {
      const [x, z] = sectorCentre(s);
      return this.ground.trace(idx(x, z));
    });
  }

  private rebuildFlow() {
    this.flowDirty = false;
    this.flowAge = 0;
    const enter = new Uint16Array(TILES), climb = new Uint16Array(TILES);
    const solid = new Uint8Array(TILES), climbSolid = new Uint8Array(TILES);
    const goals = new Map<number, number>();
    for (let i = 0; i < TILES; i++) {
      const t = this.terrain[i];
      let c = this.road[i] === 2 ? PATH.avenue : this.road[i] ? PATH.road
        : t === T.Grass ? PATH.grass : t === T.Forest ? PATH.forest : t === T.Ford ? PATH.ford : 0;
      let cc = c;
      const v = this.at[i];
      if (v) {
        const s = this.structs[v - 1]!;
        solid[i] = 1;
        const through = Math.min(1200, Math.round(PATH.wallBase + s.hp * PATH.wallPerHp));
        c += through;
        if (isBarrier(s.kind)) cc += PATH.climb;
        else {
          cc = c;
          climbSolid[i] = 1;
          const lure = KINDS[s.kind].lure;
          if (lure !== undefined) goals.set(i, lure);
        }
      }
      enter[i] = c;
      climb[i] = cc;
    }
    this.ground.build(enter, solid, goals);
    this.climbing.build(climb, climbSolid, goals);
  }

  private spawn(n: number, breaker = false) {
    const nests = this.nests();
    for (let k = 0; k < n && this.count < MAX_CREATURES; k++) {
      const [sx, sz] = sectorCentre(nests[this.rng.int(nests.length)]);
      const a = this.rng.next() * Math.PI * 2, r = Math.sqrt(this.rng.next()) * 5;
      const i = this.count++;
      this.cx[i] = this.px[i] = sx + Math.cos(a) * r;
      this.cz[i] = this.pz[i] = sz + Math.sin(a) * r;
      this.vx[i] = this.vz[i] = 0;
      const roll = this.rng.next(), h = this.hive;
      const b = breaker ? Breed.Breaker : roll < h.climb ? Breed.Climber
        : roll < h.climb + h.shell ? Breed.Shelled : roll < h.climb + h.shell + h.run ? Breed.Runner : Breed.Plain;
      this.breed[i] = b;
      this.chp[i] = CREATURE.hp * (1 + this.siege * CREATURE.hpGrowth) * BREEDS[b].hp;
      this.cid[i] = this.nextCid++;
      this.onWall[i] = this.walled[i] = 0;
    }
  }

  /** Starts the next siege now, optionally with a given number of creatures. */
  callSiege(size?: number) {
    if (this.attacking || this.over || this.won) return;
    this.attacking = true;
    this.attackStart = this.time;
    this.spawnLeft = size ?? this.nextSize;
    this.spawnWait = 0;
    // Scouts still on the map count as part of the siege.
    this.tally = { sent: this.spawnLeft + this.count, killed: 0, lost: 0, people: 0, walled: 0, damage: { gun: 0, arc: 0, mortar: 0 } };
    this.dry = 0;
    this.breakers = this.siege + 1 >= BREAKER_FROM ? Math.max(+((this.siege + 1) % BIG_EVERY === 0), Math.floor(this.spawnLeft / BREAKER_EVERY)) : 0;
    this.report = null;
    this.say(`Siege ${this.siege + 1}: ${this.spawnLeft.toLocaleString('en')} creatures are leaving the hive.`, 'bad');
  }

  private endSiege() {
    this.attacking = false;
    this.siege++;
    this.nextSiege = this.time + SIEGE_GAP_DAYS * DAY;
    this.scouted = false;
    const { climb, shell, run } = this.hive;
    const share = this.tally.sent ? this.tally.walled / this.tally.sent : 0;
    this.learn(share, this.tally.damage);
    this.report = {
      n: this.siege, killed: this.tally.killed, sent: this.tally.sent, lost: this.tally.lost, lostPeople: this.tally.people,
      before: { climb, shell, run }, after: { climb: this.hive.climb, shell: this.hive.shell, run: this.hive.run },
      wallShare: share, damage: { ...this.tally.damage }, heart: this.raging,
    };
    this.raging = false;
    if (this.siege === BREAKOUT) this.say('You have broken out! Your first outpost can now be founded in a neighbouring sector.', 'good');
    else if (this.siege > BREAKOUT && (this.siege - BREAKOUT) % CLAIM_EVERY === 0 && this.claims) this.say('The city can found another outpost.', 'good');
    if (BLIGHT_AT.includes(this.siege) || (this.siege > BREAKOUT && (this.siege - BREAKOUT) % BLIGHT_EVERY === 0)) this.spreadBlight();
  }

  private winGame() {
    this.won = true;
    this.attacking = false;
    while (this.count) {
      this.emit({ k: 'die', x: this.cx[this.count - 1], z: this.cz[this.count - 1], breed: this.breed[this.count - 1] });
      this.drop(this.count - 1);
    }
    this.owners.forEach((o, s) => { if (o === Owner.Hive) this.owners[s] = Owner.None; });
    this.report = null;
    this.touch();
    this.say('The hive is dead.', 'good');
  }

  /** The hive answers whichever single thing hurt it most. Spread the work evenly and it learns nothing. */
  private learn(share: number, hits: Record<Weapon, number>) {
    const h = this.hive, total = hits.gun + hits.arc + hits.mortar || 1;
    const pressure: [Trait, number][] = [
      ['climb', share / 0.2], ['shell', hits.gun / total / 0.4], ['run', hits.mortar / total / 0.7],
    ];
    pressure.sort((a, b) => b[1] - a[1]);
    const [top, force] = pressure[0];
    const pct = (n: number) => `${Math.round(n * 100)}%`;
    for (const [t] of pressure) if (t !== top || force < 0.8) h[t] = Math.max(0, h[t] - 0.05);
    if (force < 0.8) {
      h.note = share + hits.gun + hits.mortar + hits.arc <= 0
        ? 'It walked straight in. It sees no need to change yet.'
        : 'No single defence stood out, so it learned nothing new. Its old tricks are fading.';
      return;
    }
    h[top] += (0.08 + 0.08 * Math.min(2, force)) * Math.min(1, this.siege / SLOW_LEARNER);
    const sum = h.climb + h.shell + h.run;
    if (sum > MAX_BRED) for (const [t] of pressure) h[t] *= MAX_BRED / sum;
    h.note = top === 'climb' ? `Your walls stopped ${pct(share)} of the last horde, so it is breeding climbers.`
      : top === 'shell' ? `Guns did ${pct(hits.gun / total)} of the damage, so it is growing armoured shells. Arcs and mortars still hurt them.`
      : `Mortars did ${pct(hits.mortar / total)} of the damage, so it is breeding runners that outpace the shells. Guns and arcs still hurt them.`;
  }

  private spreadBlight() {
    const open: number[] = [];
    for (let s = 0; s < this.owners.length; s++)
      if (this.owners[s] === Owner.None && this.nests().some((h) => sectorsTouch(h, s))) open.push(s);
    if (!open.length) return;
    const s = open[this.rng.int(open.length)];
    this.owners[s] = Owner.Hive;
    this.version++;
    this.say(`Blight has taken ${SECTOR_DEFS[s].name}. Attacks can now start there too.`, 'bad');
  }

  private say(text: string, tone: 'info' | 'good' | 'bad') {
    this.events.push({ k: 'msg', text, tone });
  }

  private emit(e: SimEvent) {
    if (this.events.length < 600) this.events.push(e);
  }

  // ---------------------------------------------------------------- tick

  /** Advances the game by one fixed step. The camera never affects this, so battles come out the same unwatched. */
  tick() {
    if (this.over) return;
    this.time += DT;
    this.money += (this.income / DAY) * DT;

    this.slow += DT;
    if (this.slow >= 1) {
      this.slow -= 1;
      if (!this.attacking) {
        this.grow();
        this.repair(0.025);
      } else if (this.techs.has('crews')) this.repair(0.008);
      this.wire();
      this.traffic.update(this);
      this.resupply();
      this.census();
    } else if (this.wiringDirty) this.wire();

    this.flowAge += DT;
    // In calm the field only feeds the predicted-route line, so it can lag.
    if (this.flowDirty && this.flowAge > (this.count || this.attacking ? 0.5 : 3)) this.rebuildFlow();

    if (!this.attacking) {
      if (!this.won && !this.hive.open && !this.scouted && this.nextSiege - this.time < 1.6 * DAY) {
        this.scouted = true;
        this.spawn(5);
        this.say(this.hive.climb > 0.05 ? 'Scouts sighted. Some of them have climbing claws.' : this.hive.shell > 0.05 ? 'Scouts sighted. Some of them are armoured.' : this.hive.run > 0.05 ? 'Scouts sighted. Some of them are very fast.' : 'Scouts sighted near the hive.', 'info');
      }
      if (!this.won && this.time >= this.nextSiege) this.callSiege();
    } else {
      this.spawnWait -= DT;
      if (this.spawnLeft > 0 && this.spawnWait <= 0) {
        this.spawnWait = 0.25;
        const n = Math.min(this.spawnLeft, Math.max(2, Math.ceil(this.tally.sent / 60)));
        this.spawnLeft -= n;
        // Breakers walk in the middle of the column, with cover ahead of them.
        const due = this.breakers > 0 && this.spawnLeft < this.tally.sent * 0.7 ? 1 : 0;
        this.breakers -= due;
        this.spawn(n - due);
        if (due) this.spawn(1, true);
      }
      if (this.time - this.attackStart > SIEGE_TIMEOUT) {
        while (this.count) this.drop(this.count - 1);
        this.spawnLeft = 0;
      }
    }

    if (this.hive.open && !this.attacking && !this.won) this.batter();
    if (this.count || this.shells.length) {
      this.moveCreatures();
      this.fire();
    }
    if (this.attacking && this.spawnLeft <= 0 && this.count === 0) this.endSiege();
  }

  private repair(share: number) {
    for (const s of this.structs) if (s && s.hp < s.max) s.hp = Math.min(s.max, s.hp + s.max * share);
  }

  private resupply() {
    const rate = RESUPPLY * (this.techs.has('drills') ? 1.5 : 1);
    for (const s of this.structs)
      if (s && s.ammo < 1 && this.usesAmmo(s)) s.ammo = Math.min(1, s.ammo + rate * this.traffic.supplyRate(this, s));
  }

  private moveCreatures() {
    const { cx, cz, px, pz, vx, vz, head, link, crowd } = this;
    head.fill(-1);
    crowd.fill(0);
    for (let i = 0; i < this.count; i++) {
      const t = idx(cx[i] | 0, cz[i] | 0);
      link[i] = head[t];
      head[t] = i;
      crowd[t]++;
    }
    for (let i = 0; i < this.count; i++) {
      px[i] = cx[i];
      pz[i] = cz[i];
      const x = cx[i] | 0, z = cz[i] | 0, t = z * N + x;
      const kind = this.breed[i], stats = BREEDS[kind], climber = kind === Breed.Climber;
      const field = climber ? this.climbing : this.ground;
      let to = field.next[t];
      if (field.dist[t] === UNREACHED) to = -1;

      // Attack whatever solid thing stands on this tile or the next one.
      const blockHere = this.blocker(t, climber);
      const blockNext = to >= 0 ? this.blocker(to, climber) : null;
      const target = blockHere ?? blockNext;
      const here = this.at[t] ? this.structs[this.at[t] - 1] : null;
      this.onWall[i] = climber && here && isBarrier(here.kind) ? 1 : 0;
      if (climber && to >= 0 && this.at[to] && !this.walled[i] && isBarrier(this.structs[this.at[to] - 1]!.kind)) {
        this.walled[i] = 1;
        this.tally.walled++;
      }

      let gx = 0, gz = 0;
      if (to >= 0) {
        const lane = hash01(this.cid[i]);
        gx = (to % N) + 0.5 + (lane - 0.5) * 0.8 - cx[i];
        gz = ((to / N) | 0) + 0.5 + (hash01(this.cid[i] + 7777) - 0.5) * 0.8 - cz[i];
        const l = Math.hypot(gx, gz) || 1;
        gx /= l;
        gz /= l;
      }
      let speed = CREATURE.speed * stats.speed * (0.85 + 0.3 * hash01(this.cid[i] + 31));
      if (!this.road[t]) speed *= this.terrain[t] === T.Grass ? 0.7 : 0.5;
      else if (this.road[t] === 2) speed *= 1.15;
      if (this.onWall[i]) speed *= CREATURE.climbSpeed;

      if (target) {
        const dx = target.x + target.size / 2 - cx[i], dz = target.z + target.size / 2 - cz[i];
        const reach = target.size / 2 + 0.75;
        if (Math.max(Math.abs(dx), Math.abs(dz)) < reach) {
          speed *= 0.15;
          this.hurt(target, CREATURE.dps * stats.dps * DT);
          if (isBarrier(target.kind) && !this.walled[i]) { this.walled[i] = 1; this.tally.walled++; }
        }
      }

      // Spill away from crowded tiles, which spreads a horde out sideways like a liquid.
      let sx = 0, sz = 0;
      const c = crowd[t];
      if (c > 2) {
        if (x > 0) sx += c - crowd[t - 1];
        if (x < N - 1) sx -= c - crowd[t + 1];
        if (z > 0) sz += c - crowd[t - N];
        if (z < N - 1) sz -= c - crowd[t + N];
        const l = Math.hypot(sx, sz);
        const k = l > 0 ? (Math.min(1.1, c * 0.08)) / l : 0;
        // The neighbour differences point towards the emptier side once negated.
        sx *= -k;
        sz *= -k;
      }
      vx[i] += ((gx + sx) * speed - vx[i]) * 0.25;
      vz[i] += ((gz + sz) * speed - vz[i]) * 0.25;
      const nx = cx[i] + vx[i] * DT, nz = cz[i] + vz[i] * DT;
      if (this.canStand(nx, cz[i], t, climber)) cx[i] = nx;
      else vx[i] = 0;
      if (this.canStand(cx[i], nz, t, climber)) cz[i] = nz;
      else vz[i] = 0;
    }
  }

  private blocker(t: number, climber: boolean): Struct | null {
    const v = this.at[t];
    if (!v) return null;
    const s = this.structs[v - 1]!;
    return climber && isBarrier(s.kind) ? null : s;
  }

  private canStand(x: number, z: number, from: number, climber: boolean): boolean {
    if (x < 0.05 || z < 0.05 || x > N - 0.05 || z > N - 0.05) return false;
    const t = idx(x | 0, z | 0);
    if (t === from) return true;
    const k = this.terrain[t];
    if (!this.road[t] && (k === T.Mountain || k === T.Water)) return false;
    return !this.blocker(t, climber);
  }

  private hurt(s: Struct, amount: number) {
    if (s.hp <= 0) return;
    s.hp -= amount;
    if (s.hp > 0) return;
    this.tally.lost++;
    if (s.kind === 'home') this.tally.people += this.residents(s);
    this.emit({ k: 'lost', kind: s.kind, x: s.x, z: s.z, size: s.size });
    this.removeStruct(s);
    if (s.kind === 'hall') {
      this.over = true;
      return;
    }
    if (s.kind === 'outpost') {
      const at = sectorAt(s.x, s.z);
      this.owners[at] = Owner.None;
      this.say(`The outpost in ${SECTOR_DEFS[at].name} has fallen. You have lost the sector.`, 'bad');
    } else if (!isZoned(s.kind)) this.lost.push({ kind: s.kind, x: s.x, z: s.z });
  }

  /** Swaps the last creature into the gap so the arrays stay packed. */
  private drop(i: number) {
    const j = --this.count;
    if (i === j) return;
    for (const a of [this.cx, this.cz, this.px, this.pz, this.vx, this.vz, this.chp, this.cid, this.breed, this.onWall, this.walled])
      a[i] = a[j];
  }

  private nearest(x: number, z: number, range: number, min: number, out: number[], limit: number): number[] {
    out.length = 0;
    const r = Math.ceil(range), tx = x | 0, tz = z | 0;
    const found: [number, number][] = [];
    for (let zz = Math.max(0, tz - r); zz <= Math.min(N - 1, tz + r); zz++)
      for (let xx = Math.max(0, tx - r); xx <= Math.min(N - 1, tx + r); xx++) {
        for (let i = this.head[zz * N + xx]; i >= 0; i = this.link[i]) {
          if (this.chp[i] <= 0) continue;
          const d = (this.cx[i] - x) ** 2 + (this.cz[i] - z) ** 2;
          if (d > range * range || d < min * min) continue;
          if (limit === 1) { if (!found.length || d < found[0][0]) found[0] = [d, i]; }
          else found.push([d, i]);
        }
      }
    if (limit > 1) found.sort((a, b) => a[0] - b[0]);
    for (let k = 0; k < Math.min(limit, found.length); k++) out.push(found[k][1]);
    return out;
  }

  private wound(i: number, amount: number, by: Weapon) {
    const b = BREEDS[this.breed[i]];
    const dealt = Math.min(this.chp[i], amount * (by === 'gun' ? b.gun : by === 'mortar' ? b.mortar : 1));
    this.chp[i] -= dealt;
    this.tally.damage[by] += Math.max(0, dealt);
  }

  private hits: number[] = [];

  private fire() {
    const haste = this.policies.conscription ? 1.25 : 1;
    if (this.count) {
      // The lists were built before movement; creatures move under a seventh of a tile per tick, so they still hold.
      for (const s of this.structs) {
        if (!s || (s.kind !== 'gun' && s.kind !== 'arc' && s.kind !== 'mortar')) continue;
        s.cool -= DT * s.power * haste;
        if (s.cool > 0 || s.power <= 0 || (s.kind !== 'arc' && s.ammo <= 0)) {
          if (s.ammo <= 0 && s.cool <= 0) this.dry += DT;
          continue;
        }
        const range = this.range(s), might = 1 + (s.level - 1) * TOWER_UP.damage;
        const x = s.x + 0.5, z = s.z + 0.5;
        if (s.kind === 'gun') {
          const w = WEAPONS.gun;
          const [i] = this.nearest(x, z, range, 0, this.hits, 1);
          if (i === undefined) { s.cool = 0.15; continue; }
          s.cool = w.cooldown;
          s.aim = Math.atan2(this.cx[i] - x, this.cz[i] - z);
          s.ammo = Math.max(0, s.ammo - 1 / this.magazine('gun'));
          this.wound(i, w.damage * might, 'gun');
          this.emit({ k: 'shot', x, z, tx: this.cx[i], tz: this.cz[i] });
        } else if (s.kind === 'arc') {
          const w = WEAPONS.arc;
          const list = this.nearest(x, z, range, 0, this.hits, w.targets * (this.techs.has('coils') ? 2 : 1));
          if (!list.length) { s.cool = 0.15; continue; }
          s.cool = w.cooldown;
          const pts = [x, z];
          for (const i of list) { this.wound(i, w.damage * might, 'arc'); pts.push(this.cx[i], this.cz[i]); }
          this.emit({ k: 'arc', pts });
        } else {
          const w = WEAPONS.mortar, r = Math.ceil(range);
          let best = 0, bx = 0, bz = 0;
          for (let zz = Math.max(0, s.z - r); zz <= Math.min(N - 1, s.z + r); zz++)
            for (let xx = Math.max(0, s.x - r); xx <= Math.min(N - 1, s.x + r); xx++) {
              const n = this.crowd[zz * N + xx];
              if (!n) continue;
              const d = Math.hypot(xx - s.x, zz - s.z);
              if (d > range || d < w.min) continue;
              // A little per-tower taste stops every mortar choosing the same tile.
              const score = n * (0.6 + 0.8 * hash01(s.id * 977 + zz * N + xx));
              if (score > best) { best = score; bx = xx + 0.5; bz = zz + 0.5; }
            }
          if (!best) { s.cool = 0.3; continue; }
          s.cool = w.cooldown;
          s.aim = Math.atan2(bx - x, bz - z);
          s.ammo = Math.max(0, s.ammo - 1 / this.magazine('mortar'));
          this.shells.push({ x: bx, z: bz, t: w.flight, damage: w.damage * might });
          this.emit({ k: 'shell', x, z, tx: bx, tz: bz, time: w.flight });
        }
      }
    }
    for (let k = this.shells.length - 1; k >= 0; k--) {
      const s = this.shells[k];
      s.t -= DT;
      if (s.t > 0) continue;
      this.shells.splice(k, 1);
      const w = WEAPONS.mortar;
      for (const i of this.nearest(s.x, s.z, w.splash * (this.techs.has('powder') ? 1.3 : 1), 0, this.hits, 200)) this.wound(i, s.damage, 'mortar');
      this.emit({ k: 'boom', x: s.x, z: s.z });
    }
    for (let i = this.count - 1; i >= 0; i--) {
      if (this.chp[i] > 0) continue;
      if (this.attacking) this.tally.killed++;
      this.emit({ k: 'die', x: this.cx[i], z: this.cz[i], breed: this.breed[i] });
      this.drop(i);
    }
  }

  // ---------------------------------------------------------------- saving

  /** Saves the town. Only meaningful in calm: creatures and shells in flight are not stored. */
  save(): SaveData {
    const roads: number[] = [], zones: [number, number][] = [];
    for (let i = 0; i < TILES; i++) {
      if (this.road[i]) roads.push(i);
      if (this.zone[i]) zones.push([i, this.zone[i]]);
    }
    return {
      v: 1, seed: this.seed, rng: this.rng.state, time: this.time, money: this.money, roads, zones,
      structs: this.structs.filter((s) => s !== null).map((s) => [s.kind, s.x, s.z, s.level, s.hp]),
      owners: [...this.owners], hive: { ...this.hive }, siege: this.siege, nextSiege: this.nextSiege, lost: this.lost.slice(),
      avenues: roads.filter((i) => this.road[i] === 2), techs: [...this.techs], policies: { ...this.policies }, won: this.won,
    };
  }

  static load(d: SaveData): Sim {
    const g = new Sim(d.seed, false);
    g.rng.state = d.rng;
    g.time = d.time;
    g.money = d.money;
    for (const i of d.roads) {
      g.road[i] = 1;
      if (g.terrain[i] === T.Mountain) g.terrain[i] = T.Grass;
    }
    for (const i of d.avenues ?? []) g.road[i] = 2;
    for (const t of d.techs ?? []) g.techs.add(t);
    Object.assign(g.policies, d.policies);
    g.won = d.won ?? false;
    for (const [i, k] of d.zones) g.zone[i] = k;
    for (const [kind, x, z, level, hp] of d.structs) g.addStruct(kind, x, z, level).hp = hp;
    g.owners.set(d.owners);
    g.hive = { ...g.hive, ...d.hive };
    // Before the long campaign the hive died after three strikes. Give older towns the new ending in proportion.
    if (d.hive.heart === undefined && !g.won) g.hive.hearts = Math.min(HIVE_HEARTS, (d.hive.hearts ?? 3) + 2);
    g.siege = d.siege;
    g.nextSiege = d.nextSiege;
    g.lost = d.lost.slice();
    g.refresh();
    return g;
  }
}

export function isZoned(k: Kind) {
  return k === 'home' || k === 'shop' || k === 'work';
}
