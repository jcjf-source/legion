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
  | 'turbine' | 'coal' | 'wall' | 'gate' | 'gun' | 'arc' | 'mortar';

export interface KindDef {
  name: string;
  size: number;
  hp: number;
  cost: number;
  upkeep: number; // per day
  supply?: number;
  power?: number;
  waste?: number;
  /** How far the hive will go out of its way to reach it. Lower is more tempting, absent is ignored. */
  lure?: number;
}

export const KINDS: Record<Kind, KindDef> = {
  hall: { name: 'City hall', size: 3, hp: 2500, cost: 0, upkeep: 0, supply: 8, lure: 0 },
  outpost: { name: 'Outpost', size: 2, hp: 900, cost: 1200, upkeep: 15, supply: 6, lure: 60 },
  home: { name: 'Homes', size: 1, hp: 90, cost: 0, upkeep: 0, lure: 160 },
  shop: { name: 'Shops', size: 1, hp: 90, cost: 0, upkeep: 0, lure: 160 },
  work: { name: 'Industry', size: 1, hp: 130, cost: 0, upkeep: 0, waste: 1, lure: 120 },
  turbine: { name: 'Wind turbine', size: 1, hp: 120, cost: 350, upkeep: 4, supply: 10, lure: 160 },
  coal: { name: 'Coal plant', size: 3, hp: 700, cost: 1800, upkeep: 45, supply: 90, waste: 25, lure: 60 },
  wall: { name: 'Wall', size: 1, hp: 320, cost: 12, upkeep: 0.1 },
  gate: { name: 'Gate', size: 1, hp: 240, cost: 40, upkeep: 0.5 },
  gun: { name: 'Gun tower', size: 1, hp: 260, cost: 300, upkeep: 5, power: 2, lure: 180 },
  arc: { name: 'Arc tower', size: 1, hp: 320, cost: 550, upkeep: 9, power: 5, lure: 180 },
  mortar: { name: 'Mortar', size: 1, hp: 220, cost: 800, upkeep: 12, power: 4, lure: 180 },
};

export const WEAPONS = {
  gun: { range: 8.5, min: 0, cooldown: 0.2, damage: 9 },
  arc: { range: 4.6, min: 0, cooldown: 0.8, damage: 24, targets: 10 },
  mortar: { range: 17, min: 4, cooldown: 2.4, damage: 28, splash: 2.1, flight: 0.9 },
} as const;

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
  climberHp: 0.7,
  climbSpeed: 0.35,
};

// Movement costs for the flow field. Roads are cheap, which is what makes the horde follow them.
export const PATH = { road: 10, grass: 24, forest: 42, ford: 45, wallBase: 60, wallPerHp: 0.8, climb: 50 };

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
