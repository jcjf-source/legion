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
  gun: { name: 'Gun tower', size: 1, hp: 260, cost: 300, upkeep: 5, power: 2, lure: 180 },
  arc: { name: 'Arc tower', size: 1, hp: 320, cost: 550, upkeep: 9, power: 5, lure: 180 },
  mortar: { name: 'Mortar', size: 1, hp: 220, cost: 800, upkeep: 12, power: 4, lure: 180 },
};

export const WEAPONS = {
  gun: { range: 8.5, min: 0, cooldown: 0.2, damage: 9 },
  arc: { range: 4.6, min: 0, cooldown: 0.8, damage: 24, targets: 10 },
  mortar: { range: 17, min: 4, cooldown: 2.4, damage: 22, splash: 2.1, flight: 0.9 },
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
export const MAX_TOWER = 3;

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

export const CREATURE = {
  hp: 20,
  hpGrowth: 0.06, // extra health per siege survived
  speed: 2.4, // tiles per second on a road
  dps: 6,
  climbSpeed: 0.35,
};

/** What a creature can be. The hive breeds more of whichever answers the defence that hurt it most. */
export const enum Breed { Plain, Climber, Shelled, Runner, Breaker }
export const BREEDS = [
  { name: 'Drone', hp: 1, speed: 1, dps: 1, gun: 1, mortar: 1 },
  { name: 'Climber', hp: 0.7, speed: 1, dps: 1, gun: 1, mortar: 1 },
  { name: 'Shellback', hp: 1.2, speed: 0.9, dps: 1, gun: 0.35, mortar: 1 },
  { name: 'Runner', hp: 0.6, speed: 1.6, dps: 0.8, gun: 1, mortar: 0.35 },
  { name: 'Breaker', hp: 28, speed: 0.6, dps: 16, gun: 1, mortar: 1 },
];
export const BREAKER_FROM = 4; // first siege that brings breakers
export const BREAKER_EVERY = 300; // one per this many creatures
export const MAX_BRED = 0.85; // most of a horde that can be specially bred

export type Trait = 'climb' | 'shell' | 'run';

export type TechId =
  | 'masonry' | 'drills' | 'grid' | 'optics' | 'filters' | 'crews' | 'coils' | 'powder' | 'expedition';
export interface TechDef { id: TechId; name: string; age: number; cost: number; text: string }
export const AGES = [
  { name: 'Town', people: 0 },
  { name: 'City', people: 900 },
  { name: 'Metropolis', people: 2400 },
];
export const TECHS: TechDef[] = [
  { id: 'masonry', name: 'Masonry', age: 0, cost: 1200, text: 'Walls and gates are 60% stronger' },
  { id: 'drills', name: 'Loading drills', age: 0, cost: 1500, text: 'Ammo reaches towers 50% faster' },
  { id: 'grid', name: 'Smart grid', age: 1, cost: 4000, text: 'Towers use 40% less power' },
  { id: 'optics', name: 'Rangefinders', age: 1, cost: 5500, text: 'All towers see 15% further' },
  { id: 'filters', name: 'Filters', age: 1, cost: 5000, text: 'Industry and coal make half the waste' },
  { id: 'crews', name: 'Repair crews', age: 1, cost: 6000, text: 'Buildings are repaired during sieges too' },
  { id: 'coils', name: 'Forked coils', age: 2, cost: 14000, text: 'Arc towers hit twice as many creatures' },
  { id: 'powder', name: 'Heavy powder', age: 2, cost: 14000, text: 'Mortar blasts are 30% wider' },
  { id: 'expedition', name: 'Expedition force', age: 2, cost: 15000, text: 'Lets you strike the hive from a neighbouring sector' },
];

export type PolicyId = 'curfew' | 'conscription' | 'rationing';
export const POLICIES: { id: PolicyId; name: string; text: string }[] = [
  { id: 'curfew', name: 'Siege curfew', text: 'Clears the roads for ammo in a siege, but income halves while it lasts' },
  { id: 'conscription', name: 'Conscription', text: 'Towers fire 25% faster, and income drops by 20%' },
  { id: 'rationing', name: 'Power rationing', text: 'Buildings use 40% less power, but stop growing taller' },
];

export const STRIKE_COST = 8000;
export const STRIKE_SIZE = 1.35; // a strike provokes a siege this much bigger than usual
export const HIVE_HEARTS = 3;

// Movement costs for the flow field. Roads are cheap, which is what makes the horde follow them.
export const PATH = { road: 10, avenue: 8, grass: 24, forest: 42, ford: 45, wallBase: 60, wallPerHp: 0.8, climb: 50 };

export const FIRST_SIEGE_DAYS = 8;
export const SIEGE_GAP_DAYS = 6;
export const SIEGE_TIMEOUT = 220; // seconds before leftover creatures slink home
export const siegeBase = (n: number) => Math.round(45 * Math.pow(1.48, n));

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
