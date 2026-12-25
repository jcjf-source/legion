import {
  APPEAL, APPEAL_TAX, FARM, FOUNDRY, type Material, FIRE_MEND, FORAGE, GORGE, LANDMARK_APPEAL, LANDMARK_PAY, MARKET, PARK_SOAK, SCHOOL, SERVICES, type ServiceKind, HOME_REACH, MEND, SURPLUS, SITES, START_TIMBER, STONE_WALL, STORE, TIMBER_WALL, TOWER_MATERIAL, type SiteKind,
  AGES, CAMP_FROM, PERK_YIELD, CHARTER, CHARTERS, type Charter, type CharterId, HOME_WASTE, LANDMARK, MAX_ZONED, AVENUE_COST, BIG_EVERY, BLIGHT_AT, BLIGHT_EVERY, BREAKER_EVERY, BREAKOUT, CLAIM_EVERY, HEART_HIT, HEART_HP, HEART_LOSS, HEART_RAGE, HEART_REACH, HEART_ROOM, CROWD, MARCH_COST, TOWER_WAVE, UNLOCK, BREAKER_FROM, BREEDS, BRIDGE_COST, Breed, CREATURE, DAY, DT, gapDays,
  HIVE_HEARTS, HIVE_SECTOR, HOME_SECTOR, KINDS, type Kind, LEVEL_PEOPLE, MAGAZINE, MAX_BRED, MAX_CREATURES,
  MAX_TOWER, N, Owner, PATH, PEOPLE, type PolicyId, RESUPPLY, ROAD_COST, SECTORS, SLOW_LEARNER, SECTOR_DEFS, SHOP_JOBS,
  SIEGE_GAP_DAYS, SIEGE_TIMEOUT, WASTE_RAMP, T, TAX, TECHS, TILES, TOWER_UP, type TechId, type Trait,
  WEAPONS, WORK_JOBS, Z, ZONE_COST, ZONE_POWER, ZONE_REACH, idx, inside, sectorAt, sectorCentre, sectorsTouch,
  siegeBase, siegeHealth, BEASTS, CLEAN_PAY, DEBT_FLOOR, DEBT_HASTE, FOCUS, HEART_GUARD, HEART_PAUSE, HEART_PAY, HEART_REGROW, IRON, OMENS, OMEN_FROM, PRONG_EVERY, type Omen,
  RATION_LOSS, WARN_LOST, LAST_STAND, REBUILD, RELIEF, RUSH_TIME, STAMPEDE, STRAGGLERS, TRIGGER, UNDO_STEPS,
} from './config';
import { DX, DZ, FlowField, UNREACHED } from './flow';
import { Rng, hash01 } from './rng';
import { makeTerrain } from './terrain';
import { Traffic } from './traffic';
import { enrich, reach, seams, siteShare } from './land';
import { GOALS, type Feat, type Goal } from './goals';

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
  | { k: 'focus'; x: number; z: number }
  | { k: 'goal'; name: string; reward: number }
  | { k: 'msg'; text: string; tone: 'info' | 'good' | 'bad' };

export interface SiegeReport {
  n: number;
  killed: number;
  sent: number;
  /** Buildings lost, and walls and gates lost, which cost no reward. */
  lost: number;
  walls: number;
  lostPeople: number;
  before: Record<Trait, number>;
  after: Record<Trait, number>;
  /** What did the work: share of the horde stopped by walls, and share of damage by weapon. */
  wallShare: number;
  damage: Record<Weapon, number>;
  /** It was the hive's answer to a broken heart. */
  heart: boolean;
  /** What kind of siege it was, or '' for a plain one. */
  name: string;
  /** Creatures still alive when time ran out. */
  left: number;
  /** Money for losing little or nothing, with whether it was raised for calling the siege early, and any relief grant. */
  pay: number;
  early: boolean;
  relief: number;
}

export type Weapon = 'gun' | 'arc' | 'mortar';

export type Tool =
  | 'road' | 'avenue' | 'depot' | 'wall' | 'zoneHome' | 'zoneShop' | 'zoneWork' | 'clear'
  | 'turbine' | 'coal' | 'gun' | 'arc' | 'mortar' | SiteKind | 'foundry' | 'warehouse' | 'stonewall' | ServiceKind;

export interface Plan {
  tool: Tool;
  tiles: { x: number; z: number; ok: boolean }[];
  cost: number;
  timber: number;
  stone: number;
  why: string; // reason nothing (or not everything) can be placed
}

interface Lost { kind: Kind; x: number; z: number; level?: number }

/** A building as it stood before it was razed. Health is a share of full. */
interface Razed { kind: Kind; x: number; z: number; level: number; hp: number; ammo: number }

/** Everything is recorded by tile, because a building put back gets a new id. */
interface UndoStep {
  what: string;
  cost: number; // negative when it paid out
  /** Materials spent, if any. */
  timber?: number;
  stone?: number;
  built: { kind: Kind; x: number; z: number; cost: number }[];
  raised: [number, number][]; // towers improved, by tile
  roads: [number, number][];
  zones: [number, number][];
  gates: number[]; // walls that became gates
  razed: Razed[];
}

export interface SaveData {
  v: 1;
  seed: number;
  rng: number;
  time: number;
  money: number;
  roads: number[];
  zones: [number, number][];
  structs: [Kind, number, number, number, number, number?][]; // kind, x, z, level, health, ammo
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
  rage?: boolean;
  relieved?: number;
  policyLocks?: PolicyId[];
  charters?: CharterId[];
  goals?: string[];
  gorged?: number;
  peak?: number;
  timber?: number;
  stone?: number;
  ore?: number;
  /** Ore seams and fertile fields. */
  soil?: [number, number][];
  /** Woods and rock added to the map to give the home sector something to work. */
  added?: [number, number][];
  feats?: Feat[];
}

interface Hive {
  /** Shares of the next horde bred to climb walls, shrug off guns, and outrun mortars. */
  climb: number;
  shell: number;
  run: number;
  /** Bred to shrug off arcs. */
  ground: number;
  /** Hearts still beating, and what is left of the one in front. */
  hearts: number;
  heart: number;
  /** The city has marched into the Maw and may build there. */
  open: boolean;
  /** What the hive has seen so far, shown to the player. */
  note: string;
}

const UNDO_NAMES: Partial<Record<Tool, string>> = {
  road: 'road', avenue: 'avenue', wall: 'wall', clear: 'clearing', stonewall: 'stone wall', zoneHome: 'homes zone', zoneShop: 'shops zone', zoneWork: 'industry zone',
};

const isWeapon = (k: Kind): k is Weapon => k === 'gun' || k === 'arc' || k === 'mortar';
const isBarrier = (k: Kind) => k === 'wall' || k === 'gate';
export const isService = (k: string): k is ServiceKind => k in SERVICES;
const NO_LAND: Record<SiteKind, string> = {
  sawmill: 'There are no free woods in reach here', quarry: 'There is no free rock in reach here',
  mine: 'There is no ore in reach here', farm: 'There is no fertile ground in reach here',
};
/** What may be built at a mining camp. It is a place of work, not a town. */
const CAMP_TOOLS = new Set<Tool | Kind>(['road', 'avenue', 'wall', 'stonewall', 'gate', 'clear', 'turbine', 'depot', 'warehouse', 'sawmill', 'quarry', 'mine', 'farm', 'gun', 'arc', 'mortar']);
export const isSite = (k: Kind): k is SiteKind => k in SITES;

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
  /** A heart has broken and the hive's answer is on its way. */
  rage = false;
  techs = new Set<TechId>();
  /** Charters granted so far, for good. */
  charters = new Set<CharterId>();
  policies: Record<PolicyId, boolean> = { curfew: false, conscription: false, rationing: false };
  /** Policies changed since the last siege, which cannot change again until the next one is over. */
  private policyLocks = new Set<PolicyId>();
  traffic = new Traffic();

  people = 0;
  /** The most people the city has ever had, which is what opens its services. */
  peak = 0;
  /** Which services reach each tile, one bit each: 1 park, 2 fire station, 4 clinic. */
  cover = new Uint8Array(TILES);
  /** Homes that fell within reach of a clinic this siege, by tile, with the level they had. */
  private sheltered: [number, number][] = [];
  jobs = 0;
  shopJobs = 0;
  supply = 0;
  demandPower = 0;
  income = 0;
  want = { home: 0, shop: 0, work: 0 };
  wasteTotal = 0;
  /** Zoned buildings standing without power. */
  dark = 0;
  /** Power left over on each road grid, or -Infinity where nothing makes any. */
  private spare: number[] = [];

  hive: Hive = { climb: 0, shell: 0, run: 0, ground: 0, hearts: HIVE_HEARTS, heart: HEART_HP, open: false, note: 'It has not tested you yet.' };
  siege = 0; // sieges survived so far
  nextSiege = gapDays(0) * DAY;
  attacking = false;
  attackStart = 0;
  private spawnLeft = 0;
  private spawnWait = 0;
  private breakers = 0;
  private scouted = false;
  /** Goals met, by id, and what the player has done that only goals care about. */
  goalsDone = new Set<string>();
  feats = new Set<Feat>();
  private relieved = -RELIEF.every; // siege of the last relief grant
  private alarm = 1; // share of the hall's health at which the next alarm sounds
  private hurried = false; // this siege was called well before its time
  private mix: Record<Trait, number> = { climb: 0, shell: 0, run: 0, ground: 0 };
  private prong = -1; // tile where the second part of a two-pronged siege comes in
  /** Time ran out with much of the horde alive, so it is making straight for the hall. */
  rushing = false;
  private aimAt = { x: 0, z: 0, until: -1, ready: -1 };
  private tally = { sent: 0, killed: 0, lost: 0, walls: 0, people: 0, walled: 0, damage: { gun: 0, arc: 0, mortar: 0 } };
  /** Seconds that towers with a target in mind spent out of ammo this siege. */
  dry = 0;
  report: SiegeReport | null = null;
  lost: Lost[] = [];
  /** Share of the next horde that stays home, full from the last feast. */
  gorged = 0;
  timber = START_TIMBER;
  stone = 0;
  ore = 0;
  /** How many foundries have the ore they need, which decides how hard shells hit. */
  forge = 0;
  /** Money a day from farms. */
  crops = 0;
  /** Ore seams and fertile ground. */
  soil = new Uint8Array(TILES);
  /** The sector with the mining camp in it, or -1. */
  camp = -1;
  /** Tiles that farms have under the plough. */
  fields = new Set<number>();
  /** Materials a day that are reaching a store. */
  haul: Record<Material, number> = { ...FORAGE };
  /** Money a day from what no longer fits in the stores. */
  sales = 0;
  /** Tiles each site works, by its id. Two sites never share a tile. */
  private worked = new Map<number, number>();
  private added: [number, number][] = [];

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
  private undoSteps: UndoStep[] = [];

  constructor(seed: number, fresh = true) {
    this.seed = seed;
    this.rng = new Rng(seed);
    this.terrain = makeTerrain(seed);
    this.owners[HOME_SECTOR] = Owner.City;
    this.owners[HIVE_SECTOR] = Owner.Hive;
    if (fresh) {
      this.foundTown();
      this.added = enrich(this.terrain, seed, (i) => this.busy(i));
      this.survey(seams(this.terrain, seed, (i) => this.busy(i)));
    }
    this.refresh();
  }

  private survey(soil: [number, number][]) { for (const [i, k] of soil) this.soil[i] = k; }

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
    if (kind === 'camp') this.camp = sectorAt(x, z);
    for (let dz = 0; dz < s.size; dz++) for (let dx = 0; dx < s.size; dx++) this.at[idx(x + dx, z + dz)] = id + 1;
    this.touch();
    return s;
  }

  private maxHp(kind: Kind, level: number): number {
    const step = isZoned(kind) ? 0.8 : isWeapon(kind) ? TOWER_UP.hp : 0;
    return KINDS[kind].hp * (1 + (level - 1) * step) * (isBarrier(kind) && level > 1 ? STONE_WALL.strength : 1) * (isWeapon(kind) && this.charters.has('militia') ? CHARTER.militiaTowers : 1) * (isBarrier(kind) ? (this.techs.has('masonry') ? 1.6 : 1) * (this.techs.has('concrete') ? 2 : 1) * (this.charters.has('militia') ? CHARTER.militia : 1) : 1);
  }

  /** Changes a building's level, keeping the share of its health. */
  private setLevel(s: Struct, level: number) {
    const frac = s.hp / s.max;
    s.level = level;
    s.max = this.maxHp(s.kind, level);
    s.hp = s.max * frac;
  }

  /** Swaps a wall for a gate or back, damage and all. */
  private swapBarrier(s: Struct, kind: 'wall' | 'gate') {
    const frac = s.hp / s.max;
    this.removeStruct(s);
    const to = this.addStruct(kind, s.x, s.z, s.level);
    to.hp = to.max * frac;
  }

  private removeStruct(s: Struct) {
    if (s.kind === 'camp') this.camp = -1;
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
    if (isService(tool)) return this.peak >= SERVICES[tool].people ? '' : `Opens at ${SERVICES[tool].people.toLocaleString('en')} people`;
    const at = UNLOCK[tool] ?? 0;
    return this.siege >= at ? '' : `Opens after siege ${at}`;
  }

  /** Works out what a drag from one tile to another would do, without doing it. */
  plan(tool: Tool, x0: number, z0: number, x1: number, z1: number): Plan {
    const p: Plan = { tool, tiles: [], cost: 0, timber: 0, stone: 0, why: this.locked(tool) };
    if (p.why) return p;
    const add = (x: number, z: number, problem: string, cost: number) => {
      p.tiles.push({ x, z, ok: !problem });
      if (problem) p.why ||= problem;
      else p.cost += cost;
    };

    const walling = tool === 'wall' || tool === 'stonewall';
    if (tool === 'road' || tool === 'avenue' || walling) {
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
        const bad = this.groundProblem(x, z, tool);
        if (!walling) {
          if (this.road[i] >= lay) add(x, z, '', 0);
          else if (this.road[i]) add(x, z, '', AVENUE_COST - ROAD_COST);
          else if (bad) add(x, z, bad, 0);
          else if (s && s.kind !== 'wall') add(x, z, 'A building is in the way', 0);
          else add(x, z, '', t === T.Water || t === T.Ford ? BRIDGE_COST + price - ROAD_COST : price);
        } else {
          const hard = tool === 'stonewall', price = hard ? (this.road[i] ? STONE_WALL.gate : STONE_WALL.cost) : this.road[i] ? KINDS.gate.cost : KINDS.wall.cost;
          if (s && isBarrier(s.kind)) {
            // Stone laid over timber replaces it, for the full price of the stone.
            const swap = hard && s.level < 2;
            add(x, z, '', swap ? price : 0);
            if (swap) p.stone += STONE_WALL.stone;
          } else if (bad) add(x, z, bad, 0);
          else if (t === T.Water) add(x, z, 'Walls cannot stand in deep water', 0);
          else if (s) add(x, z, 'A building is in the way', 0);
          else {
            add(x, z, '', price);
            if (hard) p.stone += STONE_WALL.stone; else p.timber += TIMBER_WALL;
          }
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
          const bad = this.groundProblem(x, z, tool);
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
        problem ||= this.groundProblem(x, z, tool);
        if (this.terrain[i] === T.Water || this.terrain[i] === T.Ford) problem ||= 'Needs dry land';
        if (this.road[i]) problem ||= 'A road is in the way';
        if (s && !isZoned(s.kind)) problem ||= 'A building is in the way';
      }
    if (this.roadNear(ox, oz, def.size) < 0) problem ||= 'Must be within 2 tiles of a road, which carries the power';
    for (let dz = 0; dz < def.size; dz++)
      for (let dx = 0; dx < def.size; dx++) if (inside(ox + dx, oz + dz)) add(ox + dx, oz + dz, problem, 0);
    if (!problem && isSite(tool) && !this.siteLand(tool, ox, oz).length) {
      problem = p.why = NO_LAND[tool];
      for (const t of p.tiles) t.ok = false;
    }
    if (!problem) p.cost = def.cost;
    return p;
  }

  /** The tiles a site placed here would work. Its own building stands on some of the ground, and other sites have first pick. */
  siteLand(kind: SiteKind, x: number, z: number, used = this.workedTiles()): number[] {
    const under = (i: number) => { const dx = (i % N) - x, dz = ((i / N) | 0) - z; return dx >= 0 && dx < 2 && dz >= 0 && dz < 2; };
    return [...reach(this.terrain, this.soil, kind, x, z, (i) => this.busy(i) || used.has(i) || under(i))];
  }

  /** How well a site placed here would work: 1 is a full site. */
  siteAt(kind: SiteKind, x: number, z: number): number { return siteShare(kind, this.siteLand(kind, x, z).length); }

  /** The tiles a standing site works now. */
  landOf(s: Struct): number { return this.worked.get(s.id) ?? 0; }

  /** The best open spot for a new site near the hall: good ground, close to town and off the horde's trail. A road may still have to be laid to it. */
  bestSite(kind: SiteKind): { x: number; z: number; share: number } | null {
    const hall = this.structs.find((s) => s?.kind === 'hall'), used = this.workedTiles();
    if (!hall) return null;
    const trail = this.routes().flatMap((r) => r.filter((_, k) => k % 3 === 0));
    let best: { x: number; z: number; share: number } | null = null, top = 0;
    const free = (x: number, z: number) => inside(x, z) && !this.busy(idx(x, z)) && !this.groundProblem(x, z) && this.terrain[idx(x, z)] <= T.Forest;
    for (let z = hall.z - HOME_REACH; z <= hall.z + HOME_REACH; z++)
      for (let x = hall.x - HOME_REACH; x <= hall.x + HOME_REACH; x++) {
        if (!free(x, z) || !free(x + 1, z) || !free(x, z + 1) || !free(x + 1, z + 1)) continue;
        const share = siteShare(kind, this.siteLand(kind, x, z, used).length);
        // Half a site's worth of ground, or it is only suggested when there is nothing else.
        const worth = (share < 0.5 ? share - 0.5 : share) * (this.roadNear(x, z, 2) >= 0 ? 1.25 : 1) - Math.hypot(x - hall.x, z - hall.z) * 0.03;
        if (share < 0.25 || worth + 1 <= top) continue;
        const risk = trail.some((i) => Math.hypot((i % N) - x, ((i / N) | 0) - z) < 9) ? 0.5 : 0;
        if (worth + 1 - risk > top) { top = worth + 1 - risk; best = { x, z, share }; }
      }
    return best;
  }

  /** How well a standing site works, before power and roads. */
  siteOf(s: Struct): number { return isSite(s.kind) ? siteShare(s.kind, this.worked.get(s.id) ?? 0) : 0; }

  /** What a site brings to the stores in a day, or earns if it is a farm, with its power and the length and state of the road there. */
  brings(s: Struct): number { return isSite(s.kind) && this.held(sectorAt(s.x, s.z)) ? SITES[s.kind].perDay * this.siteOf(s) * s.power * this.traffic.haulRate(this, s) * this.perk(s.kind, s.x, s.z) : 0; }

  /** Whether the city or its camp still holds a sector. Sites left behind in one that is lost stand idle. */
  private held(s: number) { return this.owners[s] === Owner.City || s === this.camp; }

  /** How much better a site does for being in the right sector. */
  perk(kind: SiteKind, x: number, z: number): number {
    const { perk } = SECTOR_DEFS[sectorAt(x, z)];
    return (perk === 'ore' && kind === 'mine') || (perk === 'farm' && kind === 'farm') ? PERK_YIELD : 1;
  }

  /** Most of each material that the city can keep. */
  get room(): number { return STORE.hall + this.structs.filter((s) => s?.kind === 'warehouse').length * STORE.warehouse; }

  private busy(i: number) { return this.road[i] > 0 || this.at[i] > 0 || this.zone[i] > 0; }

  /** Every tile some site already works. The oldest site has first pick. */
  private workedTiles(): Set<number> {
    const used = new Set<number>(), fields = new Set<number>();
    this.worked.clear();
    for (const s of this.structs) {
      if (!s || !isSite(s.kind)) continue;
      let n = 0;
      for (const i of reach(this.terrain, this.soil, s.kind, s.x, s.z, (t) => this.busy(t) || used.has(t))) { used.add(i); if (s.kind === 'farm') fields.add(i); n++; }
      this.worked.set(s.id, n);
    }
    if (fields.size !== this.fields.size || [...fields].some((i) => !this.fields.has(i))) { this.fields = fields; this.version++; }
    return used;
  }

  private gather() {
    this.haul = { ...FORAGE };
    this.workedTiles();
    this.crops = 0;
    let furnaces = 0;
    for (const s of this.structs) {
      if (!s) continue;
      if (s.kind === 'foundry' && s.power > 0.5 && this.traffic.haulRate(this, s) > 0) furnaces++;
      if (!isSite(s.kind)) continue;
      const to = SITES[s.kind].makes;
      if (to) this.haul[to] += this.brings(s); else this.crops += this.brings(s);
    }
    // Foundries take what they need as it comes in, and then from the stores.
    const want = Math.min(FOUNDRY.most, furnaces) * FOUNDRY.ore, fed = Math.min(want, this.haul.ore + this.ore * DAY);
    this.forge = want ? (fed / want) * Math.min(FOUNDRY.most, furnaces) : 0;
    this.ore -= fed / DAY;
    const { room } = this;
    this.sales = 0;
    for (const m of ['timber', 'stone', 'ore'] as const) {
      // A store that is over full, after losing a warehouse, keeps what it has. What the hall gathers itself is too little to sell.
      if (this[m] >= room - (m === 'ore' ? 0.5 : 0)) this.sales += Math.max(0, this.haul[m] - (m === 'ore' ? fed : FORAGE[m])) * (this.trading ? MARKET.sell : SURPLUS);
      else this[m] = Math.min(room, this[m] + this.haul[m] / DAY);
    }
  }

  /** Says what is missing to pay for something in materials, or ''. */
  short(timber: number, stone: number): string {
    if (timber > this.timber) return `That needs ${timber} timber, and you have ${Math.floor(this.timber)}`;
    if (stone > this.stone) return `That needs ${stone} stone, and you have ${Math.floor(this.stone)}`;
    return '';
  }

  private groundProblem(x: number, z: number, what: Tool | Kind = 'road'): string {
    if (this.terrain[idx(x, z)] === T.Mountain) return 'Too steep to build on';
    const s = sectorAt(x, z);
    if (s === HIVE_SECTOR && this.hive.open && this.owners[s] !== Owner.City) {
      const [hx, hz] = sectorCentre(s);
      return Math.hypot(x + 0.5 - hx, z + 0.5 - hz) < HEART_ROOM ? 'Too close to the heart' : '';
    }
    if (s === this.camp && this.owners[s] !== Owner.City) return CAMP_TOOLS.has(what) ? '' : 'A mining camp has room for sites, towers, walls, wind turbines and stores, but not for a town';
    if (this.owners[s] !== Owner.City) return this.siege >= CAMP_FROM && this.siege < BREAKOUT && this.camp < 0 && sectorsTouch(s, HOME_SECTOR) ? `Set up a mining camp in ${SECTOR_DEFS[s].name} before building there` : this.siege < BREAKOUT && !this.won ? `The city cannot spread until it has survived siege ${BREAKOUT}` : `Claim ${SECTOR_DEFS[s].name} before building there`;
    return '';
  }

  /** Carries out a plan. Returns a reason if nothing was built. */
  apply(p: Plan): string {
    const good = p.tiles.filter((t) => t.ok);
    if (!good.length) return p.why || 'Nothing to build';
    if (p.cost > 0 && p.cost > this.money) return `That costs $${p.cost}, and you have $${Math.floor(this.money)}`;
    const lack = this.short(p.timber, p.stone);
    if (lack) return lack;
    const u: UndoStep = { what: UNDO_NAMES[p.tool] ?? KINDS[p.tool as Kind].name.toLowerCase(), cost: p.cost, timber: p.timber, stone: p.stone, built: [], raised: [], roads: [], zones: [], gates: [], razed: [] };
    const setZone = (i: number, k: number) => {
      if (this.zone[i] !== k) { u.zones.push([i, this.zone[i]]); this.zone[i] = k; }
    };
    const setRoad = (i: number, k: number) => {
      if (this.road[i] !== k) { u.roads.push([i, this.road[i]]); this.road[i] = k; }
    };
    const raze = (s: Struct) => {
      u.razed.push({ kind: s.kind, x: s.x, z: s.z, level: s.level, hp: s.hp / s.max, ammo: s.ammo });
      this.removeStruct(s);
    };
    const razeZoned = (x: number, z: number) => {
      const s = this.structAt(x, z);
      if (s && isZoned(s.kind)) raze(s);
    };
    const put = (kind: Kind, x: number, z: number, level = 1) => {
      this.addStruct(kind, x, z, level);
      u.built.push({ kind, x, z, cost: this.spent(kind, level) });
    };

    switch (p.tool) {
      case 'road': case 'avenue':
        for (const { x, z } of good) {
          const i = idx(x, z), lay = p.tool === 'avenue' ? 2 : 1;
          if (this.road[i] >= lay) continue;
          setZone(i, 0);
          setRoad(i, lay);
          const s = this.structAt(x, z);
          if (s?.kind === 'wall') {
            this.swapBarrier(s, 'gate');
            u.gates.push(i);
          }
        }
        break;
      case 'wall': case 'stonewall':
        for (const { x, z } of good) {
          const i = idx(x, z), old = this.structAt(x, z), level = p.tool === 'wall' ? 1 : 2;
          if (old) {
            if (old.level < level) { this.setLevel(old, level); u.raised.push([i, 1]); }
            continue;
          }
          setZone(i, 0);
          put(this.road[i] ? 'gate' : 'wall', x, z, level);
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
            u.cost -= this.refund(s);
            raze(s);
            // Clearing a building keeps its road and zone; clear again to remove those.
            if (!isZoned(s.kind)) continue;
          }
          setZone(i, 0);
          setRoad(i, 0);
        }
        break;
      default:
        for (const { x, z } of good) { razeZoned(x, z); setZone(idx(x, z), 0); }
        put(p.tool, good[0].x, good[0].z);
    }
    this.money -= u.cost;
    this.timber -= p.timber;
    this.stone -= p.stone;
    if (u.built.length || u.roads.length || u.zones.length || u.razed.length) this.remember(u);
    this.touch();
    this.refresh();
    return '';
  }

  private remember(u: UndoStep) {
    this.undoSteps.push(u);
    if (this.undoSteps.length > UNDO_STEPS) this.undoSteps.shift();
  }

  get canUndo() { return this.undoSteps.length > 0; }

  /**
   * Takes back the last thing done, at the price it had. Anything built that was damaged or destroyed since is
   * only refunded for what is left of it. Says what was undone, or '' if there was nothing to undo.
   */
  undo(): string {
    const u = this.undoSteps.pop();
    if (!u) return '';
    let back = u.cost;
    const spent = u.cost;
    for (const b of u.built) {
      const s = this.structAt(b.x, b.z), same = s && s.kind === b.kind && s.x === b.x && s.z === b.z;
      back -= b.cost * (same ? 1 - s.hp / s.max : 1);
      if (same) this.removeStruct(s);
    }
    for (const [i, level] of u.raised) {
      const s = this.structAt(i % N, (i / N) | 0);
      if (s && s.level > level) this.setLevel(s, level);
      else back -= u.cost / u.raised.length;
    }
    for (const i of u.gates) {
      const s = this.structAt(i % N, (i / N) | 0);
      if (s?.kind === 'gate') this.swapBarrier(s, 'wall');
    }
    for (const [i, was] of u.roads) this.road[i] = was;
    for (const [i, k] of u.zones) {
      const s = this.structAt(i % N, (i / N) | 0);
      if (s && isZoned(s.kind)) this.removeStruct(s);
      this.zone[i] = k;
    }
    for (const r of u.razed) {
      if (this.structAt(r.x, r.z)) continue;
      const s = this.addStruct(r.kind, r.x, r.z, r.level);
      s.hp = s.max * r.hp;
      s.ammo = r.ammo;
    }
    // Materials come back in the same share as the money.
    const kept = spent > 0 ? Math.max(0, Math.min(1, back / spent)) : 1;
    this.timber += Math.round((u.timber ?? 0) * kept);
    this.stone += Math.round((u.stone ?? 0) * kept);
    back = Math.round(back);
    this.money += back;
    this.touch();
    this.refresh();
    return `Undid: ${u.what}${back > 0 ? `, $${back} back` : back < 0 ? `, $${-back} repaid` : ''}`;
  }

  /** Everything spent on a building of this level, upgrades included. */
  private spent(kind: Kind, level: number, share = 1): number {
    let n = isBarrier(kind) && level > 1 ? (kind === 'gate' ? STONE_WALL.gate : STONE_WALL.cost) : KINDS[kind].cost;
    if (isWeapon(kind)) for (let l = 1; l < level; l++) n += this.upgradeCost(kind, l);
    // A wreck leaves its footings, so towers, sites and services are cheap to put right.
    return isWeapon(kind) || isSite(kind) || isService(kind) || kind === 'foundry' ? n * share : n;
  }

  /** What clearing a building pays: half of everything spent on it, less for damage. */
  refund(s: Struct): number {
    return Math.round(this.spent(s.kind, s.level) * 0.5 * (s.hp / s.max));
  }

  claimCost(s: number) {
    return KINDS.outpost.cost * (this.owners[s] === Owner.Hive ? 2 : 1) - (s === this.camp ? KINDS.camp.cost : 0);
  }

  /** Outposts the city may still found. */
  get claims(): number {
    if (this.won) return this.owners.filter((o) => o !== Owner.City).length;
    if (this.siege < BREAKOUT) return 0;
    let held = -1;
    for (const o of this.owners) if (o === Owner.City) held++;
    return Math.max(0, 1 + Math.floor((this.siege - BREAKOUT) / CLAIM_EVERY) - held);
  }

  claimProblem(s: number): string {
    if (this.owners[s] === Owner.City) return 'Already yours';
    if (s === HIVE_SECTOR && !this.won) return 'No outpost can stand here while the hive lives';
    if (this.siege < BREAKOUT && !this.won) return `Survive siege ${BREAKOUT} to break out of ${SECTOR_DEFS[HOME_SECTOR].name}`;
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
    this.undoSteps = [];
    this.refresh();
    this.say(burned ? `The blight in ${SECTOR_DEFS[s].name} has been burned out.` : `${SECTOR_DEFS[s].name} is yours. Run a road to it.`, 'good');
    return '';
  }

  /** Why a mining camp cannot go in a sector now, or ''. */
  campProblem(s: number): string {
    if (this.held(s)) return 'Already yours';
    if (this.owners[s] === Owner.Hive) return 'The hive holds it';
    if (this.siege < CAMP_FROM) return `A mining camp can go here after siege ${CAMP_FROM}`;
    if (this.camp >= 0) return `Your camp is in ${SECTOR_DEFS[this.camp].name}, and you can only run one`;
    if (!this.owners.some((o, k) => o === Owner.City && sectorsTouch(k, s))) return 'Too far away for a camp';
    if (this.attacking) return 'Settlers will not leave during an attack';
    const { cost } = this.campPlan(s);
    return this.money < cost ? `Needs $${cost.toLocaleString('en')}` : '';
  }

  /** The cheapest road from a new camp to the city, and what the two cost together. */
  campPlan(s: number): { cost: number; road: number[] } {
    const [cx, cz] = sectorCentre(s), start = idx(cx, cz + 1), hall = this.structs.find((o) => o?.kind === 'hall')!;
    const goal = this.net[this.roadNear(hall.x, hall.z, hall.size)], best = new Map<number, number>(), from = new Map<number, number>(), queue: number[][] = [];
    const push = (state: number, cost: number, prev: number) => {
      if (cost >= (best.get(state) ?? Infinity)) return;
      best.set(state, cost);
      from.set(state, prev);
      (queue[cost] ??= []).push(state);
    };
    // A state is a tile and the way the road is heading, because a bend costs a little more than a straight.
    for (let d = 0; d < 4; d++) push(start * 4 + d, 0, -1);
    for (let cost = 0; cost < queue.length; cost++) {
      for (const state of queue[cost] ?? []) {
        if (best.get(state)! < cost) continue;
        const i = state >> 2, x = i % N, z = (i / N) | 0;
        if (this.road[i] && this.net[i] === goal) {
          const road: number[] = [];
          let price = KINDS.camp.cost;
          for (let k = state; k >= 0; k = from.get(k)!) {
            const t = k >> 2;
            if (this.road[t]) continue;
            road.push(t);
            price += this.terrain[t] === T.Water || this.terrain[t] === T.Ford ? BRIDGE_COST : ROAD_COST;
          }
          return { cost: price, road };
        }
        for (let d = 0; d < 4; d++) {
          const nx = x + DX[d], nz = z + DZ[d], j = nz * N + nx;
          if (!inside(nx, nz) || this.at[j] || this.terrain[j] === T.Mountain || !(this.owners[sectorAt(nx, nz)] === Owner.City || sectorAt(nx, nz) === s)) continue;
          const wet = this.terrain[j] === T.Water || this.terrain[j] === T.Ford;
          push(j * 4 + d, cost + (this.road[j] ? 1 : wet ? BRIDGE_COST : ROAD_COST) + (this.zone[j] ? 40 : 0) + (d === (state & 3) ? 0 : 6), state);
        }
      }
    }
    return { cost: KINDS.camp.cost, road: [] };
  }

  /** Sets up a mining camp, with a road home. Returns a reason if it cannot. */
  settle(s: number): string {
    const problem = this.campProblem(s);
    if (problem) return problem;
    const { cost, road } = this.campPlan(s), [x, z] = sectorCentre(s);
    this.money -= cost;
    for (let dz = -1; dz <= 0; dz++) for (let dx = -1; dx <= 0; dx++) {
      const old = this.structAt(x + dx, z + dz);
      if (old) this.removeStruct(old);
      this.road[idx(x + dx, z + dz)] = this.zone[idx(x + dx, z + dz)] = 0;
    }
    for (const i of road) { this.road[i] = 1; this.zone[i] = 0; }
    this.addStruct('camp', x - 1, z - 1);
    this.undoSteps = [];
    this.refresh();
    this.say(`The camp in ${SECTOR_DEFS[s].name} is up${road.length ? ', with a road home' : '. Run a road to it'}. Build mines and farms around it, and guard them.`, 'good');
    return '';
  }

  towerWait(s: Struct): string {
    if (s.level >= MAX_TOWER) return 'Already at its best';
    return this.siege >= TOWER_WAVE[s.level + 1] ? '' : `Level ${s.level + 1} opens after siege ${TOWER_WAVE[s.level + 1]}`;
  }

  towerCost(s: Struct): number {
    return this.upgradeCost(s.kind, s.level);
  }

  private upgradeCost(kind: Kind, level: number): number {
    return Math.round((KINDS[kind].cost * TOWER_UP.cost * level) / 10) * 10;
  }

  /** Timber and stone for a tower's next level. */
  towerMaterial(s: Struct): [number, number] { return TOWER_MATERIAL[s.level + 1] ?? [0, 0]; }

  /** Improves a tower by one level. Returns a reason if it cannot. */
  improve(s: Struct): string {
    if (!isWeapon(s.kind)) return 'Only towers can be improved';
    const later = this.towerWait(s);
    if (later) return later;
    const cost = this.towerCost(s);
    if (this.money < cost) return `Needs $${cost}`;
    const [timber, stone] = this.towerMaterial(s), lack = this.short(timber, stone);
    if (lack) return lack;
    this.money -= cost;
    this.timber -= timber;
    this.stone -= stone;
    this.setLevel(s, s.level + 1);
    this.remember({ what: `${KINDS[s.kind].name.toLowerCase()} upgrade`, cost, timber, stone, built: [], raised: [[idx(s.x, s.z), s.level - 1]], roads: [], zones: [], gates: [], razed: [] });
    this.touch();
    this.refresh();
    return '';
  }

  /** Improves a tower and every other like it, as far as the money goes, as one thing to undo. Returns how many. */
  improveAll(s: Struct): number {
    const { kind, level } = s, before = this.undoSteps, raised: [number, number][] = [];
    const like = this.structs.filter((o): o is Struct => !!o && o !== s && o.kind === kind && o.level === level);
    const [timber, stone] = this.towerMaterial(s);
    let cost = 0;
    this.undoSteps = [];
    for (const o of [s, ...like]) {
      const price = this.towerCost(o);
      if (this.improve(o)) break;
      cost += price;
      raised.push([idx(o.x, o.z), level]);
    }
    this.undoSteps = before;
    if (raised.length) this.remember({ what: `${raised.length} ${KINDS[kind].name.toLowerCase()} ${raised.length > 1 ? 'upgrades' : 'upgrade'}`, cost, timber: timber * raised.length, stone: stone * raised.length, built: [], raised, roads: [], zones: [], gates: [], razed: [] });
    return raised.length;
  }

  range(s: Struct): number {
    if (!isWeapon(s.kind)) return 0;
    const step = s.kind === 'mortar' ? 2 : 1;
    return (WEAPONS[s.kind].range + (s.level - 1) * TOWER_UP.range * step) * (this.techs.has('optics') ? 1.15 : 1);
  }

  /** How much harder guns and mortars hit with shells from the foundries. */
  get shot(): number { return 1 + FOUNDRY.hit * this.forge; }

  usesAmmo(s: Struct): boolean { return s.kind in MAGAZINE; }

  /** Index into AGES that the city has grown into. */
  get age(): number {
    let a = 0;
    while (a + 1 < AGES.length && this.people >= AGES[a + 1].people) a++;
    return a;
  }

  /** Why a policy cannot be changed right now, or ''. */
  policyProblem(id: PolicyId): string {
    if (this.attacking) return 'Policies can only change between sieges';
    return this.policyLocks.has(id) ? 'Just changed. Locked until the next siege is over' : '';
  }

  /** Returns a reason if the policy cannot change. */
  setPolicy(id: PolicyId, on: boolean): string {
    if (this.policies[id] === on) return '';
    const why = this.policyProblem(id);
    if (why) return why;
    this.policies[id] = on;
    if (!this.won) this.policyLocks.add(id);
    this.refresh();
    return '';
  }

  /** Price of a piece of research, which schools bring down. */
  techCost(id: TechId): number {
    const schools = Math.min(SCHOOL.most, this.structs.filter((s) => s?.kind === 'school' && s.power > 0.5).length);
    return Math.round((TECHS.find((x) => x.id === id)!.cost * (1 - SCHOOL.off * schools)) / 10) * 10;
  }

  /** Whether a market is open for trade. */
  get trading(): boolean { return this.structs.some((s) => s?.kind === 'market' && s.power > 0.5); }

  /** Buys (n > 0) or sells (n < 0) loads at a market. Says why not, or ''. */
  deal(m: Material, n: number): string {
    if (!this.trading) return 'That needs a market with power';
    if (n > 0 && this[m] + n > this.room) return 'There is no room in the stores for that';
    if (n > 0 && this.money < n * MARKET.buy) return `Needs $${n * MARKET.buy}`;
    if (n < 0 && this[m] < -n) return `You have only ${Math.floor(this[m])} ${m}`;
    this[m] += n;
    this.money -= n > 0 ? n * MARKET.buy : n * MARKET.sell;
    return '';
  }

  techProblem(id: TechId): string {
    const t = TECHS.find((x) => x.id === id)!;
    if (this.techs.has(id)) return 'Known';
    if (this.siege < t.wave) return `After siege ${t.wave}`;
    if (this.age < t.age) return `Needs ${AGES[t.age].people.toLocaleString('en')} people`;
    if (this.money < this.techCost(id)) return `Needs $${this.techCost(id).toLocaleString('en')}`;
    return '';
  }

  research(id: TechId): string {
    const why = this.techProblem(id);
    if (why) return why;
    this.money -= this.techCost(id);
    this.techs.add(id);
    for (const s of this.structs) if (s) this.setLevel(s, s.level);
    this.undoSteps = [];
    this.touch();
    this.refresh();
    return '';
  }

  /** The charter waiting to be chosen, oldest first. It stays until it is taken. */
  get charterOffer(): [Charter, Charter] | null {
    return CHARTERS.find((c) => c.siege <= this.siege && !c.pair.some((o) => this.charters.has(o.id)))?.pair ?? null;
  }

  /** Grants one of the two charters on offer, for good. Returns a reason if it cannot. */
  takeCharter(id: string): string {
    const pick = this.charterOffer?.find((c) => c.id === id);
    if (!pick) return 'That charter is not on offer';
    this.charters.add(pick.id);
    for (const s of this.structs) if (s) this.setLevel(s, s.level);
    this.undoSteps = [];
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
    this.undoSteps = [];
    this.touch();
    this.say('The Maw is open. Run a road in and bring your towers up to the heart.', 'good');
    return '';
  }

  /** Whether a tower is close enough to hurt the heart. */
  reachesHeart(s: Struct): boolean {
    if (!isWeapon(s.kind)) return false;
    const [hx, hz] = sectorCentre(HIVE_SECTOR), d = Math.hypot(hx - s.x - 0.5, hz - s.z - 0.5);
    // The nest is a couple of tiles across, so its edge is what has to be in range.
    return d - 2.5 <= this.range(s) && d <= HEART_REACH;
  }

  /** How fast crews work: keen under conscription, sullen when they are not paid. */
  private get haste() { return (this.policies.conscription ? 1.25 : 1) * (this.money < 0 ? DEBT_HASTE : 1) * (this.charters.has('arsenal') ? CHARTER.arsenalHaste : 1); }

  /** Towers fire on the heart while no creature is about. In a siege, `fire` turns idle ones on it too. */
  private batter() {
    const haste = this.haste;
    for (const s of this.structs) {
      if (!s || s.power <= 0 || !this.reachesHeart(s)) continue;
      s.cool -= DT * s.power * haste;
      if (s.cool > 0 || (s.kind !== 'arc' && s.ammo <= 0)) continue;
      this.hitHeart(s);
      if (this.won) return;
    }
  }

  /** Carries what is left of a tick over to the next shot, so small changes in speed are not rounded away. */
  private reload(s: Struct, cooldown: number) { s.cool = Math.max(s.cool, -DT * 2) + cooldown; }

  /** One shot at the heart from a loaded tower. False if it is out of reach. */
  private hitHeart(s: Struct): boolean {
    if (!this.hive.open || this.won || !isWeapon(s.kind) || !this.reachesHeart(s)) return false;
    const [hx, hz] = sectorCentre(HIVE_SECTOR), x = s.x + 0.5, z = s.z + 0.5, d = Math.hypot(hx - x, hz - z);
    const w = WEAPONS[s.kind], tx = hx - ((hx - x) / d) * 1.6, tz = hz - ((hz - z) / d) * 1.6;
    this.reload(s, w.cooldown);
    s.aim = Math.atan2(hx - x, hz - z);
    if (s.kind === 'gun') this.emit({ k: 'shot', x, z, tx, tz });
    else if (s.kind === 'arc') this.emit({ k: 'arc', pts: [x, z, tx, tz] });
    else {
      this.shells.push({ x: tx, z: tz, t: WEAPONS.mortar.flight, damage: 0 });
      this.emit({ k: 'shell', x, z, tx, tz, time: WEAPONS.mortar.flight });
    }
    if (s.kind !== 'arc') s.ammo = Math.max(0, s.ammo - 1 / this.magazine(s.kind));
    this.hive.heart -= w.damage * (1 + (s.level - 1) * TOWER_UP.damage) * (s.kind === 'arc' ? 1 : this.shot) * HEART_HIT[s.kind] * (this.attacking ? HEART_GUARD : 1);
    if (this.hive.heart <= 0) this.breakHeart();
    return true;
  }

  private breakHeart() {
    const h = this.hive;
    h.hearts--;
    h.heart = HEART_HP;
    this.money += HEART_PAY;
    if (h.hearts <= 0) { h.heart = 0; this.winGame(); return; }
    // A second heart broken in the pause does not buy more time.
    if (!this.attacking && !this.rage) this.nextSiege = this.time + HEART_PAUSE;
    this.rage = true;
    this.say(`A heart has burst, and its spoils are worth $${HEART_PAY.toLocaleString('en')}! ${h.hearts} still ${h.hearts === 1 ? 'beats' : 'beat'}. The hive will answer in fury ${this.attacking ? 'once this siege is over' : 'within a minute'}.`, 'good');
  }

  private magazine(k: 'gun' | 'mortar') { return MAGAZINE[k] * (this.techs.has('magazines') ? 1.6 : 1); }

  /** Loads to spare for repairs: whatever is over half the room for it. */
  private spares() { return [Math.max(0, Math.floor(this.timber - this.room / 2)), Math.max(0, Math.floor(this.stone - this.room / 2))]; }

  /** Splits a repair into money and loads, using up the larger pile first. Takes the loads out of `spare`. */
  private mend(cost: number, spare: number[]): { cash: number; loads: [number, number] } {
    const loads: [number, number] = [0, 0];
    for (let need = Math.floor(cost / 2 / MEND); need > 0 && spare[0] + spare[1] > 0; need--) {
      const k = spare[0] > spare[1] ? 0 : 1;
      spare[k]--;
      loads[k]++;
    }
    return { cash: cost - (loads[0] + loads[1]) * MEND, loads };
  }

  get rebuildCost() {
    const seen = new Set<number>(), spare = this.spares();
    let n = 0;
    for (const l of this.lost) {
      const i = idx(l.x, l.z);
      if (seen.has(i) || !this.canRebuild(l)) continue;
      seen.add(i);
      n += this.mend(this.spent(l.kind, l.level ?? 1, REBUILD), spare).cash;
    }
    return n;
  }

  /** Whether the place where something stood is still free for it. */
  private canRebuild(l: Lost): boolean {
    const { size } = KINDS[l.kind];
    for (let dz = 0; dz < size; dz++)
      for (let dx = 0; dx < size; dx++) {
        const s = this.structAt(l.x + dx, l.z + dz);
        if ((s && !isZoned(s.kind)) || (this.road[idx(l.x + dx, l.z + dz)] && l.kind !== 'gate')) return false;
      }
    return !this.groundProblem(l.x, l.z, l.kind);
  }

  /** Puts back defences and power lost in earlier attacks, as far as the money goes. */
  rebuild(): number {
    let done = 0;
    const left: Lost[] = [], spare = this.spares();
    for (const l of this.lost) {
      const def = KINDS[l.kind], level = l.level ?? 1;
      if (!this.canRebuild(l)) continue;
      const { cash, loads } = this.mend(this.spent(l.kind, level, REBUILD), spare);
      if (this.money < cash) { left.push(l); spare[0] += loads[0]; spare[1] += loads[1]; continue; }
      for (let dz = 0; dz < def.size; dz++)
        for (let dx = 0; dx < def.size; dx++) {
          const s = this.structAt(l.x + dx, l.z + dz);
          if (s) this.removeStruct(s);
          this.zone[idx(l.x + dx, l.z + dz)] = 0;
        }
      this.money -= cash;
      this.timber -= loads[0];
      this.stone -= loads[1];
      this.addStruct(l.kind === 'gate' && !this.road[idx(l.x, l.z)] ? 'wall' : l.kind, l.x, l.z, level);
      done++;
    }
    this.lost = left;
    this.undoSteps = [];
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

  /** Power runs along roads: each connected stretch of road is one grid. Towers are served first, then sites and services, then zones. */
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
    const supply = new Float32Array(nets), towers = new Float32Array(nets), sites = new Float32Array(nets), zones = new Float32Array(nets);
    this.supply = 0;
    this.demandPower = 0;
    this.dark = 0;
    for (const s of this.structs) {
      if (!s || isBarrier(s.kind)) continue;
      const r = this.roadNear(s.x, s.z, s.size);
      s.net = r < 0 ? -1 : this.net[r];
      const make = this.output(s), use = this.usage(s);
      this.supply += make;
      this.demandPower += use;
      if (s.net < 0) continue;
      supply[s.net] += make;
      if (isSite(s.kind) || isService(s.kind) || s.kind === 'foundry') sites[s.net] += use;
      else if (KINDS[s.kind].power) towers[s.net] += use;
      else zones[s.net] += use;
    }
    this.spare = Array.from(supply, (n, i) => (n > 0 ? n - towers[i] - sites[i] - zones[i] : -Infinity));
    for (const s of this.structs) {
      if (!s) continue;
      const before = s.power;
      if (s.net < 0) s.power = this.output(s) > 0 ? 1 : 0;
      else if (isSite(s.kind) || s.kind === 'foundry' || (isService(s.kind) && KINDS[s.kind].power)) s.power = Math.max(0, Math.min(1, (supply[s.net] - towers[s.net]) / Math.max(0.01, sites[s.net])));
      else if (KINDS[s.kind].power) s.power = supply[s.net] <= 0 ? 0 : Math.min(1, supply[s.net] / Math.max(0.01, towers[s.net]));
      else if (isZoned(s.kind)) {
        const spare = Math.max(0, supply[s.net] - towers[s.net] - sites[s.net]);
        const share = spare / Math.max(0.01, zones[s.net]);
        s.power = share >= 1 || hash01(idx(s.x, s.z)) < share ? 1 : 0;
      } else s.power = 1;
      if (isZoned(s.kind) && s.power <= 0) this.dark++;
      if (before > 0 !== s.power > 0) this.version++;
    }
  }

  output(s: Struct): number {
    const base = KINDS[s.kind].supply ?? 0;
    return s.kind === 'turbine' ? base * (SECTOR_DEFS[sectorAt(s.x, s.z)].perk === 'wind' ? 2 : 1) * (this.techs.has('turbines') ? 1.6 : 1) * (this.charters.has('grids') ? CHARTER.grids : 1) : base;
  }

  usage(s: Struct): number {
    if (isZoned(s.kind)) return ZONE_POWER[s.level] * (this.policies.rationing ? 0.6 : 1);
    const base = KINDS[s.kind].power ?? 0;
    return isWeapon(s.kind) ? base * (1 + (s.level - 1) * TOWER_UP.power) * (this.techs.has('grid') ? 0.6 : 1) : base;
  }

  residents(s: Struct): number {
    return Math.round(PEOPLE[s.level] * (SECTOR_DEFS[sectorAt(s.x, s.z)].perk === 'farm' ? 1.25 : 1) * (s.level > 2 && this.charters.has('highrise') ? CHARTER.highrise : 1));
  }

  /** How well a shop earns for its size, from the shoppers who reach it. 0 when it is dark or not a shop. */
  trade(s: Struct): number { return this.traffic.trade(this, s); }

  /** Running costs per day. Better towers cost more to keep. */
  upkeep(s: Struct): number {
    return KINDS[s.kind].upkeep * (isWeapon(s.kind) ? 1 + (s.level - 1) * TOWER_UP.upkeep : 1);
  }

  /** Marks what every working service reaches. */
  private spread() {
    this.cover.fill(0);
    for (const s of this.structs) {
      if (!s || !(isService(s.kind) || s.kind === 'farm') || s.power <= 0.5) continue;
      const bit = s.kind === 'park' ? 1 : s.kind === 'fire' ? 2 : s.kind === 'clinic' ? 4 : s.kind === 'farm' ? 8 : 0;
      if (bit) for (const i of this.around(s.kind, s.x, s.z)) this.cover[i] |= bit;
    }
  }

  /** Every tile that a service placed here would reach. */
  *around(kind: ServiceKind | 'farm', x: number, z: number): Generator<number> {
    const r = kind === 'farm' ? FARM.radius : SERVICES[kind].radius, half = KINDS[kind].size / 2, cx = x + half, cz = z + half;
    if (!r) return;
    for (let tz = Math.floor(cz - r); tz <= cz + r; tz++)
      for (let tx = Math.floor(cx - r); tx <= cx + r; tx++) if (inside(tx, tz) && Math.hypot(tx + 0.5 - cx, tz + 0.5 - cz) <= r) yield idx(tx, tz);
  }

  /** How good a home is to live in, from 0 to 1. Shops and services raise it, and pollution lowers it. */
  appeal(s: Struct): number {
    const i = idx(s.x, s.z), c = this.cover[i];
    const n = (this.traffic.shopNear(this.roadNear(s.x, s.z)) ? APPEAL.shop : 0) + (c & 1 ? SERVICES.park.appeal : 0) + (c & 2 ? SERVICES.fire.appeal : 0) + (c & 4 ? SERVICES.clinic.appeal : 0) + (c & 8 ? FARM.appeal : 0);
    return Math.max(0, Math.min(1, n - this.waste[i] * APPEAL.waste));
  }

  private census() {
    this.spread();
    let parks = 0;
    let people = 0, shop = 0, sales = 0, work = 0, ore = 0, upkeep = 0, waste = 0, homesLit = 0;
    const foundry = this.charters.has('foundry');
    this.waste.fill(0);
    for (const s of this.structs) {
      if (!s) continue;
      upkeep += this.upkeep(s);
      const lit = s.power > 0;
      if (s.kind === 'home') people += this.residents(s);
      else if (s.kind === 'park') parks++;
      else if (s.kind === 'shop' && lit) { shop += SHOP_JOBS[s.level]; sales += SHOP_JOBS[s.level] * this.trade(s); }
      else if (s.kind === 'work') {
        const n = lit ? WORK_JOBS[s.level] : 0;
        work += n;
        if (SECTOR_DEFS[sectorAt(s.x, s.z)].perk === 'ore') ore += n;
      }
      const w = (KINDS[s.kind].waste ?? 0) * (s.kind === 'work' ? s.level * (foundry ? CHARTER.foundry : 1) : 1) * (this.techs.has('filters') ? 0.5 : 1);
      if (w > 0) {
        waste += w;
        const r = s.kind === 'coal' ? 9 : 4, cx = s.x + s.size / 2, cz = s.z + s.size / 2;
        for (let z = Math.floor(cz - r); z <= cz + r; z++)
          for (let x = Math.floor(cx - r); x <= cx + r; x++) {
            if (!inside(x, z)) continue;
            const d = Math.hypot(x + 0.5 - cx, z + 0.5 - cz);
            if (d < r) this.waste[idx(x, z)] += (s.kind === 'coal' ? 1.2 : 0.22 * s.level * (foundry ? CHARTER.foundry : 1)) * (1 - d / r);
          }
      }
    }
    if (parks) for (let i = 0; i < TILES; i++) if (this.cover[i] & 1) this.waste[i] = Math.max(0, this.waste[i] - PARK_SOAK.near);
    // Appeal needs the pollution of the whole city, so what homes pay is added up last.
    for (const s of this.structs) if (s?.kind === 'home' && s.power > 0) homesLit += this.residents(s) * (s.level === 4 ? LANDMARK_PAY : 1) * (1 + APPEAL_TAX * this.appeal(s));
    let roads = 0;
    for (let i = 0; i < TILES; i++) roads += this.road[i] === 2 ? 3 : this.road[i];
    if (this.charters.has('market')) sales *= CHARTER.market;
    const craft = (work + ore * 0.5) * (foundry ? CHARTER.foundry : 1);
    const jobs = shop + work;
    const staffed = jobs ? Math.min(1, people / jobs) : 0;
    this.people = people;
    this.grown(people);
    this.jobs = jobs;
    this.shopJobs = shop;
    this.wasteTotal = waste + people * 0.02;
    this.wasteTotal -= Math.min(this.wasteTotal * PARK_SOAK.most, parks * PARK_SOAK.each);
    // Jams cost money: late workers and late goods.
    const gross = (homesLit * TAX.home + (sales * TAX.shop + craft * TAX.work) * staffed * (this.policies.rationing ? 1 - RATION_LOSS : 1)) * (0.35 + 0.65 * this.traffic.flow) / (1 + people / (CROWD * (this.charters.has('highrise') ? CHARTER.highriseCrowd : 1)));
    const kept = (this.policies.conscription ? 0.8 : 1) * (this.policies.curfew && this.attacking ? 0.5 : 1);
    this.income = gross * kept + this.sales + this.crops - upkeep - roads * 0.15;
    // New arrivals come even without jobs at first, so a small town can always restart.
    this.want.home = jobs * 1.05 + 40 - people;
    this.want.shop = people * 0.4 + 6 - shop;
    this.want.work = people * 0.65 + 6 - work;
  }

  /** Opens services as the city grows, and says so. */
  private grown(people: number) {
    if (people <= this.peak) return;
    if (this.peak) for (const [k, { people: need }] of Object.entries(SERVICES))
      if (this.peak < need && people >= need) this.say(`Your city has ${need.toLocaleString('en')} people. You can now build a ${KINDS[k as ServiceKind].name.toLowerCase()}, under Services.`, 'good');
    this.peak = people;
  }

  /** Homes with no way to work by road. */
  get cutOff() { return this.traffic.cutOff; }

  /** Whether the grid of a road tile can carry more buildings. */
  private canPower(road: number) { return road >= 0 && this.net[road] >= 0 && this.spare[this.net[road]] >= -2; }

  private growAt(i: number) {
    const kind: Kind = this.zone[i] === Z.Home ? 'home' : this.zone[i] === Z.Shop ? 'shop' : 'work';
    this.addStruct(kind, i % N, (i / N) | 0);
  }

  private grow() {
    const empty: number[][] = [[], [], [], []];
    for (let i = 0; i < TILES; i++) {
      if (this.zone[i] && !this.at[i] && this.canPower(this.roadNear(i % N, (i / N) | 0))) empty[this.zone[i]].push(i);
    }
    const zoned = this.structs.filter((s) => s && isZoned(s.kind)) as Struct[];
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
        const s = zoned[this.rng.int(zoned.length)];
        if (s?.kind === kind) this.upgrade(s);
      }
    }
    for (let n = 0; n < 2; n++) {
      const s = zoned[this.rng.int(zoned.length)];
      if (s) {
        const want = s.kind === 'home' ? this.want.home : s.kind === 'shop' ? this.want.shop : this.want.work;
        if (want > 0) this.upgrade(s);
      }
    }
  }

  private upgrade(s: Struct) {
    if (this.growthBlock(s) || (s.level >= 3 && this.rng.next() > LANDMARK.chance)) return;
    this.setLevel(s, s.level + 1);
    this.touch();
  }

  /** Why a zoned building is not growing, or '' when it can. */
  growthBlock(s: Struct): string {
    if (s.level >= MAX_ZONED) return 'Fully grown';
    if (s.power <= 0) return 'No power';
    if (this.spare[s.net] < -2) return 'Its road grid is short of power';
    if (this.policies.rationing) return 'Held back by power rationing';
    const top = s.level + 1 === MAX_ZONED, road = this.roadNear(s.x, s.z);
    if (top && this.siege < LANDMARK.siege) return `Landmarks open after siege ${LANDMARK.siege}`;
    const bear = (top ? LANDMARK.waste : HOME_WASTE) * (this.charters.has('garden') ? CHARTER.garden : 1);
    if (s.kind === 'home' && this.waste[idx(s.x, s.z)] > bear) return top ? 'Needs cleaner air to become a landmark' : 'Too much pollution nearby';
    if (this.people < LEVEL_PEOPLE[s.level]) return `Grows once the city reaches ${LEVEL_PEOPLE[s.level]} people`;
    if (top && s.kind === 'home' && !this.traffic.shopNear(road)) return `Needs a shop with power within ${LANDMARK.shop} road tiles`;
    if (top && s.kind === 'home' && this.appeal(s) < LANDMARK_APPEAL - 0.001) return `Needs ${LANDMARK_APPEAL * 100}% appeal to become a landmark. A park, clinic or fire station nearby would help`;
    if (top && s.kind !== 'home' && !this.besideAvenue(s)) return 'Needs an avenue right beside it';
    if (s.hp < s.max * 0.9) return 'Damaged';
    if (s.kind === 'home' ? this.want.home <= 0 : s.kind === 'shop' ? this.want.shop <= 0 : this.want.work <= 0)
      return s.kind === 'home' ? 'Waiting for more jobs in the city' : 'Waiting for more people in the city';
    return '';
  }

  private besideAvenue(s: Struct): boolean {
    for (let z = s.z - 1; z <= s.z + 1; z++) for (let x = s.x - 1; x <= s.x + 1; x++) if (inside(x, z) && this.road[idx(x, z)] === 2) return true;
    return false;
  }

  // ---------------------------------------------------------------- hive

  /** Share that the city's waste adds to the horde. */
  get wasteShare() { return (this.wasteTotal / 250) * Math.min(1, this.siege / WASTE_RAMP); }

  /** How many creatures the next siege will bring, given how much waste the city makes. */
  get nextSize() {
    const full = Math.min(MAX_CREATURES - 200, siegeBase(this.siege + 1) * (1 + this.wasteShare));
    const size = full * (1 - this.gorged) * (this.omen?.size ?? 1) * (1 - HEART_LOSS * (HIVE_HEARTS - this.hive.hearts));
    return Math.round(Math.min(MAX_CREATURES - 200, size * (this.rage ? HEART_RAGE : 1)));
  }

  /** What is special about the next siege, or the one under way. Each run of four uses every kind once, in an order set by the seed. */
  get omen(): Omen | null {
    const n = this.siege + 1, late = n % BIG_EVERY === 3;
    if ((this.attacking ? this.raging : this.rage) || this.won || n < OMEN_FROM || (!late && n % BIG_EVERY !== 1)) return null;
    const slot = (Math.floor(n / BIG_EVERY) - 1) * 2 + +late, round = slot >> 2;
    const order = OMENS.map((o, i) => ({ o, at: hash01(this.seed * 101 + round * 17 + i) })).sort((a, b) => a.at - b.at);
    return order[slot % OMENS.length].o;
  }

  /** Name of the next siege, or the one under way. '' when it is an ordinary one. */
  get nextName(): string {
    if (this.won) return '';
    if (this.attacking ? this.raging : this.rage) return 'Fury of the hive';
    return this.omen?.name ?? ((this.siege + 1) % BIG_EVERY === 0 ? 'Great siege' : '');
  }

  /** Calling the next siege now would earn the bonus for being early. */
  get early(): boolean {
    return !this.attacking && !this.won && !this.rage && this.nextSiege - this.time >= CLEAN_PAY.earlyShare * SIEGE_GAP_DAYS * DAY;
  }

  /** The income the city would have earned in the days skipped by calling the next siege now. */
  get earlyIncome(): number {
    return this.attacking || this.won ? 0 : Math.round(Math.max(0, this.income) * Math.max(0, this.nextSiege - this.time) / DAY);
  }

  /** Where the second part of a two-pronged siege comes in: a walkable tile on the west or south edge, or -1. */
  private flank(): number {
    const west = hash01(this.seed * 13 + this.siege) < 0.5;
    for (const w of [west, !west])
      for (let k = 0; k < N - 1; k++) {
        const c = N / 2 + (k & 1 ? -((k + 1) >> 1) : k >> 1), t = w ? idx(2, c) : idx(c, N - 3);
        if (this.ground.dist[t] < UNREACHED && !this.at[t]) return t;
      }
    return -1;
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

  /** Expected route from each nest, following the same field the horde uses. A second prong comes last. */
  routes(): number[][] {
    const out = this.nests().map((s) => {
      const [x, z] = sectorCentre(s);
      return this.ground.trace(idx(x, z));
    });
    const prong = this.attacking ? this.prong : this.omen?.id === 'prongs' ? this.flank() : -1;
    if (prong >= 0) out.push(this.ground.trace(prong));
    return out;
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
          if (lure !== undefined && (!this.rushing || s.kind === 'hall')) goals.set(i, lure);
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
      const flanker = this.attacking && this.prong >= 0 && this.nextCid % PRONG_EVERY === 0;
      let [sx, sz] = sectorCentre(nests[this.rng.int(nests.length)]);
      if (flanker) { sx = (this.prong % N) + 0.5; sz = ((this.prong / N) | 0) + 0.5; }
      const a = this.rng.next() * Math.PI * 2, r = Math.sqrt(this.rng.next()) * (flanker ? 2 : 5);
      const i = this.count++;
      this.cx[i] = sx + Math.cos(a) * r;
      this.cz[i] = sz + Math.sin(a) * r;
      if (flanker && !this.walkable(idx(this.cx[i] | 0, this.cz[i] | 0))) { this.cx[i] = sx; this.cz[i] = sz; }
      this.px[i] = this.cx[i];
      this.pz[i] = this.cz[i];
      this.vx[i] = this.vz[i] = 0;
      const roll = this.rng.next(), h = this.attacking ? this.mix : this.hive;
      const b = breaker ? Breed.Breaker : roll < h.climb ? Breed.Climber
        : roll < h.climb + h.shell ? Breed.Shelled : roll < h.climb + h.shell + h.run ? Breed.Runner
        : roll < h.climb + h.shell + h.run + h.ground ? Breed.Grounded : Breed.Plain;
      this.breed[i] = b;
      this.chp[i] = CREATURE.hp * siegeHealth(this.siege) * BREEDS[b].hp;
      this.cid[i] = this.nextCid++;
      this.onWall[i] = this.walled[i] = 0;
    }
  }

  /** Starts the next siege now, optionally with a given number of creatures. */
  callSiege(size?: number) {
    if (this.attacking || this.over || this.won) return;
    const omen = this.omen, name = this.nextName;
    this.hurried = this.early;
    this.money += this.earlyIncome;
    this.alarm = 1;
    this.spawnLeft = size ?? this.nextSize;
    this.prong = omen?.id === 'prongs' ? this.flank() : -1;
    this.mix = this.breeding(omen);
    this.attacking = true;
    this.raging = this.rage;
    this.rage = false;
    this.attackStart = this.time;
    this.aimAt.until = this.aimAt.ready = -1;
    this.undoSteps = [];
    this.spawnWait = 0;
    // Scouts still on the map count as part of the siege.
    this.tally = { sent: this.spawnLeft + this.count, killed: 0, lost: 0, walls: 0, people: 0, walled: 0, damage: { gun: 0, arc: 0, mortar: 0 } };
    this.dry = 0;
    const usual = Math.floor(this.spawnLeft / BREAKER_EVERY) * (this.siege + 1 === BREAKOUT ? LAST_STAND : 1), old = this.siege + 1 >= BREAKER_FROM;
    this.breakers = omen?.id === 'beasts' ? Math.max(old ? BEASTS : 2, usual * BEASTS) : old ? Math.max(+((this.siege + 1) % BIG_EVERY === 0), usual) : 0;
    this.report = null;
    this.say(`Siege ${this.siege + 1}${name ? `, ${name}` : ''}: ${this.spawnLeft.toLocaleString('en')} creatures are leaving the hive.`, 'bad');
  }

  /** What this siege is bred from: the hive's own habits, pushed aside by a named siege. */
  private breeding(omen: Omen | null): Record<Trait, number> {
    const { climb, shell, run, ground } = this.hive, mix = { climb, shell, run, ground };
    const lead: Trait | null = omen?.id === 'stampede' ? 'run' : omen?.id === 'iron' ? 'shell' : null;
    if (!lead) return mix;
    const want = Math.max(mix[lead], lead === 'run' ? STAMPEDE : IRON);
    for (const t of ['climb', 'shell', 'run', 'ground'] as const) mix[t] = t === lead ? want : mix[t] * (1 - want);
    return mix;
  }

  /** Orders every tower in reach to fire faster at one spot. Returns the reason if it cannot be done, or null. */
  focusAt(x: number, z: number): string | null {
    if (!this.attacking || this.over) return 'Focus fire is for sieges';
    if (this.focusWait > 0) return `Ready again in ${Math.ceil(this.focusWait)} s`;
    if (!this.structs.some((s) => s && isWeapon(s.kind) && s.power > 0 && this.canFocus(s, x, z))) return 'No working tower can reach that';
    this.aimAt = { x, z, until: this.time + FOCUS.time, ready: this.time + FOCUS.wait };
    this.feats.add('focus');
    this.emit({ k: 'focus', x, z });
    return null;
  }

  private canFocus(s: Struct, x: number, z: number) { return Math.hypot(x - s.x - 0.5, z - s.z - 0.5) <= this.range(s) + FOCUS.radius; }

  /** The spot under focus fire and the seconds it has left. */
  get focus(): { x: number; z: number; left: number } | null {
    const { x, z, until } = this.aimAt, left = until - this.time;
    return this.attacking && left > 0 ? { x, z, left } : null;
  }

  /** Seconds until focus fire can be ordered again. */
  get focusWait(): number { return this.attacking ? Math.max(0, this.aimAt.ready - this.time) : 0; }

  /** People from homes lost near a clinic that still stands move back, into homes one size smaller. */
  private takeHome() {
    this.spread();
    for (const [i, level] of this.sheltered) {
      if (!(this.cover[i] & 4) || this.at[i] || this.zone[i] !== Z.Home || this.road[i]) continue;
      this.tally.people -= this.residents(this.addStruct('home', i % N, (i / N) | 0, Math.max(1, level - 1)));
      this.touch();
    }
    this.sheltered = [];
  }

  private endSiege(left = 0) {
    const name = this.nextName;
    this.attacking = false;
    this.undoSteps = [];
    this.siege++;
    this.nextSiege = this.time + (this.rage ? HEART_PAUSE : gapDays(this.siege) * DAY);
    this.scouted = false;
    this.prong = -1;
    this.policyLocks.clear();
    if (this.rushing) { this.rushing = false; this.flowDirty = true; }
    // A few stragglers slinking home still counts as a win; a crowd of them does not.
    const beaten = left <= this.tally.sent * STRAGGLERS;
    this.takeHome();
    let pay = 0, relief = 0;
    // Each building lost costs a tenth of the reward.
    if (beaten) pay = Math.round(Math.max(0, 1 - this.tally.lost / 10) * Math.min(CLEAN_PAY.most, CLEAN_PAY.perSiege * this.siege) * (this.hurried ? 1 + CLEAN_PAY.early : 1));
    this.money += pay;
    if (this.money < RELIEF.below && this.income < 0 && this.siege - this.relieved >= RELIEF.every) {
      relief = RELIEF.base + RELIEF.perSiege * this.siege;
      this.relieved = this.siege;
      this.money += relief;
      this.say(`The province has sent $${relief.toLocaleString('en')} in relief. Clear what you cannot afford to run.`, 'good');
    }
    const h = this.hive;
    if (h.open && h.heart < HEART_HP && !this.structs.some((s) => s && s.power > 0 && this.reachesHeart(s))) {
      h.heart = Math.min(HEART_HP, h.heart + HEART_HP * HEART_REGROW);
      this.say('With no tower in reach, the heart is healing.', 'bad');
    }
    const { climb, shell, run, ground } = h;
    const share = this.tally.sent ? this.tally.walled / this.tally.sent : 0;
    this.learn(share, this.tally.damage);
    this.report = {
      n: this.siege, killed: this.tally.killed, sent: this.tally.sent, lost: this.tally.lost, walls: this.tally.walls, lostPeople: this.tally.people,
      before: { climb, shell, run, ground }, after: { climb: h.climb, shell: h.shell, run: h.run, ground: h.ground },
      wallShare: share, damage: { ...this.tally.damage }, heart: this.raging,
      name, left, pay, early: this.hurried, relief,
    };
    this.raging = false;
    this.gorged = this.siege < GORGE.after ? 0 : GORGE.most * Math.max(0, Math.min(1, (this.tally.lost - GORGE.from) / GORGE.per));
    if (beaten && !this.tally.lost) this.feats.add('clean');
    this.warn(this.tally.lost);
    if (this.siege === CAMP_FROM && this.camp < 0) this.say('You can now run one mining camp in a neighbouring sector. Open the map and tap one.', 'good');
    if (this.siege === BREAKOUT - 1) this.say('One more siege stands between you and the open map. The hive is sending twice the usual breakers to stop you.', 'bad');
    if (this.siege === BREAKOUT) this.say('You have broken out! Your first outpost can now be founded in a neighbouring sector.', 'good');
    else if (this.siege > BREAKOUT && (this.siege - BREAKOUT) % CLAIM_EVERY === 0 && this.claims) this.say('The city can found another outpost.', 'good');
    if (BLIGHT_AT.includes(this.siege) || (this.siege > BREAKOUT && (this.siege - BREAKOUT) % BLIGHT_EVERY === 0)) this.spreadBlight();
    if (CHARTERS.some((c) => c.siege === this.siege)) this.say('The town may take a new charter. Choose one of two, for good.', 'good');
    const next = this.omen;
    if (next) this.say(`Next comes ${next.name}. ${next.text}`, 'info');
  }

  /** Says plainly after a costly siege that the defence is falling behind, and how much worse the next one will be. */
  private warn(lost: number) {
    if (lost < WARN_LOST) return;
    const more = Math.round((this.nextSize * siegeHealth(this.siege) / (this.tally.sent * siegeHealth(this.siege - 1)) - 1) * 100);
    this.say(`That siege cost ${lost} buildings${more > 4 ? `, and the next will be ${more}% stronger` : ''}. The defence is falling behind: add or improve towers along the red line.`, 'bad');
  }

  private winGame() {
    this.won = true;
    this.attacking = this.raging = this.rage = this.rushing = false;
    this.policyLocks.clear();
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
      ['climb', share / TRIGGER.climb], ['shell', hits.gun / total / TRIGGER.shell],
      ['run', hits.mortar / total / TRIGGER.run], ['ground', hits.arc / total / TRIGGER.ground],
    ];
    pressure.sort((a, b) => b[1] - a[1]);
    const [top, force] = pressure[0];
    const pct = (n: number) => `${Math.round(n * 100)}%`;
    for (const [t] of pressure) if (t !== top || force < 1) h[t] = Math.max(0, h[t] - 0.05);
    if (force < 1) {
      h.note = share + hits.gun + hits.mortar + hits.arc <= 0
        ? 'It walked straight in. It sees no need to change yet.'
        : 'No single defence stood out, so it learned nothing new. Its old tricks are fading.';
      return;
    }
    h[top] += (0.08 + 0.064 * Math.min(2.5, force)) * Math.min(1, this.siege / SLOW_LEARNER);
    const sum = h.climb + h.shell + h.run + h.ground;
    if (sum > MAX_BRED) for (const [t] of pressure) h[t] *= MAX_BRED / sum;
    h.note = top === 'climb' ? `Your walls stopped ${pct(share)} of the last horde, so it is breeding climbers.`
      : top === 'shell' ? `Guns did ${pct(hits.gun / total)} of the damage, so it is growing armoured shells. Arcs and mortars still hurt them.`
      : top === 'ground' ? `Arcs did ${pct(hits.arc / total)} of the damage, so it is breeding grounded hides that shrug off sparks. Guns and mortars still hurt them.`
      : `Mortars did ${pct(hits.mortar / total)} of the damage, so it is breeding runners that outpace the shells. Guns and arcs still hurt them.`;
  }

  private spreadBlight() {
    const open: number[] = [];
    for (let s = 0; s < this.owners.length; s++)
      if (this.owners[s] === Owner.None && s !== this.camp && this.nests().some((h) => sectorsTouch(h, s))) open.push(s);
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
    this.money = Math.max(DEBT_FLOOR, this.money + (this.income / DAY) * DT);

    this.slow += DT;
    if (this.slow >= 1) {
      this.slow -= 1;
      if (!this.attacking) {
        this.grow();
        this.repair(0.025);
      } else {
        if (this.techs.has('crews')) this.repair(0.008);
        for (const s of this.structs) if (s && s.hp < s.max && this.cover[idx(s.x, s.z)] & 2) s.hp = Math.min(s.max, s.hp + s.max * FIRE_MEND);
      }
      this.wire();
      this.traffic.update(this);
      this.resupply();
      this.gather();
      this.census();
      this.checkGoal();
    } else if (this.wiringDirty) this.wire();

    this.flowAge += DT;
    // In calm the field only feeds the predicted-route line, so it can lag.
    if (this.flowDirty && this.flowAge > (this.count || this.attacking ? 0.5 : 3)) this.rebuildFlow();

    if (!this.attacking) {
      if (!this.won && !this.hive.open && !this.scouted && this.nextSiege - this.time < 1.6 * DAY) {
        this.scouted = true;
        this.spawn(5);
        this.say(this.hive.climb > 0.05 ? 'Scouts sighted. Some of them have climbing claws.' : this.hive.shell > 0.05 ? 'Scouts sighted. Some of them are armoured.' : this.hive.run > 0.05 ? 'Scouts sighted. Some of them are very fast.' : this.hive.ground > 0.05 ? 'Scouts sighted. Some of them have dull, rubbery hides.' : 'Scouts sighted near the hive.', 'info');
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
      const spent = this.time - this.attackStart;
      if (!this.rushing && spent > SIEGE_TIMEOUT && this.count > this.tally.sent * STRAGGLERS) {
        this.rushing = true;
        this.rebuildFlow();
        this.say('The horde has lost patience. What is left of it is making straight for the city hall!', 'bad');
      } else if (spent > SIEGE_TIMEOUT + (this.rushing ? RUSH_TIME : 0)) {
        const left = this.count;
        while (this.count) this.drop(this.count - 1);
        this.spawnLeft = 0;
        this.endSiege(left);
      }
    }

    // With creatures about, `fire` picks the targets.
    if (this.hive.open && !this.count && !this.won) this.batter();
    if (this.count || this.shells.length) {
      this.moveCreatures();
      this.fire();
    }
    if (this.attacking && this.spawnLeft <= 0 && this.count === 0 && !this.over) this.endSiege();
  }

  /** What the player is asked to do next, or null when every goal on offer is met. */
  get goal(): Goal | null {
    if (this.won) return null;
    return GOALS.find((g) => (g.from ?? 0) <= this.siege && (g.people ?? 0) <= this.peak && this.siege < (g.until ?? Infinity) && !this.goalsDone.has(g.id)) ?? null;
  }

  private checkGoal() {
    const g = this.goal;
    if (!g) return;
    const { n, of } = g.progress(this);
    if (n < of) return;
    this.goalsDone.add(g.id);
    this.money += g.reward;
    this.emit({ k: 'goal', name: g.name, reward: g.reward });
  }

  private repair(share: number) {
    for (const s of this.structs) if (s && s.hp < s.max) s.hp = Math.min(s.max, s.hp + s.max * share);
  }

  private resupply() {
    const rate = RESUPPLY * (this.techs.has('drills') ? 1.5 : 1) * (this.charters.has('arsenal') ? CHARTER.arsenal : 1);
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
      if (!this.walkable(t)) {
        // Its bridge is gone, so it drowns. Anything stuck in rock climbs out.
        const out = this.terrain[t] === T.Water ? -1 : this.wayOut(x, z);
        if (out < 0) this.chp[i] = 0;
        else { cx[i] = (out % N) + 0.5; cz[i] = ((out / N) | 0) + 0.5; }
        continue;
      }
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
      if (this.canStand(Math.fround(nx), cz[i], t, climber)) cx[i] = nx;
      else vx[i] = 0;
      if (this.canStand(cx[i], Math.fround(nz), t, climber)) cz[i] = nz;
      else vz[i] = 0;
    }
  }

  private blocker(t: number, climber: boolean): Struct | null {
    const v = this.at[t];
    if (!v) return null;
    const s = this.structs[v - 1]!;
    return climber && isBarrier(s.kind) ? null : s;
  }

  private walkable(t: number) {
    const k = this.terrain[t];
    return this.road[t] > 0 || (k !== T.Mountain && k !== T.Water);
  }

  /** Nearest tile the horde can walk from, or -1. */
  private wayOut(x: number, z: number): number {
    for (let r = 1; r < 6; r++)
      for (let zz = z - r; zz <= z + r; zz++)
        for (let xx = x - r; xx <= x + r; xx++)
          if (inside(xx, zz) && this.walkable(idx(xx, zz)) && this.ground.dist[idx(xx, zz)] < UNREACHED) return idx(xx, zz);
    return -1;
  }

  /** Positions are stored as 32-bit floats, so pass them rounded the same way. */
  private canStand(x: number, z: number, from: number, climber: boolean): boolean {
    if (x < 0.05 || z < 0.05 || x > N - 0.05 || z > N - 0.05) return false;
    const t = idx(x | 0, z | 0);
    if (t === from) return true;
    return this.walkable(t) && !this.blocker(t, climber);
  }

  private hurt(s: Struct, amount: number) {
    if (s.hp <= 0) return;
    s.hp -= amount;
    if (s.kind === 'hall' && s.hp > 0 && s.hp < s.max * this.alarm) {
      this.say(this.alarm === 1 ? 'The city hall is under attack!' : 'The city hall is half destroyed! If it falls, the city falls.', 'bad');
      this.alarm = this.alarm === 1 ? 0.5 : 0;
    }
    if (s.hp > 0) return;
    // Walls are there to be knocked down, so they are counted apart.
    if (isBarrier(s.kind)) this.tally.walls++;
    else this.tally.lost++;
    if (s.kind === 'home') {
      this.tally.people += this.residents(s);
      if (this.cover[idx(s.x, s.z)] & 4) this.sheltered.push([idx(s.x, s.z), s.level]);
    }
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
    } else if (s.kind === 'camp') this.say(`The mining camp in ${SECTOR_DEFS[sectorAt(s.x, s.z)].name} has fallen, and everything there stands idle.`, 'bad');
    else if (!isZoned(s.kind)) this.lost.push({ kind: s.kind, x: s.x, z: s.z, level: s.level });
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
    const dealt = Math.min(this.chp[i], amount * (by === 'gun' ? b.gun : by === 'mortar' ? b.mortar : b.arc));
    this.chp[i] -= dealt;
    this.tally.damage[by] += Math.max(0, dealt);
  }

  private hits: number[] = [];

  private fire() {
    const crew = this.haste, spot = this.focus;
    // Everything in the focus circle, toughest first.
    const marked = spot && this.count ? this.nearest(spot.x, spot.z, FOCUS.radius, 0, [], 1000).sort((a, b) => this.chp[b] - this.chp[a] || a - b) : [];
    if (this.count) {
      // The lists were built before movement; creatures move under a seventh of a tile per tick, so they still hold.
      for (const s of this.structs) {
        if (!s || (s.kind !== 'gun' && s.kind !== 'arc' && s.kind !== 'mortar')) continue;
        const near = spot && this.canFocus(s, spot.x, spot.z) ? spot : null, haste = near ? crew * FOCUS.haste : crew;
        s.cool -= DT * s.power * haste;
        if (s.cool > 0 || s.power <= 0 || (s.kind !== 'arc' && s.ammo <= 0)) {
          if (s.ammo <= 0 && s.cool <= 0) this.dry += DT;
          continue;
        }
        const range = this.range(s), might = (1 + (s.level - 1) * TOWER_UP.damage) * (s.kind === 'arc' ? 1 : this.shot);
        const x = s.x + 0.5, z = s.z + 0.5;
        if (s.kind === 'gun') {
          const w = WEAPONS.gun;
          const reach = (j: number) => this.chp[j] > 0 && Math.hypot(this.cx[j] - x, this.cz[j] - z) <= range;
          const i = (near && marked.find(reach)) ?? this.nearest(x, z, range, 0, this.hits, 1)[0];
          if (i === undefined) { if (!this.hitHeart(s)) s.cool = 0.15; if (this.won) return; continue; }
          this.reload(s, w.cooldown);
          s.aim = Math.atan2(this.cx[i] - x, this.cz[i] - z);
          s.ammo = Math.max(0, s.ammo - 1 / this.magazine('gun'));
          this.wound(i, w.damage * might, 'gun');
          this.emit({ k: 'shot', x, z, tx: this.cx[i], tz: this.cz[i] });
        } else if (s.kind === 'arc') {
          const w = WEAPONS.arc;
          const list = this.nearest(x, z, range, 0, this.hits, w.targets * (this.techs.has('coils') ? 2 : 1));
          if (!list.length) { if (!this.hitHeart(s)) s.cool = 0.15; if (this.won) return; continue; }
          this.reload(s, w.cooldown);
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
              const weight = near && Math.hypot(xx + 0.5 - near.x, zz + 0.5 - near.z) <= FOCUS.radius ? FOCUS.weight : 1;
              const score = n * weight * (0.6 + 0.8 * hash01(idx(s.x, s.z) * 977 + zz * N + xx));
              if (score > best) { best = score; bx = xx + 0.5; bz = zz + 0.5; }
            }
          if (!best) { if (!this.hitHeart(s)) s.cool = 0.3; if (this.won) return; continue; }
          this.reload(s, w.cooldown);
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
      for (const i of this.nearest(s.x, s.z, w.splash * (this.techs.has('powder') ? 1.3 : 1), 0, this.hits, w.targets)) this.wound(i, s.damage, 'mortar');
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
      structs: this.structs.filter((s) => s !== null).map((s) => [s.kind, s.x, s.z, s.level, s.hp, s.ammo]),
      owners: [...this.owners], hive: { ...this.hive }, siege: this.siege, nextSiege: this.nextSiege, lost: this.lost.slice(),
      avenues: roads.filter((i) => this.road[i] === 2), techs: [...this.techs], policies: { ...this.policies }, won: this.won,
      rage: this.rage, relieved: this.relieved, policyLocks: [...this.policyLocks], charters: [...this.charters],
      timber: this.timber, stone: this.stone, ore: this.ore, soil: [...this.soil].flatMap((k, i) => (k ? [[i, k] as [number, number]] : [])), gorged: this.gorged, peak: this.peak, added: this.added,
      goals: [...this.goalsDone], feats: [...this.feats],
    };
  }

  static load(d: SaveData): Sim {
    // A damaged save is better refused than played as a town with no hall or no money.
    if (![d.seed, d.time, d.money, d.siege, d.nextSiege].every(Number.isFinite) || !d.structs.some(([kind]) => kind === 'hall')) throw new Error('The save is damaged');
    const g = new Sim(d.seed, false);
    g.rng.state = d.rng;
    g.time = d.time;
    g.money = Math.max(DEBT_FLOOR, d.money);
    // Towns from before there were materials have stone walls and a full store, and get their woods and rock below.
    const before = d.timber === undefined;
    g.timber = d.timber ?? STORE.hall;
    g.stone = d.stone ?? STORE.hall;
    g.ore = d.ore ?? 0;
    for (const [i, k] of d.added ?? []) g.terrain[i] = k;
    g.added = d.added ?? [];
    g.gorged = d.gorged ?? 0;
    g.peak = d.peak ?? 0;
    for (const i of d.roads) {
      g.road[i] = 1;
      if (g.terrain[i] === T.Mountain) g.terrain[i] = T.Grass;
    }
    for (const i of d.avenues ?? []) g.road[i] = 2;
    for (const t of d.techs ?? []) g.techs.add(t);
    for (const c of d.charters ?? []) g.charters.add(c);
    Object.assign(g.policies, d.policies);
    g.won = d.won ?? false;
    g.rage = d.rage ?? false;
    g.relieved = d.relieved ?? g.relieved;
    g.policyLocks = new Set(d.policyLocks);
    for (const [i, k] of d.zones) g.zone[i] = k;
    for (const [kind, x, z, level, hp, ammo] of d.structs) Object.assign(g.addStruct(kind, x, z, before && isBarrier(kind) ? 2 : level), before && isBarrier(kind) ? {} : { hp, ammo: ammo ?? 1 });
    if (before) g.added = enrich(g.terrain, d.seed, (i) => g.busy(i));
    // Towns from before there was ore get their patches where they have not built yet.
    g.survey(d.soil ?? seams(g.terrain, d.seed, (i) => g.busy(i)));
    g.owners.set(d.owners);
    g.hive = { ...g.hive, ...d.hive };
    // Before the long campaign the hive died after three strikes. Give older towns the new ending in proportion.
    if (d.hive.heart === undefined && !g.won) g.hive.hearts = Math.min(HIVE_HEARTS, (d.hive.hearts ?? 3) + 2);
    g.siege = d.siege;
    g.nextSiege = d.nextSiege;
    g.lost = d.lost.slice();
    for (const f of d.feats ?? []) g.feats.add(f);
    g.refresh();
    // A town from before there were goals is not paid for what it had already done.
    const met = () => GOALS.filter((x) => { const { n, of } = x.progress(g); return n >= of; }).map((x) => x.id);
    for (const id of d.goals ?? met()) g.goalsDone.add(id);
    return g;
  }
}

export function isZoned(k: Kind) {
  return k === 'home' || k === 'shop' || k === 'work';
}
