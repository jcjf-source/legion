// Every balance number lives here, so tuning never means hunting through the code.

export const SECTOR = 48;
export const SECTORS = 3;
export const N = SECTOR * SECTORS;
export const TILES = N * N;

export const DT = 1 / 20; // seconds of game time per tick
export const DAY = 20; // seconds per day at normal speed
export const MAX_CREATURES = 4000;

export const enum T { Grass, Forest, Mountain, Water, Ford }
export const enum Z { None, Home, Shop, Work }
export const enum Owner { None, City, Hive }

export type Kind =
  | 'hall' | 'outpost' | 'home' | 'shop' | 'work'
  | 'turbine' | 'coal' | 'depot' | 'wall' | 'gate' | 'gun' | 'arc' | 'mortar';

export interface KindDef {
  name: string;
  size: number;
  hp: number;
  cost: number;
  upkeep: number; // per day
  supply?: number;
  power?: number;
  waste?: number;
  /** Holds ammunition for towers. */
  stores?: boolean;
  /** How far the hive will go out of its way to reach it. Lower is more tempting, absent is ignored. */
  lure?: number;
}

export const KINDS: Record<Kind, KindDef> = {
  hall: { name: 'City hall', size: 3, hp: 2500, cost: 0, upkeep: 0, supply: 8, lure: 0, stores: true },
  outpost: { name: 'Outpost', size: 2, hp: 900, cost: 1200, upkeep: 15, supply: 6, lure: 60, stores: true },
  home: { name: 'Homes', size: 1, hp: 90, cost: 0, upkeep: 0, lure: 160 },
  shop: { name: 'Shops', size: 1, hp: 90, cost: 0, upkeep: 0, lure: 160 },
  work: { name: 'Industry', size: 1, hp: 130, cost: 0, upkeep: 0, waste: 1, lure: 120 },
  turbine: { name: 'Wind turbine', size: 1, hp: 120, cost: 350, upkeep: 4, supply: 10, lure: 160 },
  coal: { name: 'Coal plant', size: 3, hp: 700, cost: 1800, upkeep: 45, supply: 90, waste: 25, lure: 60 },
  depot: { name: 'Ammo depot', size: 2, hp: 500, cost: 700, upkeep: 12, power: 1, lure: 90, stores: true },
  wall: { name: 'Wall', size: 1, hp: 320, cost: 12, upkeep: 0.1 },
  gate: { name: 'Gate', size: 1, hp: 240, cost: 40, upkeep: 0.5 },
  gun: { name: 'Gun tower', size: 1, hp: 260, cost: 300, upkeep: 4, power: 2, lure: 180 },
  arc: { name: 'Arc tower', size: 1, hp: 320, cost: 550, upkeep: 7, power: 5, lure: 180 },
  mortar: { name: 'Mortar', size: 1, hp: 220, cost: 800, upkeep: 9, power: 4, lure: 180 },
};

export const WEAPONS = {
  gun: { range: 8.5, min: 0, cooldown: 0.25, damage: 9 },
  arc: { range: 4.6, min: 0, cooldown: 0.8, damage: 24, targets: 10 },
  mortar: { range: 17, min: 4, cooldown: 2.4, damage: 18, splash: 2.1, flight: 0.9 },
} as const;

/** Shots a full tower holds. The arc tower runs on power alone. */
export const MAGAZINE = { gun: 220, mortar: 15 } as const;
/** Share of a full load that arrives each second at a tower right beside a depot. */
export const RESUPPLY = 0.017;

/** By road type: 1 street, 2 avenue. People and goods a tile carries before it slows down. */
export const ROAD_CAPACITY = [1, 380, 1300];
export const AVENUE_COST = 24;

/** Each tower level adds this much. */
export const TOWER_UP = { damage: 0.6, range: 0.7, power: 0.5, hp: 0.4, cost: 1.4 };
export const MAX_TOWER = 5;
/** Sieges survived before towers may reach each level. */
export const TOWER_WAVE = [0, 0, 1, 8, 16, 28];

export const ROAD_COST = 8;
export const BRIDGE_COST = 40;
export const ZONE_COST = 4;
export const ZONE_REACH = 2; // tiles from a road that zones and services may sit

// Indexed by building level 1..3 (index 0 unused)
export const PEOPLE = [0, 5, 12, 28];
export const SHOP_JOBS = [0, 4, 9, 20];
export const WORK_JOBS = [0, 6, 12, 20];
export const ZONE_POWER = [0, 0.25, 0.6, 1.4];
/** City population needed before buildings may reach level 2 and 3. */
export const LEVEL_PEOPLE = [0, 250, 900];
export const TAX = { home: 0.34, shop: 0.6, work: 0.52 }; // per occupied person or job, per day

/** Running a big city costs more per head, so income flattens out instead of snowballing. */
export const CROWD = 4500;

export const CREATURE = {
  hp: 20,
  speed: 2.4, // tiles per second on a road
  dps: 6,
  climbSpeed: 0.35,
};

/** What a creature can be. The hive breeds more of whichever answers the defence that hurt it most. */
export const enum Breed { Plain, Climber, Shelled, Runner, Breaker, Grounded }
export const BREEDS = [
  { name: 'Drone', hp: 1, speed: 1, dps: 1, gun: 1, arc: 1, mortar: 1 },
  { name: 'Climber', hp: 1, speed: 1, dps: 1, gun: 1, arc: 1, mortar: 1 },
  { name: 'Shellback', hp: 1.2, speed: 0.9, dps: 1, gun: 0.35, arc: 1, mortar: 1 },
  { name: 'Runner', hp: 0.8, speed: 1.6, dps: 0.8, gun: 1, arc: 1, mortar: 0.2 },
  { name: 'Breaker', hp: 28, speed: 0.6, dps: 16, gun: 1, arc: 1, mortar: 1 },
  { name: 'Grounded', hp: 1, speed: 1, dps: 1, gun: 1, arc: 0.4, mortar: 1 },
];
export const BREAKER_FROM = 10; // first siege that brings breakers
export const BREAKER_EVERY = 300; // one per this many creatures
/** Sieges before the hive adapts at full speed. Early on there are few defences to choose from. */
export const SLOW_LEARNER = 10;
export const MAX_BRED = 0.85; // most of a horde that can be specially bred

export type Trait = 'climb' | 'shell' | 'run' | 'ground';
/** Share of the horde stopped by walls, or of the damage done by one weapon, that makes the hive answer it. */
export const TRIGGER: Record<Trait, number> = { climb: 0.16, shell: 0.44, run: 0.56, ground: 0.5 };

export type TechId =
  | 'masonry' | 'drills' | 'magazines' | 'concrete' | 'turbines' | 'grid' | 'optics' | 'filters' | 'crews' | 'coils' | 'powder' | 'expedition';
export interface TechDef { id: TechId; name: string; age: number; /** Sieges survived before it can be studied. */ wave: number; cost: number; text: string }
export const AGES = [
  { name: 'Town', people: 0 },
  { name: 'City', people: 900 },
  { name: 'Metropolis', people: 2400 },
];
export const TECHS: TechDef[] = [
  { id: 'masonry', name: 'Masonry', age: 0, wave: 2, cost: 1200, text: 'Walls and gates are 60% stronger' },
  { id: 'drills', name: 'Loading drills', age: 0, wave: 8, cost: 1500, text: 'Ammo reaches towers 50% faster' },
  { id: 'magazines', name: 'Deep magazines', age: 0, wave: 5, cost: 2200, text: 'Guns and mortars hold 60% more ammo' },
  { id: 'grid', name: 'Smart grid', age: 1, wave: 10, cost: 4000, text: 'Towers use 40% less power' },
  { id: 'optics', name: 'Rangefinders', age: 1, wave: 12, cost: 5500, text: 'All towers see 15% further' },
  { id: 'filters', name: 'Filters', age: 1, wave: 9, cost: 5000, text: 'Industry and coal make half the waste' },
  { id: 'crews', name: 'Repair crews', age: 1, wave: 14, cost: 6000, text: 'Buildings are repaired during sieges too' },
  { id: 'turbines', name: 'Tall turbines', age: 1, wave: 17, cost: 9000, text: 'Turbines make 60% more power' },
  { id: 'coils', name: 'Forked coils', age: 1, wave: 20, cost: 14000, text: 'Arc towers hit twice as many creatures' },
  { id: 'powder', name: 'Heavy powder', age: 1, wave: 22, cost: 14000, text: 'Mortar blasts are 30% wider' },
  { id: 'concrete', name: 'Reinforced concrete', age: 1, wave: 27, cost: 18000, text: 'Walls and gates are twice as strong again' },
  { id: 'expedition', name: 'Expedition force', age: 2, wave: 33, cost: 8000, text: 'Lets you march on the Maw from a neighbouring sector' },
];

export type PolicyId = 'curfew' | 'conscription' | 'rationing';
export const POLICIES: { id: PolicyId; name: string; text: string }[] = [
  { id: 'curfew', name: 'Siege curfew', text: 'Clears the roads for ammo in a siege, but income halves while it lasts' },
  { id: 'conscription', name: 'Conscription', text: 'Towers fire 25% faster, and income drops by 20%' },
  { id: 'rationing', name: 'Power rationing', text: 'Buildings use 40% less power, but stop growing taller, and shops and industry earn 12% less' },
];

/** What a player can build once this many sieges are behind them. Anything not listed is there from the start. */
export const UNLOCK: Partial<Record<string, number>> = { avenue: 1, arc: 2, mortar: 4, depot: 6 };

// ---- The campaign: hold the home zone, break out, then take the Maw.
/** Sieges to survive before any other sector can be settled. */
export const BREAKOUT = 25;
/** After that, one more outpost is allowed for every few sieges survived. */
export const CLAIM_EVERY = 3;
/** The hive takes a new sector after these sieges, which opens a second and third front on the home zone. */
export const BLIGHT_AT = [9, 17];
/** Once the city has broken out, it spreads again this often. */
export const BLIGHT_EVERY = 5;
/** Every fifth siege is a big one. */
export const BIG_EVERY = 5;
export const BIG_SIZE = 1.3;

export const MARCH_COST = 6000;
export const HIVE_HEARTS = 5;
export const HEART_HP = 36000;
/** Tiles around the hive's heart where nothing can be built. */
export const HEART_ROOM = 6;
/** Towers further from the heart than this cannot hurt it, whatever their range. */
export const HEART_REACH = 20;
/** A broken heart provokes one siege this much bigger than usual, but every later horde is smaller by HEART_LOSS. */
export const HEART_RAGE = 1.25;
export const HEART_LOSS = 0.13;
/** Paid for each broken heart, and the seconds to catch your breath before the hive's answer. */
export const HEART_PAY = 5000;
export const HEART_PAUSE = 60;
/** Share of the usual damage a heart takes during a siege, and what it regrows per siege when left alone. */
export const HEART_GUARD = 0.35;
export const HEART_REGROW = 0.1;
/** How hard each weapon hits the heart, compared with one creature. */
export const HEART_HIT = { gun: 1, arc: 3, mortar: 6 } as const;

// Movement costs for the flow field. Roads are cheap, which is what makes the horde follow them.
export const PATH = { road: 10, avenue: 8, grass: 24, forest: 42, ford: 45, wallBase: 60, wallPerHp: 0.8, climb: 50 };

export const FIRST_SIEGE_DAYS = 8;
export const SIEGE_GAP_DAYS = 10;
export const SIEGE_TIMEOUT = 220; // seconds before the last few creatures slink home
export const STRAGGLERS = 0.1; // if more of the horde than this is left by then, it makes for the hall instead
export const RUSH_TIME = 120; // seconds that last rush may take, so a siege always ends
/** Health of the whole horde, in multiples of CREATURE.hp. It toughens fast at first, and slowly once numbers do the work. */
export const siegeHealth = (survived: number) =>
  1 + 0.23 * Math.min(survived, 10) + 0.06 * Math.max(0, Math.min(survived, BREAKOUT) - 10) + 0.02 * Math.max(0, survived - BREAKOUT);
/** Horde size by siege. Doubles every few sieges until the hive has found its feet, then climbs steadily, then more gently once the city breaks out. */
export const HORDE = { first: 34, young: 1.24, youngUntil: 12, grown: 1.062, old: 1.025 };
export const siegeBase = (n: number) =>
  Math.round(HORDE.first * Math.pow(HORDE.young, Math.min(n, HORDE.youngUntil) - 1)
    * Math.pow(HORDE.grown, Math.max(0, Math.min(n, BREAKOUT) - HORDE.youngUntil))
    * Math.pow(HORDE.old, Math.max(0, n - BREAKOUT)) * (n % BIG_EVERY === 0 ? BIG_SIZE : 1));

export interface SectorDef { name: string; trait: string; perk: 'none' | 'wind' | 'ore' | 'farm' }
export const SECTOR_DEFS: SectorDef[] = [
  { name: 'Highmoor', trait: 'Windy: turbines make double power', perk: 'wind' },
  { name: 'Stonecut', trait: 'Ore: industry pays 50% more', perk: 'ore' },
  { name: 'The Maw', trait: 'Home of the hive', perk: 'none' },
  { name: 'Barleyfield', trait: 'Fertile: homes hold 25% more people', perk: 'farm' },
  { name: 'Homeground', trait: 'Your first town', perk: 'none' },
  { name: 'Redwater', trait: 'River crossing: every eastern attack passes through', perk: 'none' },
  { name: 'Galehead', trait: 'Windy: turbines make double power', perk: 'wind' },
  { name: 'Greenhollow', trait: 'Fertile: homes hold 25% more people', perk: 'farm' },
  { name: 'Ashfall', trait: 'Ore: industry pays 50% more', perk: 'ore' },
];
export const HOME_SECTOR = 4;
export const HIVE_SECTOR = 2;

export const idx = (x: number, z: number) => z * N + x;
export const inside = (x: number, z: number) => x >= 0 && z >= 0 && x < N && z < N;
export const sectorAt = (x: number, z: number) =>
  Math.floor(z / SECTOR) * SECTORS + Math.floor(x / SECTOR);
export const sectorCentre = (s: number): [number, number] => [
  (s % SECTORS) * SECTOR + SECTOR / 2,
  Math.floor(s / SECTORS) * SECTOR + SECTOR / 2,
];
export const sectorsTouch = (a: number, b: number) =>
  Math.abs((a % SECTORS) - (b % SECTORS)) +
    Math.abs(Math.floor(a / SECTORS) - Math.floor(b / SECTORS)) === 1;

// ---- Orders and money.
/** Focus fire: all towers in reach fire faster at one spot for a few seconds. */
export const FOCUS = { radius: 2.5, time: 6, wait: 18, haste: 1.75, weight: 4 };
export const DEBT_FLOOR = -3000;
export const DEBT_HASTE = 0.7; // how fast unpaid crews fire
/** Emergency money after a siege for a town that is broke and losing more. */
export const RELIEF = { below: 500, base: 1500, perSiege: 100, every: 3 };
/** Paid for a siege with nothing lost, and the bonus for calling it with this share of the wait still to go. */
export const CLEAN_PAY = { perSiege: 400, most: 5000, early: 0.25, earlyShare: 0.4 };
/** Share of what a tower's upgrades cost that rebuilding it at the same level costs. */
export const REBUILD_UPGRADES = 0.5;
export const RATION_LOSS = 0.12;
/** Trips that cannot be made at all count as this many times slower than an empty road. */
export const CUT_OFF_DELAY = 4;
export const UNDO_STEPS = 10;

// ---- Named sieges.
export type OmenId = 'stampede' | 'iron' | 'beasts' | 'prongs';
export interface Omen { id: OmenId; name: string; text: string; size: number }
export const OMENS: Omen[] = [
  { id: 'stampede', name: 'Stampede', text: 'Most of it will be runners, too fast for mortars. Guns and arcs stop them.', size: 0.8 },
  { id: 'iron', name: 'Iron tide', text: 'Most of it will be shellbacks, which shrug off guns. Bring arcs and mortars.', size: 0.8 },
  { id: 'beasts', name: 'Siege beasts', text: 'A smaller horde with four times the breakers. Focus fire brings them down.', size: 0.6 },
  { id: 'prongs', name: 'Two-pronged', text: 'Half of it will come from another edge of the map. Check both pink trails.', size: 0.85 },
];
export const OMEN_FROM = 6; // then two in every five sieges: 6, 8, 11, 13, 16, 18...
export const STAMPEDE = 0.7; // share of runners
export const IRON = 0.6; // share of shellbacks
export const BEASTS = 4; // times the usual breakers
