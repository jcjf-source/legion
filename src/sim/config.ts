// Every balance number lives here, so tuning never means hunting through the code.

export const SECTOR = 48;
export const SECTORS = 5;
export const N = SECTOR * SECTORS;
export const TILES = N * N;

export const DT = 1 / 20; // seconds of game time per tick
export const DAY = 20; // seconds per day at normal speed
export const MAX_CREATURES = 4000;

export const enum T { Grass, Forest, Mountain, Water, Ford }
export const enum Z { None, Home, Shop, Work }
export const enum Owner { None, City, Hive }

export type Kind =
  | 'hall' | 'outpost' | 'camp' | 'home' | 'shop' | 'work'
  | 'turbine' | 'coal' | 'depot' | SiteKind | 'warehouse' | 'foundry' | ServiceKind | 'wall' | 'gate' | 'gun' | 'arc' | 'mortar'
  | 'watch' | 'battery' | 'barracks';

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
  hall: { name: 'City hall', size: 3, hp: 1800, cost: 0, upkeep: 0, supply: 8, lure: 0, stores: true },
  camp: { name: 'Mining camp', size: 2, hp: 700, cost: 600, upkeep: 8, supply: 10, lure: 260, stores: true },
  outpost: { name: 'Outpost', size: 2, hp: 900, cost: 1200, upkeep: 15, supply: 6, lure: 60, stores: true },
  home: { name: 'Homes', size: 1, hp: 90, cost: 0, upkeep: 0, lure: 160 },
  shop: { name: 'Shops', size: 1, hp: 90, cost: 0, upkeep: 0, lure: 160 },
  work: { name: 'Industry', size: 1, hp: 130, cost: 0, upkeep: 0, waste: 1, lure: 120 },
  turbine: { name: 'Wind turbine', size: 1, hp: 120, cost: 350, upkeep: 4, supply: 10, lure: 160 },
  coal: { name: 'Coal plant', size: 3, hp: 700, cost: 1800, upkeep: 45, supply: 90, waste: 25, lure: 60 },
  depot: { name: 'Ammo depot', size: 2, hp: 500, cost: 700, upkeep: 12, power: 1, lure: 90, stores: true },
  sawmill: { name: 'Sawmill', size: 2, hp: 340, cost: 500, upkeep: 8, power: 2, lure: 180 },
  quarry: { name: 'Quarry', size: 2, hp: 480, cost: 900, upkeep: 14, power: 3, lure: 180 },
  mine: { name: 'Mine', size: 2, hp: 480, cost: 1400, upkeep: 18, power: 4, lure: 300 },
  farm: { name: 'Farm', size: 2, hp: 300, cost: 700, upkeep: 10, power: 1 },
  foundry: { name: 'Foundry', size: 2, hp: 560, cost: 2200, upkeep: 20, power: 6, waste: 6, lure: 150 },
  warehouse: { name: 'Warehouse', size: 2, hp: 500, cost: 600, upkeep: 6, lure: 90 },
  park: { name: 'Park', size: 1, hp: 120, cost: 150, upkeep: 2 },
  fire: { name: 'Fire station', size: 2, hp: 520, cost: 900, upkeep: 20, power: 2, lure: 150 },
  clinic: { name: 'Clinic', size: 2, hp: 420, cost: 1200, upkeep: 26, power: 3, lure: 150 },
  school: { name: 'School', size: 2, hp: 420, cost: 1600, upkeep: 30, power: 3, lure: 150 },
  market: { name: 'Market', size: 2, hp: 360, cost: 800, upkeep: 10, power: 2, lure: 150 },
  wall: { name: 'Wall', size: 1, hp: 320, cost: 12, upkeep: 0.1 },
  gate: { name: 'Gate', size: 1, hp: 240, cost: 40, upkeep: 0.5 },
  gun: { name: 'Gun tower', size: 1, hp: 260, cost: 300, upkeep: 4, power: 2, lure: 180 },
  arc: { name: 'Arc tower', size: 1, hp: 320, cost: 550, upkeep: 7, power: 5, lure: 180 },
  mortar: { name: 'Mortar', size: 1, hp: 220, cost: 800, upkeep: 9, power: 4, lure: 180 },
  watch: { name: 'Watchtower', size: 1, hp: 280, cost: 450, upkeep: 6, power: 1, lure: 180 },
  battery: { name: 'Battery', size: 2, hp: 420, cost: 1000, upkeep: 8, lure: 150 },
  barracks: { name: 'Barracks', size: 2, hp: 720, cost: 1500, upkeep: 30, power: 2, lure: 150 },
};

export const WEAPONS = {
  gun: { range: 8.5, min: 0, cooldown: 0.25, damage: 10 },
  arc: { range: 4.6, min: 0, cooldown: 0.8, damage: 24, targets: 10 },
  mortar: { range: 17, min: 4, cooldown: 2.4, damage: 18, splash: 2, targets: 16, flight: 0.9 },
} as const;

/**
 * From level 3 a tower can be refitted in one of two ways. `range` is added, and `cooldown`, `damage` and `power` multiply
 * what the plain tower does. The rest is particular to each and lives in `Sim.fire`.
 */
export interface Form { name: string; text: string; cost: number; range: number; cooldown: number; damage: number; power: number }
export const FORM_FROM = 3;
export const FORMS: Record<'gun' | 'arc' | 'mortar', [Form, Form]> = {
  gun: [
    { name: 'Flak gun', text: 'Shells burst among up to 6 creatures. The one gun that hits winged ones well, and it goes for them first.', cost: 500, range: 1.5, cooldown: 1, damage: 0.45, power: 1.25 },
    { name: 'Long gun', text: 'Slow, heavy shots that reach far, pierce armour and pick out breakers, spitters, carriers and menders.', cost: 600, range: 5, cooldown: 4, damage: 5.5, power: 1.25 }],
  arc: [
    { name: 'Storm coil', text: 'Hits twice as many at once, harder and from further away, for half as much power again.', cost: 700, range: 1.5, cooldown: 1, damage: 1.3, power: 1.5 },
    { name: 'Stun coil', text: 'Reaches much further and slows whatever it hits to a crawl, so other towers get longer to shoot.', cost: 700, range: 3, cooldown: 1, damage: 1, power: 1.25 }],
  mortar: [
    { name: 'Fire mortar', text: 'Leaves the ground burning, which even runners cannot outpace.', cost: 900, range: 0, cooldown: 1.15, damage: 0.8, power: 1.25 },
    { name: 'Great mortar', text: 'Much wider blasts from much further away, but it is slow and has a bigger blind spot.', cost: 1000, range: 6, cooldown: 1.7, damage: 1.5, power: 1.5 }],
};
export const FLAK = { targets: 6, radius: 1.8, air: 8 };
/** How much harder a long gun hits the kinds it goes for first: breakers, spitters, carriers and menders. */
export const LONG = 1.5;
export const STUN = { time: 1.8, pace: 0.35 };
export const BURN = { radius: 1.7, time: 5, damage: 14, targets: 20 }; // damage a second
export const GREAT = { min: 7, splash: 1.6, targets: 30 };
/** How far a watchtower's view helps other towers, and how much further they then reach. */
export const WATCH = { radius: 7, range: 1.25 };
/** Power that a battery can lend to towers, and for how many seconds when full. */
export const BATTERY = { power: 40, time: 60 };
/** The squad that a barracks turns out for each siege. It guards the ground within `reach`, and trains as tower levels open. */
export const SQUAD = { men: 8, reach: 13, hp: 150, speed: 2.3, sight: 3.2, cooldown: 0.5, damage: 16, most: 160 };

// ---- Materials. They come from sites on the right ground, and travel to a store by road.
export type SiteKind = 'sawmill' | 'quarry' | 'mine' | 'farm';
export type Material = 'timber' | 'stone' | 'ore';
/** Patches in the grass, kept apart from the terrain because they change nothing but what a site can work there. */
export const enum Soil { None, Ore = 10, Fertile = 11 }
/**
 * What a site works, how far it reaches, the tiles it needs for a full crew, how much better the best sites do, and what
 * a full site brings in a day: loads of its material, or money where it has none.
 */
export const SITES: Record<SiteKind, { ground: number; radius: number; need: number; best: number; perDay: number; makes?: Material }> = {
  sawmill: { ground: T.Forest, radius: 4.5, need: 38, best: 1.4, perDay: 8, makes: 'timber' },
  quarry: { ground: T.Mountain, radius: 3.6, need: 17, best: 1.4, perDay: 6, makes: 'stone' },
  mine: { ground: Soil.Ore, radius: 3.6, need: 18, best: 1.4, perDay: 6, makes: 'ore' },
  farm: { ground: Soil.Fertile, radius: 3.8, need: 26, best: 1.4, perDay: 110 },
};
/** Ore that a foundry uses in a day, how much harder guns and mortars hit for each one that has enough, and how many count. */
export const FOUNDRY = { ore: 4, hit: 0.25, most: 2 };
/** How far a farm's fresh food reaches, and what it adds to a home's appeal. */
export const FARM = { radius: 7, appeal: 0.15 };
// ---- City services. Each covers the ground around it, and opens once the city has grown.
export type ServiceKind = 'park' | 'fire' | 'clinic' | 'school' | 'market';
/** People the city must have reached, how far the service reaches (0 means the whole city), and what it adds to a home's appeal. */
export const SERVICES: Record<ServiceKind, { people: number; radius: number; appeal: number }> = {
  park: { people: 250, radius: 5, appeal: 0.3 },
  fire: { people: 500, radius: 10, appeal: 0.25 },
  market: { people: 700, radius: 0, appeal: 0 },
  clinic: { people: 900, radius: 10, appeal: 0.25 },
  school: { people: 1200, radius: 0, appeal: 0 },
};
/** What a powered shop a short walk away adds to a home's appeal, and what each unit of pollution there takes off. */
export const APPEAL = { shop: 0.2, waste: 0.5 };
/** A home with full appeal pays this much more than one with none. */
export const APPEAL_TAX = 0.6;
/** Appeal that a home needs before it can become a landmark. */
export const LANDMARK_APPEAL = 0.5;
/** Waste that a park soaks up, the largest share of the city's waste that parks can soak up together, and the pollution each takes off its surroundings. */
export const PARK_SOAK = { each: 2, most: 0.2, near: 0.12 };
/** Share of full health that a fire station mends each second of a siege, for everything in its reach. */
export const FIRE_MEND = 0.012;
/** What each school takes off the price of research, and how many schools count. */
export const SCHOOL = { off: 0.15, most: 2 };
/** Prices at a market for one load, and how many change hands at a time. What does not fit in the stores sells for `sell` too. */
export const MARKET = { sell: 12, buy: 30, lot: 20 };

export const START_TIMBER = 80;
/** What the city hall can store of each material, and what every warehouse adds. */
export const STORE = { hall: 200, warehouse: 300 };
/** What the hall's own people bring in a day, so a town without a site is slow but never stuck. */
export const FORAGE: Record<Material, number> = { timber: 2, stone: 1, ore: 0 };
/** What a neighbour pays for each load that finds the stores full. */
export const SURPLUS = 8;
/** When rebuilding, each load from a store that is over half full saves this much, up to half the price. */
export const MEND = 12;
/** Lorries on the road from a full site, compared with commuters. */
export const LORRIES = 14;
/** A stone wall: price and stone for each tile, and how much more it stands than a timber one. */
export const STONE_WALL = { cost: 24, gate: 60, stone: 3, strength: 2.4 };
export const TIMBER_WALL = 1;
/** How far from the hall to look for the best site. */
export const HOME_REACH = 23;
/** Materials to raise a tower to each level, as [timber, stone]. The first level only ever needs money. */
export const TOWER_MATERIAL: [number, number][] = [[0, 0], [0, 0], [5, 0], [5, 10], [12, 24], [18, 45]];

/** Shots a full tower holds. The arc tower runs on power alone. */
export const MAGAZINE = { gun: 220, mortar: 15 } as const;
/** Share of a full load that arrives each second at a tower right beside a depot. */
export const RESUPPLY = 0.017;

/** By road type: 1 street, 2 avenue. People and goods a tile carries before it slows down. */
export const ROAD_CAPACITY = [1, 380, 1300];
export const AVENUE_COST = 24;

/** Each tower level adds this much. */
export const TOWER_UP = { damage: 0.6, range: 0.7, power: 0.5, hp: 0.4, cost: 1.4, upkeep: 0.35 };
export const MAX_TOWER = 5;
/** Sieges survived before towers may reach each level. */
export const TOWER_WAVE = [0, 0, 1, 6, 12, 20];

export const ROAD_COST = 8;
export const BRIDGE_COST = 40;
export const ZONE_COST = 4;
export const ZONE_REACH = 2; // tiles from a road that zones and services may sit

// Indexed by building level 1..4 (index 0 unused). Level 4 is a landmark.
export const PEOPLE = [0, 5, 12, 28, 50];
export const SHOP_JOBS = [0, 4, 9, 20, 34];
export const WORK_JOBS = [0, 6, 12, 20, 34];
export const ZONE_POWER = [0, 0.25, 0.6, 1.4, 2.6];
/** People in landmark homes are better off, so each pays this many times the usual. It covers the crowding and power they add. */
export const LANDMARK_PAY = 1.6;
/** City population needed before buildings may reach level 2, 3 and 4. */
export const LEVEL_PEOPLE = [0, 250, 900, 2400];
export const MAX_ZONED = 4;
/** What a landmark asks for: this many sieges survived, clean air and a lit shop within so many road tiles for homes. */
export const LANDMARK = { siege: 10, waste: 0.15, shop: 10, chance: 0.35 };
/** Pollution that stops homes growing to level 2 and 3. */
export const HOME_WASTE = 0.35;
/** How a shop's pay follows its shoppers: full pay at this many per job, within these limits. */
export const TRADE = { perJob: 1.1, least: 0.4, most: 1.25 };
/** Shoppers walk past a full shop, up to this many road tiles further. */
export const SHOP_DETOUR = 8;
export const TAX = { home: 0.34, shop: 0.75, work: 0.52 }; // per occupied person or job, per day

/** Running a big city costs more per head, so income flattens out instead of snowballing. */
export const CROWD = 4400;

export const CREATURE = {
  hp: 20,
  speed: 2.4, // tiles per second on a road
  dps: 6,
  climbSpeed: 0.35,
};

/** What a creature can be. The hive breeds more of whichever answers the defence that hurt it most. */
export const enum Breed { Plain, Climber, Shelled, Runner, Breaker, Grounded, Winged, Spitter, Mender, Carrier }
export const BREEDS = [
  { name: 'Drone', hp: 1, speed: 1, dps: 1, gun: 1, arc: 1, mortar: 1 },
  { name: 'Climber', hp: 1, speed: 1, dps: 1, gun: 1, arc: 1, mortar: 1 },
  { name: 'Shellback', hp: 1.2, speed: 0.9, dps: 1, gun: 0.35, arc: 1, mortar: 1 },
  { name: 'Runner', hp: 0.8, speed: 1.6, dps: 0.8, gun: 1, arc: 1, mortar: 0.2 },
  { name: 'Breaker', hp: 28, speed: 0.6, dps: 16, gun: 1, arc: 1, mortar: 1 },
  { name: 'Grounded', hp: 1, speed: 1, dps: 1, gun: 1, arc: 0.4, mortar: 1 },
  { name: 'Winged', hp: 0.8, speed: 1.2, dps: 0.8, gun: 0.4, arc: 0.7, mortar: 0 },
  { name: 'Spitter', hp: 1.6, speed: 0.9, dps: 1, gun: 1, arc: 1, mortar: 1 },
  { name: 'Mender', hp: 3, speed: 0.9, dps: 0.5, gun: 1, arc: 1, mortar: 1 },
  { name: 'Carrier', hp: 14, speed: 0.65, dps: 6, gun: 1, arc: 1, mortar: 1 },
];
/** Kinds that join every horde once the hive is old enough, whatever the city does. Their share grows by `grow` each siege, up to `most`. */
export const RARE = [
  { breed: Breed.Winged, name: 'Winged ones', from: 11, share: 0.03, grow: 0.0035, most: 0.09, text: 'They fly straight over walls to your buildings. Mortars cannot touch them and ordinary guns mostly miss, so refit a few as flak guns. Soldiers from a barracks help too.' },
  { breed: Breed.Spitter, name: 'Spitters', from: 14, share: 0.02, grow: 0.003, most: 0.06, text: 'They stop short and spit acid at towers and walls. Mortars and long guns outreach them, and long guns go for them first.' },
  { breed: Breed.Carrier, name: 'Carriers', from: 17, share: 0.003, grow: 0.0002, most: 0.006, text: 'They burst into six more creatures when they die, so kill them well away from town.' },
  { breed: Breed.Mender, name: 'Menders', from: 20, share: 0.01, grow: 0.0006, most: 0.018, text: 'They heal the creatures around them. Aim focus fire at them, or let long guns pick them out.' },
];
/** Each of these kinds is worth several plain creatures, so once one has joined, the whole horde is this much smaller. */
export const RARE_ROOM = 0.04;
export const SPIT = { range: 5.5, every: 2, damage: 34 };
/** Each second, a share of full health to this many of the wounded nearby. Two menders do no more for a creature than one. */
export const MEND_HORDE = { radius: 2.5, share: 0.09, targets: 12 };
export const BROOD = 6;
export const BREAKER_FROM = 7; // first siege that brings breakers
export const BREAKER_EVERY = 150; // one per this many creatures
export const LAST_STAND = 2; // times the usual breakers in the siege before the city breaks out
/** Sieges before the hive adapts at full speed. Early on there are few defences to choose from. */
export const SLOW_LEARNER = 10;
export const MAX_BRED = 0.85; // most of a horde that can be specially bred

export type Trait = 'climb' | 'shell' | 'run' | 'ground';
/** Share of the horde stopped by walls, or of the damage done by one weapon, that makes the hive answer it. */
export const TRIGGER: Record<Trait, number> = { climb: 0.16, shell: 0.44, run: 0.5, ground: 0.46 };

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
  { id: 'turbines', name: 'Tall turbines', age: 1, wave: 17, cost: 8000, text: 'Turbines make 60% more power' },
  { id: 'coils', name: 'Forked coils', age: 1, wave: 20, cost: 10000, text: 'Arc towers hit twice as many creatures' },
  { id: 'powder', name: 'Heavy powder', age: 1, wave: 22, cost: 10000, text: 'Mortar blasts are 30% wider' },
  { id: 'concrete', name: 'Reinforced concrete', age: 1, wave: 27, cost: 12000, text: 'Walls and gates are twice as strong again' },
  { id: 'expedition', name: 'Expedition force', age: 2, wave: 39, cost: 6000, text: 'Lets you march on the Maw from a neighbouring sector' },
];

export type CharterId = 'garden' | 'foundry' | 'market' | 'arsenal' | 'streets' | 'grids' | 'highrise' | 'militia';
export interface Charter { id: CharterId; name: string; text: string }
/** One permanent choice of two after each of these sieges. */
export const CHARTERS: { siege: number; pair: [Charter, Charter] }[] = [
  { siege: 5, pair: [
    { id: 'garden', name: 'Garden city', text: 'Homes put up with four times as much pollution' },
    { id: 'foundry', name: 'Foundry', text: 'Industry earns 25% more, and makes 25% more waste' }] },
  { siege: 10, pair: [
    { id: 'market', name: 'Market town', text: 'Shops earn 20% more' },
    { id: 'arsenal', name: 'Arsenal', text: 'All towers fire 10% faster, and ammo reaches them 30% faster' }] },
  { siege: 15, pair: [
    { id: 'streets', name: 'Wide streets', text: 'Streets and avenues carry 15% more' },
    { id: 'grids', name: 'Local grids', text: 'Turbines make twice the power, with no waste to feed the hive' }] },
  { siege: 20, pair: [
    { id: 'highrise', name: 'High rises', text: 'Homes of level 3 and 4 hold 20% more people, and a crowded city costs less to run' },
    { id: 'militia', name: 'Militia', text: 'Walls and gates are 40% stronger, and towers 30% stronger' }] },
];
export const CHARTER = { garden: 4, foundry: 1.25, market: 1.2, arsenal: 1.3, arsenalHaste: 1.1, streets: 1.15, grids: 2, highrise: 1.2, highriseCrowd: 1.15, militia: 1.4, militiaTowers: 1.3 };

export type PolicyId = 'curfew' | 'conscription' | 'rationing';
export const POLICIES: { id: PolicyId; name: string; text: string }[] = [
  { id: 'curfew', name: 'Siege curfew', text: 'Clears the roads for ammo in a siege, but income halves while it lasts' },
  { id: 'conscription', name: 'Conscription', text: 'Towers fire 25% faster, and income drops by 20%' },
  { id: 'rationing', name: 'Power rationing', text: 'Buildings use 40% less power, but stop growing taller, and shops and industry earn 12% less' },
];

/** What a player can build once this many sieges are behind them. Anything not listed is there from the start. */
export const UNLOCK: Partial<Record<string, number>> = { avenue: 1, arc: 2, mortar: 4, depot: 6, quarry: 2, farm: 3, stonewall: 3, warehouse: 5, mine: 7, foundry: 8, watch: 9, battery: 10, barracks: 12 };

// ---- The campaign: hold the home zone, break out, then take the Maw.
/** Sieges to survive before any other sector can be settled. */
export const BREAKOUT = 25;
/** After that, one more outpost is allowed for every second siege survived. */
export const CLAIM_EVERY = 2;
/** Sieges to survive before each small camp can go in a sector next to the city or another camp, long before outposts. */
export const CAMP_AT = [8, 14, 20];
export const CAMP_FROM = CAMP_AT[0];
/** Sites do this much better in a sector known for their ground: near home, and in the outer ring of the map. */
export const PERK_YIELD = { near: 1.5, far: 2 };
export const PERK_SITE: Partial<Record<SiteKind, Perk>> = { mine: 'ore', farm: 'farm', sawmill: 'wood', quarry: 'rock' };
/** The hive takes a new sector after these sieges, which opens a second and third front on the home zone. */
export const BLIGHT_AT = [9, 17];
/** Once the city has broken out, it spreads again this often. */
export const BLIGHT_EVERY = 8;
/** Every fifth siege is a big one. */
export const BIG_EVERY = 5;
export const BIG_SIZE = 1.2;

export const MARCH_COST = 5000;
export const HIVE_HEARTS = 5;
export const HEART_HP = 45000;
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

/** Quiet days before each of the first sieges, so there is time to settle in. After those, every gap is the last one. */
const FIRST_GAPS = [16, 14, 13, 12, 11];
export const SIEGE_GAP_DAYS = 10;
export const gapDays = (survived: number) => FIRST_GAPS[survived] ?? SIEGE_GAP_DAYS;
/** Sieges it takes before the city's waste swells the horde in full, so growing early is not punished. */
export const WASTE_RAMP = 5;
/**
 * A hive that has just feasted on a city sends fewer next time, so one lost siege does not lead to the next. It starts
 * once a town that was simply neglected has already fallen. Losses up to `from` do not count, and `per` more is a full meal.
 */
export const GORGE = { after: 16, from: 25, per: 200, most: 0.4 };
export const SIEGE_TIMEOUT = 220; // seconds before the last few creatures slink home
export const STRAGGLERS = 0.1; // if more of the horde than this is left by then, it makes for the hall instead
export const RUSH_TIME = 120; // seconds that last rush may take, so a siege always ends
/** How much tougher creatures get with each siege survived: from, to, step. */
const TOUGH = [[0, 2, 0.2], [2, 4, 0.5], [4, 6, 1.1], [6, 9, 1.55], [9, BREAKOUT, 0.07], [BREAKOUT, 99, 0.05]];
/** Health of the whole horde, in multiples of CREATURE.hp. It toughens fast at first, and slowly once numbers do the work. */
export const siegeHealth = (survived: number) =>
  TOUGH.reduce((hp, [from, to, step]) => hp + step * Math.max(0, Math.min(survived, to) - from), 1);
/** Horde size by siege. Doubles every few sieges until the hive has found its feet, then climbs steadily, then more gently from the fourteenth, and again once the city breaks out. */
export const HORDE = { first: 34, young: 1.26, youngUntil: 9, grown: 1.065, grownUntil: 14, steady: 1.03, old: 1.01 };
/** The first few hordes are smaller still, while a town is finding its feet. */
const EASE = [0.5, 0.7, 0.85, 0.95];
export const siegeBase = (n: number) =>
  Math.round((EASE[n - 1] ?? 1) * HORDE.first * Math.pow(HORDE.young, Math.min(n, HORDE.youngUntil) - 1)
    * Math.pow(HORDE.grown, Math.max(0, Math.min(n, HORDE.grownUntil) - HORDE.youngUntil))
    * Math.pow(HORDE.steady, Math.max(0, Math.min(n, BREAKOUT) - HORDE.grownUntil))
    * Math.pow(HORDE.old, Math.max(0, n - BREAKOUT)) * (n % BIG_EVERY === 0 ? BIG_SIZE : 1));

export type Perk = 'none' | 'wind' | 'ore' | 'farm' | 'wood' | 'rock';
export interface SectorDef { name: string; trait: string; perk: Perk }
/** What each kind of ground is good for. The outer ring of the map is a long way from help, and pays for it. */
const NEAR: Record<Perk, string> = {
  none: '', wind: 'Windy: turbines make double power', ore: 'Ore: mines and industry make 50% more', farm: 'Fertile: farms earn 50% more, and homes hold 25% more people',
  wood: '', rock: '',
};
const FAR: Record<Perk, string> = {
  none: 'Open country', wind: 'High ridges: turbines make triple power', ore: 'Rich ore: mines make twice as much, and industry 50% more', farm: 'Rich soil: farms earn twice as much, and homes hold 25% more people',
  wood: 'Old forest: sawmills cut twice as much', rock: 'Bare crags: quarries break twice as much',
};
const near = (name: string, perk: Perk, trait = NEAR[perk]): SectorDef => ({ name, perk, trait }), far = (name: string, perk: Perk, trait = FAR[perk]): SectorDef => ({ name, perk, trait });
export const SECTOR_DEFS: SectorDef[] = [
  far('Frostholt', 'wood'), far('Skyreach', 'wind'), far('Hammerfell', 'rock'), far('Blackspine', 'ore'), far('Cinder Point', 'rock'),
  far('Westermark', 'farm'), near('Highmoor', 'wind'), near('Stonecut', 'ore'), near('The Maw', 'none', 'Home of the hive'), far('Dreadwater', 'ore'),
  far('Longacre', 'farm'), near('Barleyfield', 'farm'), near('Homeground', 'none', 'Your first town'), near('Redwater', 'none', 'River crossing: every eastern attack passes through'), far('Eastreach', 'wood'),
  far('Oldwood', 'wood'), near('Galehead', 'wind'), near('Greenhollow', 'farm'), near('Ashfall', 'ore'), far('Rustmoor', 'ore'),
  far('The Hollow', 'none', 'A sleeping lair lies here'), far('Southfold', 'farm'), far('Millrace', 'wood'), far('Gravel Head', 'rock'), far('Stormwatch', 'wind'),
];
export const HOME_SECTOR = 12;
export const HIVE_SECTOR = 8;
/** An old nest in the far corner. It wakes after this siege unless the city has burned it out, which pays well. */
export const LAIR = { sector: 20, wakes: 34, pay: 8000 };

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
export const CLEAN_PAY = { perSiege: 300, most: 5000, early: 0.25, earlyShare: 0.4 };
/** Share of what a tower or a site cost, upgrades and all, that rebuilding it at the same level costs. */
export const REBUILD = 0.5;
/** Losing this many buildings in one siege earns a plain warning. */
export const WARN_LOST = 12;
export const RATION_LOSS = 0.12;
/** Trips that cannot be made at all count as this many times slower than an empty road. */
export const CUT_OFF_DELAY = 4;
export const UNDO_STEPS = 10;

// ---- Named sieges.
export type OmenId = 'stampede' | 'iron' | 'beasts' | 'prongs' | 'sky' | 'acid';
export interface Omen { id: OmenId; name: string; text: string; size: number }
export const OMENS: Omen[] = [
  { id: 'stampede', name: 'Stampede', text: 'Most of it will be runners, too fast for mortars. Guns and arcs stop them.', size: 0.8 },
  { id: 'iron', name: 'Iron tide', text: 'Most of it will be shellbacks, which shrug off guns. Bring arcs and mortars.', size: 0.8 },
  { id: 'beasts', name: 'Siege beasts', text: 'A smaller horde with three times the breakers. Focus fire brings them down.', size: 0.6 },
  { id: 'prongs', name: 'Two-pronged', text: 'A third of it will come from another edge of the map. Check both pink trails.', size: 0.7 },
  { id: 'sky', name: 'Dark sky', text: 'Two in every five will be on the wing, flying over your walls. Flak guns are the answer, with arcs and soldiers to help.', size: 0.7 },
  { id: 'acid', name: 'Acid rain', text: 'Nearly a third of it will be spitters, which wear down towers from outside arc range. Bring mortars and long guns.', size: 0.7 },
];
/** The last two need the hive to have bred their kind. Before this siege only the first four turn up. */
export const OMEN_RARE = 16;
export const SKY = 0.4;
export const ACID = 0.3;
export const OMEN_FROM = 6; // then two in every five sieges: 6, 8, 11, 13, 16, 18...
export const STAMPEDE = 0.7; // share of runners
export const IRON = 0.6; // share of shellbacks
export const BEASTS = 3; // times the usual breakers
export const PRONG_EVERY = 3; // one creature in this many comes from the other edge

/** Whether a sector is in the ring around the edge of the map. */
export const isOuter = (s: number) => { const x = s % SECTORS, z = Math.floor(s / SECTORS); return x === 0 || z === 0 || x === SECTORS - 1 || z === SECTORS - 1; };
/** The first towns had only the middle nine sectors. Those now start this many sectors in from each edge. */
export const RIM = 1;
export const FIRST_SECTORS = SECTORS - RIM * 2;
