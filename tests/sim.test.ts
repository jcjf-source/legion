import { describe, expect, test } from 'vitest';
import { AVENUE_COST, BREAKOUT, CLAIM_EVERY, HIVE_HEARTS, HIVE_SECTOR, KINDS, ROAD_COST, HOME_SECTOR, Owner, SECTORS, idx, sectorCentre } from '../src/sim/config';
import { UNREACHED } from '../src/sim/flow';
import { Sim } from '../src/sim/sim';
import { build, play, run } from './bot';

/** A town far enough into the campaign that everything is unlocked. */
const late = () => { const g = new Sim(7); g.siege = 40; return g; };
const [hx, hz] = sectorCentre(HOME_SECTOR);
const find = (g: Sim, kind: string) => g.structs.filter((s) => s?.kind === kind).map((s) => s!);

/** Everything that matters about a battle, as one comparable string. */
const print = (g: Sim) =>
  JSON.stringify([g.count, [...g.cx.slice(0, g.count)], [...g.chp.slice(0, g.count)], g.money, g.save().structs]);

describe('the map', () => {
  test.each([1, 7, 21, 99, 1234, 5150, 77777, 424242, 901234])('seed %i: every sector can reach the town', (seed) => {
    const g = new Sim(seed);
    for (let s = 0; s < SECTORS * SECTORS; s++) {
      const [x, z] = sectorCentre(s);
      expect(g.ground.dist[idx(x, z)]).toBeLessThan(UNREACHED);
    }
  });
});

describe('building', () => {
  test('a wall across a road becomes a gate, and undo restores road and money', () => {
    const g = new Sim(7), before = g.money;
    expect(build(g, 'wall', hx + 8, hz - 2, hx + 8, hz + 6)).toBe('');
    expect(g.structAt(hx + 8, hz + 2)?.kind).toBe('gate');
    expect(g.structAt(hx + 8, hz + 1)?.kind).toBe('wall');
    g.undo();
    expect(g.structAt(hx + 8, hz + 2)).toBeNull();
    expect(g.road[idx(hx + 8, hz + 2)]).toBe(1);
    expect(g.money).toBe(before);
  });

  test('unclaimed land is refused until an outpost claims it', () => {
    const g = late();
    const [x, z] = sectorCentre(HOME_SECTOR - 1);
    expect(build(g, 'road', x + 4, z)).toContain('Claim');
    expect(g.claim(HOME_SECTOR - 1)).toBe('');
    expect(build(g, 'road', x + 4, z)).toBe('');
    expect(g.claim(HIVE_SECTOR)).not.toBe('');
  });

  test('nothing is built without the money', () => {
    const g = new Sim(7);
    g.money = 10;
    expect(build(g, 'turbine', hx - 6, hz + 4)).toContain('$350');
    expect(find(g, 'turbine')).toHaveLength(0);
  });
});

describe('power', () => {
  test('towers go dark when their road is cut off from supply', () => {
    const g = new Sim(7), gun = find(g, 'gun')[0];
    expect(gun.power).toBe(1);
    build(g, 'clear', hx + 6, hz + 2);
    expect(gun.power).toBe(0);
    g.callSiege(1);
    const angle = gun.aim;
    run(g, 5);
    expect(gun.aim).toBe(angle);
  });

  test('towers are served before homes when power is short', () => {
    const g = new Sim(7);
    expect(g.demandPower).toBeGreaterThan(g.supply);
    expect(find(g, 'gun')[0].power).toBe(1);
    expect(find(g, 'home').some((s) => s.power === 0)).toBe(true);
  });
});

describe('the horde', () => {
  test('it prefers a road to open ground', () => {
    const g = new Sim(7);
    const onRoad = () => g.routes()[0].filter((i) => g.road[i]).length;
    const before = onRoad();
    g.money = 1e5;
    // A road most of the way to the river, off to one side of the direct line.
    build(g, 'road', hx + 12, hz + 2, hx + 22, hz - 20);
    expect(onRoad()).toBeGreaterThan(before + 8);
  });

  test('the same battle always ends the same way', () => {
    const fight = () => { const g = new Sim(21); g.callSiege(400); run(g, 45); return print(g); };
    expect(fight()).toBe(fight());
  });

  test('an undefended town falls to a big siege', () => {
    const g = new Sim(7);
    g.callSiege(1200);
    run(g, 200);
    expect(g.over).toBe(true);
  });

  test('stopping it with walls teaches it to climb, and climbers cross the wall', () => {
    const g = late(), r = 14;
    g.money = 1e6;
    build(g, 'wall', hx - r, hz - r, hx + r, hz - r);
    build(g, 'wall', hx + r, hz - r, hx + r, hz + r);
    build(g, 'wall', hx + r, hz + r, hx - r, hz + r);
    build(g, 'wall', hx - r, hz + r, hx - r, hz - r);
    for (const [x, z] of [[11, 3], [10, 1], [9, 3], [8, 1], [7, 3], [6, 1], [3, -7], [1, -8], [3, -4], [3, -2]])
      build(g, z % 3 ? 'arc' : 'mortar', hx + x, hz + z);
    for (let k = 0; k < 4; k++) build(g, 'coal', hx - 8 + k * 3, hz + 7);
    build(g, 'road', hx - 8, hz + 9, hx + 2, hz + 9);
    g.callSiege(200);
    let guard = 0;
    while (g.attacking && !g.over && guard++ < 300) run(g, 1);
    expect(g.over).toBe(false);
    expect(g.report!.wallShare).toBeGreaterThan(0.12);
    expect(g.hive.climb).toBeGreaterThan(0.1);

    g.hive.climb = 1;
    g.callSiege(200);
    let crossed = false;
    for (let t = 0; t < 1200 && !crossed; t++) {
      g.tick();
      for (let i = 0; i < g.count; i++) if (g.onWall[i]) crossed = true;
    }
    expect(crossed).toBe(true);
  });
});

test('a saved town loads back the same', () => {
  const g = new Sim(7);
  build(g, 'road', hx - 12, hz + 2, hx - 12, hz + 10);
  build(g, 'zoneHome', hx - 15, hz + 3, hx - 10, hz + 10);
  build(g, 'turbine', hx - 6, hz + 4);
  run(g, 60);
  const copy = Sim.load(JSON.parse(JSON.stringify(g.save())));
  expect(copy.save()).toEqual(g.save());
  expect(copy.people).toBe(g.people);
  expect(copy.supply).toBe(g.supply);
});

test('a sensible player survives the first three sieges', { timeout: 60000 }, () => {
  const g = play(7, 3, { defend: true, walls: true });
  expect(g.over).toBe(false);
  expect(g.owners[HOME_SECTOR]).toBe(Owner.City);
});

/** A town with one long street and all the money it needs. */
const rich = () => { const g = late(); g.money = 1e6; return g; };

describe('traffic and ammo', () => {
  test('an avenue replaces a road for the difference in price, and undo puts the road back', () => {
    const g = late(), i = idx(hx + 8, hz + 2), before = g.money;
    expect(build(g, 'avenue', hx + 8, hz + 2)).toBe('');
    expect(before - g.money).toBe(AVENUE_COST - ROAD_COST);
    expect(g.road[i]).toBe(2);
    g.undo();
    expect(g.road[i]).toBe(1);
  });

  test('a crowded street slows the city, and an avenue frees it', () => {
    const flow = (avenue: boolean) => {
      const g = rich();
      for (const s of find(g, 'home')) { s.level = 3; s.power = 1; }
      if (avenue) for (let x = -12; x <= 12; x++) build(g, 'avenue', hx + x, hz + 2);
      if (avenue) for (const [a, b, c, d] of [[-10, -5, 2, -5], [-7, -5, -7, 2], [2, -9, 2, 10]]) build(g, 'avenue', hx + a, hz + b, hx + c, hz + d);
      for (let k = 0; k < 30; k++) g.traffic.update(g);
      return g.traffic.flow;
    };
    expect(flow(false)).toBeLessThan(0.95);
    expect(flow(true)).toBeGreaterThan(flow(false));
  });

  test('towers refill by road, and not at all when cut off', () => {
    const g = rich(), gun = find(g, 'gun')[0];
    gun.ammo = 0;
    run(g, 10);
    expect(gun.ammo).toBeGreaterThan(0.05);
    build(g, 'clear', hx + 6, hz + 2);
    gun.ammo = 0;
    run(g, 10);
    expect(gun.ammo).toBe(0);
  });
});

describe('the hive answers what hurts it', () => {
  test('a town that leans on guns meets armour', () => {
    const g = rich();
    build(g, 'coal', hx - 8, hz + 4);
    for (const x of [4, 5, 6, 7, 8, 9]) for (const z of [0, 1]) build(g, 'gun', hx + x, hz + z);
    for (const z of [-8, -7, -6, -4, -3]) build(g, 'gun', hx + 3, hz + z);
    g.callSiege(80);
    let guard = 0;
    while (g.attacking && !g.over && guard++ < 260) run(g, 1);
    expect(g.over).toBe(false);
    expect(g.report!.damage.gun).toBeGreaterThan(0);
    expect(g.hive.shell).toBeGreaterThan(0.1);
    expect(g.hive.climb).toBe(0);
  });
});

describe('research, upgrades and the strike', () => {
  test('research waits for the city to grow, then takes effect', () => {
    const g = rich();
    expect(g.research('expedition')).toContain('people');
    build(g, 'wall', hx + 8, hz + 6);
    const wall = find(g, 'wall')[0], before = wall.max;
    expect(g.research('masonry')).toBe('');
    expect(wall.max).toBeCloseTo(before * 1.6);
    expect(g.research('masonry')).toBe('Known');
  });

  test('an improved tower reaches further and survives saving', () => {
    const g = rich(), gun = find(g, 'gun')[0], reach = g.range(gun);
    expect(g.improve(gun)).toBe('');
    expect(g.range(gun)).toBeGreaterThan(reach);
    const copy = Sim.load(JSON.parse(JSON.stringify(g.save())));
    expect(find(copy, 'gun')[0].level).toBe(2);
    expect(find(copy, 'gun')[0].max).toBeCloseTo(gun.max);
  });

  test('breaking every heart kills the hive and ends the sieges', () => {
    const g = rich(), [mx, mz] = sectorCentre(HIVE_SECTOR);
    g.techs.add('expedition');
    expect(g.march()).toContain('Hold');
    expect(g.claim(HOME_SECTOR + 1)).toBe('');
    expect(build(g, 'road', mx - 10, mz)).toContain('Claim');
    expect(g.march()).toBe('');
    expect(build(g, 'road', mx - 2, mz)).toContain('heart');
    // Any dry spot in range of the heart will do, with a turbine beside it.
    const dry = (x: number, z: number) => g.terrain[idx(x, z)] <= 1;
    let done = false;
    for (let x = mx - 14; x < mx + 14 && !done; x++) for (let z = mz + 7; z < mz + 14 && !done; z++)
      if (dry(x, z) && dry(x + 1, z) && dry(x + 2, z))
        done = !build(g, 'road', x, z) && !build(g, 'turbine', x + 1, z) && !build(g, 'mortar', x + 2, z);
    expect(done).toBe(true);
    const mortar = find(g, 'mortar')[0];
    expect(mortar.power).toBeGreaterThan(0);
    for (let n = 0; n < HIVE_HEARTS; n++) {
      expect(g.hive.hearts).toBe(HIVE_HEARTS - n);
      g.nextSiege = g.time + 1e6;
      g.hive.heart = 1;
      for (let k = 0; k < 4000 && g.hive.hearts === HIVE_HEARTS - n; k++) { mortar.ammo = 1; g.tick(); }
      expect(g.attacking).toBe(n < HIVE_HEARTS - 1);
      // The fighting is covered above; here the horde simply dies.
      for (let k = 0; k < 6000 && g.attacking; k++) { g.tick(); g.chp.fill(0); }
    }
    expect(g.won).toBe(true);
    expect(g.nests()).toHaveLength(0);
    run(g, 400);
    expect(g.attacking).toBe(false);
    expect(Sim.load(g.save()).won).toBe(true);
  });

  test('the city is confined at first, then may spread a little at a time', () => {
    const g = new Sim(7);
    g.money = 1e6;
    expect(g.claim(HOME_SECTOR - 1)).toContain(`${BREAKOUT}`);
    expect(build(g, 'mortar', hx + 6, hz + 4)).toContain('Opens after');
    g.siege = BREAKOUT;
    expect(g.claim(HOME_SECTOR - 1)).toBe('');
    expect(g.claim(HOME_SECTOR + 1)).toContain('next outpost');
    g.siege += CLAIM_EVERY;
    expect(g.claim(HOME_SECTOR + 1)).toBe('');
  });

  test('saves from the first version still load', () => {
    const d = JSON.parse(JSON.stringify(new Sim(7).save()));
    for (const k of ['avenues', 'techs', 'policies', 'won']) delete d[k];
    d.hive = { climb: 0.3, note: 'old' };
    const g = Sim.load(d);
    expect(g.hive).toMatchObject({ climb: 0.3, shell: 0, run: 0, hearts: HIVE_HEARTS });
    run(g, 5);
    expect(KINDS.depot.stores).toBe(true);
  });
});
