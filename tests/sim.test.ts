import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { BROOD, FORMS, RARE, SQUAD, WATCH, CAMP_AT, LAIR, PERK_YIELD, SECTOR, CAMP_FROM, AVENUE_COST, BREAKOUT, BREEDS, Breed, CHARTER, CLAIM_EVERY, CLEAN_PAY, DAY, DEBT_FLOOR, FOCUS, HEART_HP, HEART_PAUSE, HEART_PAY, N, OMENS, PRONG_EVERY, RUSH_TIME, SIEGE_TIMEOUT, T, TOWER_UP, UNDO_STEPS, HIVE_HEARTS, HIVE_SECTOR, KINDS, ROAD_COST, HOME_SECTOR, Owner, SECTORS, TRADE, FARM, FOUNDRY, SITES, type SiteKind, idx, sectorCentre } from '../src/sim/config';
import { UNREACHED } from '../src/sim/flow';
import { GOALS } from '../src/sim/goals';
import { Sim, isZoned, type Struct } from '../src/sim/sim';
import { build, play, run } from './bot';

/** A town far enough into the campaign that everything is unlocked, with an ordinary siege next. */
const late = () => { const g = new Sim(7); g.siege = 41; return g; };
const [hx, hz] = sectorCentre(HOME_SECTOR);
const find = (g: Sim, kind: string) => g.structs.filter((s) => s?.kind === kind).map((s) => s!);

/** Everything that matters about a battle, as one comparable string. */
const print = (g: Sim) =>
  JSON.stringify([g.count, [...g.cx.slice(0, g.count)], [...g.chp.slice(0, g.count)], g.money, g.save().structs]);

describe('the map', () => {
  test.each([1, 7, 21, 99, 1234, 5150, 77777, 424242, 901234])('seed %i: every sector can reach the town', (seed) => {
    const g = new Sim(seed);
    g.owners.fill(Owner.City);
    (g as any).rebuildFlow();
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
    g.siege = 8;
    g.money = 1e6;
    build(g, 'wall', hx - r, hz - r, hx + r, hz - r);
    build(g, 'wall', hx + r, hz - r, hx + r, hz + r);
    build(g, 'wall', hx + r, hz + r, hx - r, hz + r);
    build(g, 'wall', hx - r, hz + r, hx - r, hz - r);
    for (const [x, z] of [[11, 3], [10, 1], [9, 3], [8, 1], [7, 3], [6, 1], [3, -7], [1, -8], [3, -4], [3, -2]])
      build(g, z % 3 ? (x % 4 === 3 ? 'arc' : 'gun') : 'mortar', hx + x, hz + z);
    for (let k = 0; k < 4; k++) build(g, 'coal', hx - 8 + k * 3, hz + 7);
    build(g, 'road', hx - 8, hz + 9, hx + 2, hz + 9);
    // As many as these ten plain towers can beat: what is tested is the lesson, not the balance.
    g.callSiege(80);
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

test.each([7, 21, 99])('seed %i: fourteen level 3 towers and then nothing is not enough past siege 16', { timeout: 180000 }, (seed) => {
  const g = play(seed, 17, { defend: true, walls: false, idle: 14 });
  expect(g.over).toBe(true);
  // It falls in the siege after the last one survived, and not before the hive has grown up.
  expect(g.siege + 1).toBeLessThanOrEqual(16);
  expect(g.siege + 1).toBeGreaterThan(8);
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
      expect(g.rage).toBe(n < HIVE_HEARTS - 1);
      expect(g.attacking).toBe(false);
      if (g.won) break;
      expect(g.nextSiege - g.time).toBeCloseTo(HEART_PAUSE);
      const before = g.nextSize;
      g.callSiege();
      expect([g.raging, g.rage, g.progress.left]).toEqual([true, false, before]);
      // The fighting is covered above; here the horde simply dies.
      for (let k = 0; k < 6000 && g.attacking; k++) { g.tick(); g.chp.fill(0); }
    }
    expect(g.won).toBe(true);
    expect(g.nests()).toHaveLength(0);
    run(g, 400);
    expect(g.attacking).toBe(false);
    expect(Sim.load(g.save()).won).toBe(true);
    // With the hive dead the whole map is open, the Maw included.
    g.money = 1e6;
    for (let round = 0; round < 8; round++) for (let s = 0; s < SECTORS * SECTORS; s++) if (s !== HIVE_SECTOR && g.nextDoor(s) && !g.claimProblem(s)) expect(g.claim(s)).toBe('');
    expect(g.claim(HIVE_SECTOR)).toBe('');
    expect(g.claims).toBe(0);
    expect(build(g, 'road', mx - 2, mz)).toBe('');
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

/** Ends a siege at once with every creature dead. */
const slay = (g: Sim) => { for (let k = 0; k < 6000 && g.attacking; k++) { g.tick(); g.chp.fill(0); } };
/** Puts creatures of one breed on a spot, as if they had walked there. */
const drop = (g: Sim, breed: Breed, n: number, x: number, z: number, hp = 1e6) => {
  for (let k = 0; k < n; k++) {
    const i = g.count++;
    g.cx[i] = g.px[i] = x;
    g.cz[i] = g.pz[i] = z;
    g.vx[i] = g.vz[i] = 0;
    g.breed[i] = breed;
    g.chp[i] = hp;
    g.cid[i] = 90000 + i;
    (g as any).prey[i] = -1;
  }
};

describe('undo', () => {
  test('takes back several steps in turn and says what they were', () => {
    const g = rich(), before = g.money;
    const print = () => JSON.stringify([[...g.road], [...g.zone], g.structs.filter((s) => s).map((s) => [s!.kind, s!.x, s!.z, s!.level]).sort()]);
    const was = print();
    expect(build(g, 'zoneShop', hx - 10, hz - 7, hx - 1, hz - 3)).toBe('');
    expect(build(g, 'gun', hx - 6, hz - 6)).toBe('');
    expect(g.improve(g.structAt(hx - 6, hz - 6)!)).toBe('');
    expect(build(g, 'clear', hx - 12, hz - 8, hx - 3, hz + 4)).toBe('');
    expect(g.undo()).toContain('clearing');
    expect(g.undo()).toContain('upgrade');
    expect(g.undo()).toBe('Undid: gun tower, $300 back');
    expect(g.undo()).toContain('shops zone');
    expect(print()).toBe(was);
    expect(g.money).toBe(before);
    expect(g.undo()).toBeFalsy();
  });

  test('a lost wall costs only itself, and damage stays', () => {
    const g = rich(), before = g.money;
    build(g, 'wall', hx + 13, hz - 6, hx + 13, hz - 2);
    g.structAt(hx + 13, hz - 6)!.hp = 0;
    (g as any).removeStruct(g.structAt(hx + 13, hz - 6));
    g.undo();
    expect(before - g.money).toBe(KINDS.wall.cost);
    build(g, 'wall', hx + 13, hz - 6);
    g.structAt(hx + 13, hz - 6)!.hp = KINDS.wall.hp / 2;
    build(g, 'road', hx + 13, hz - 6);
    g.undo();
    expect(g.structAt(hx + 13, hz - 6)).toMatchObject({ kind: 'wall', hp: KINDS.wall.hp / 2 });
  });

  test(`it remembers ${UNDO_STEPS} steps, until a siege starts`, () => {
    const g = rich();
    for (let k = 0; k < UNDO_STEPS + 3; k++) build(g, k % 2 ? 'zoneHome' : 'zoneShop', hx + 6, hz + 1);
    let n = 0;
    while (g.undo()) n++;
    expect(n).toBe(UNDO_STEPS);
    build(g, 'zoneHome', hx + 6, hz + 4);
    g.callSiege(1);
    expect(g.canUndo).toBe(false);
  });
});

describe('money', () => {
  test('a town in debt can still clear, stops at the floor and shoots slower', () => {
    const g = new Sim(7), gun = find(g, 'gun')[0];
    g.money = -1e5;
    g.tick();
    expect(g.money).toBe(DEBT_FLOOR);
    expect(build(g, 'clear', gun.x, gun.z)).toBe('');
    const shots = (money: number) => {
      const t = new Sim(7), x = find(t, 'gun')[0];
      t.callSiege(1);
      let n = 0;
      drop(t, Breed.Plain, 1, x.x + 3, x.z + 0.5);
      for (let k = 0; k < 400; k++) { t.money = money; t.events.length = 0; t.tick(); n += t.events.filter((e) => e.k === 'shot').length; }
      return n;
    };
    expect(shots(-10) / shots(10)).toBeCloseTo(0.7, 1);
  });

  test('each building lost takes a tenth off the reward', () => {
    const pay = (lost: number) => {
      const g = rich();
      g.callSiege(1);
      (g as any).tally.lost = lost;
      slay(g);
      return g.report!.pay;
    };
    const whole = pay(0);
    expect(whole).toBeGreaterThan(0);
    expect(pay(3) / whole).toBeCloseTo(0.7, 1);
    expect(pay(10)).toBe(0);
  });

  test('relief comes at most every third siege', () => {
    const g = rich(), got: boolean[] = [];
    for (let k = 0; k < 8; k++) build(g, 'coal', hx - 16 + k * 3, hz + 7);
    build(g, 'road', hx - 16, hz + 10, hx + 8, hz + 10);
    for (const s of g.structs) if (s && isZoned(s.kind)) (g as any).removeStruct(s);
    for (let k = 0; k < 8; k++) build(g, 'coal', hx - 16 + k * 3, hz + 11);
    for (let k = 0; k < 4; k++) {
      g.zone.fill(0);
      g.callSiege(1);
      g.money = -2000;
      (g as any).tally.lost = 10; // so there is no prize money
      slay(g);
      got.push(g.report!.relief > 0);
    }
    expect(g.income).toBeLessThan(0);
    expect(got).toEqual([true, false, false, true]);
  });

  test('a clean siege pays, and pays more when called early', () => {
    const pay = (wait: number) => {
      const g = new Sim(7);
      g.siege = 2;
      g.nextSiege = g.time + wait;
      expect(g.early).toBe(wait > 4 * DAY);
      g.callSiege();
      slay(g);
      return g.report!.pay;
    };
    expect(pay(5 * DAY)).toBe(CLEAN_PAY.perSiege * 3 * 1.25);
    expect(pay(DAY)).toBe(CLEAN_PAY.perSiege * 3);
  });

  test('rebuilding restores tower levels, and clearing returns half of everything spent', () => {
    const g = rich(), gun = find(g, 'gun')[0], up = KINDS.gun.cost * TOWER_UP.cost;
    g.timber = g.stone = 100;
    g.improve(gun);
    g.improve(gun);
    expect(g.refund(gun)).toBe((KINDS.gun.cost + up * 3) / 2);
    (g as any).hurt(gun, 1e9);
    expect(g.rebuildCost).toBe((KINDS.gun.cost + up * 3) / 2);
    const copy = Sim.load(JSON.parse(JSON.stringify(g.save())));
    expect(copy.rebuild()).toBe(1);
    expect(find(copy, 'gun')[0].level).toBe(3);
  });
});

describe('the city', () => {
  test('cutting homes off from work costs flow and is counted', () => {
    const g = rich();
    run(g, 2);
    const flow = g.traffic.flow;
    expect(g.cutOff).toBe(0);
    build(g, 'clear', hx + 4, hz + 2);
    run(g, 2);
    expect(g.cutOff).toBe(find(g, 'home').length);
    expect(g.traffic.flow).toBeLessThan(flow * 0.7);
  });

  test('a grid without power does not grow, whatever the rest of the city has', () => {
    const g = rich();
    for (let k = 0; k < 6; k++) build(g, 'turbine', hx - 6 + k, hz + 5 - (k > 3 ? 1 : 0));
    build(g, 'road', hx - 20, hz + 14, hx - 12, hz + 14);
    build(g, 'zoneHome', hx - 20, hz + 13, hx - 12, hz + 15);
    g.nextSiege = 1e6;
    run(g, 60);
    expect(find(g, 'home').filter((s) => s.z > hz + 12)).toHaveLength(0);
    expect(g.dark).toBe(g.structs.filter((s) => s && isZoned(s.kind) && !s.power).length);
  });

  test('policies lock once changed, and never change in a siege', () => {
    const g = rich();
    build(g, 'coal', hx - 8, hz + 4);
    const base = g.income;
    expect(g.setPolicy('rationing', true)).toBe('');
    expect(g.income).toBeLessThan(base);
    expect(g.setPolicy('rationing', false)).toContain('Locked');
    expect(Sim.load(g.save()).policyProblem('rationing')).toContain('Locked');
    g.callSiege(1);
    expect(g.setPolicy('curfew', true)).toContain('between sieges');
    slay(g);
    expect(g.setPolicy('rationing', false)).toBe('');
  });
});

describe('sieges', () => {
  test('focus fire speeds up towers and has to rest', () => {
    const g = new Sim(7), gun = find(g, 'gun')[0];
    expect(g.focusAt(gun.x, gun.z)).toContain('siege');
    g.callSiege(1);
    drop(g, Breed.Plain, 1, gun.x + 2, gun.z + 0.5, 1e6);
    drop(g, Breed.Breaker, 1, gun.x + 5, gun.z + 0.5, 2e6);
    expect(g.focusAt(gun.x + 40, gun.z)).toContain('reach');
    expect(g.focusAt(gun.x + 5, gun.z + 0.5)).toBeNull();
    expect(g.focus!.left).toBeCloseTo(FOCUS.time);
    expect(g.events.some((e) => e.k === 'focus')).toBe(true);
    for (let k = 0; k < 20; k++) g.tick();
    expect(Math.min(...g.chp.slice(0, g.count).filter((h) => h > 1e6))).toBeLessThan(2e6);
    expect(g.focusAt(gun.x + 5, gun.z)).toContain('Ready again');
    expect(g.focusWait).toBeCloseTo(FOCUS.wait - 1);
  });

  test('an even split teaches the hive nothing, and leaning on arcs breeds grounded hides', () => {
    const g = rich(), learn = (gun: number, arc: number, mortar: number) => (g as any).learn(0, { gun, arc, mortar });
    learn(1, 1, 1);
    learn(4, 3, 3);
    expect([g.hive.shell, g.hive.run, g.hive.ground]).toEqual([0, 0, 0]);
    learn(1, 4, 1);
    expect(g.hive.ground).toBeGreaterThan(0.1);
    expect(g.hive.note).toContain('Arcs');
    expect(BREEDS[Breed.Grounded].arc).toBe(0.4);
  });

  test('named sieges come at set times, are known a gap ahead, and use every kind', () => {
    const names = (seed: number) => {
      const g = new Sim(seed), out: string[] = [];
      for (let n = 1; n <= 33; n++) { g.siege = n - 1; if (g.omen) out.push(`${n} ${g.omen.id}`); }
      return out;
    };
    const a = names(7);
    expect(a.map((s) => parseInt(s))).toEqual([6, 8, 11, 13, 16, 18, 21, 23, 26, 28, 31, 33]);
    expect(new Set(a.slice(0, 4).map((s) => s.split(' ')[1])).size).toBe(4);
    expect(new Set(a.slice(6, 12).map((s) => s.split(' ')[1])).size).toBe(OMENS.length);
    expect(names(7)).toEqual(a);
    expect([1, 2, 3, 4].some((s) => names(s).join() !== a.join())).toBe(true);
  });

  test('a two-pronged siege shows its second route and uses it', () => {
    const g = rich();
    g.siege = 5;
    while (g.omen?.id !== 'prongs') g.siege++;
    expect(g.nextName).toBe('Two-pronged');
    const routes = g.routes();
    expect(routes).toHaveLength(2);
    const from = routes[1][0], x = from % N, z = Math.floor(from / N);
    expect(x < SECTOR + 4 || z > N - SECTOR - 5).toBe(true);
    // Big enough that the first tick alone brings thirty.
    g.callSiege(1800);
    g.tick();
    expect(g.count).toBe(30);
    const near = [...Array(g.count).keys()].filter((i) => Math.hypot(g.cx[i] - x, g.cz[i] - z) < 5).length;
    expect(near / g.count).toBeCloseTo(1 / PRONG_EVERY, 1);
  });

  test('a horde that runs out of time goes for the hall, and the siege still ends', () => {
    const g = rich();
    g.callSiege(40);
    run(g, 5);
    let rushed = false;
    // Held in place, they can neither arrive nor die.
    for (let t = 0; t < (SIEGE_TIMEOUT + RUSH_TIME + 5) * 20 && g.attacking; t++) {
      for (let i = 0; i < g.count; i++) { g.cx[i] = 120.5; g.cz[i] = 24.5; }
      g.tick();
      rushed ||= g.rushing;
    }
    expect([rushed, g.attacking, g.over]).toEqual([true, false, false]);
    expect(g.report).toMatchObject({ left: 40, pay: 0 });
  });

  test('creatures drown when their bridge goes, and climb out of rock', () => {
    const g = rich(), water = g.terrain.indexOf(T.Water), rock = g.terrain.findIndex((t, i) => t === T.Mountain && g.ground.dist[i + 1] < UNREACHED && g.terrain[i + 1] === T.Grass);
    g.callSiege(1);
    drop(g, Breed.Plain, 1, (water % N) + 0.5, Math.floor(water / N) + 0.5);
    drop(g, Breed.Plain, 1, (rock % N) + 0.5, Math.floor(rock / N) + 0.5);
    g.tick();
    const on = [...Array(g.count).keys()].map((i) => g.terrain[idx(g.cx[i] | 0, g.cz[i] | 0)]);
    expect(on.every((t) => t !== T.Water && t !== T.Mountain)).toBe(true);
    expect([...g.cid.slice(0, g.count)]).toContain(90000 + 1);
  });

  test('an exposed heart is guarded in a siege and heals when left alone', () => {
    const g = rich();
    g.hive.open = true;
    g.hive.heart = HEART_HP / 2;
    g.callSiege(1);
    slay(g);
    expect(g.hive.heart).toBeCloseTo(HEART_HP * 0.6);
    const [mx, mz] = sectorCentre(HIVE_SECTOR), tower = (g as any).addStruct('mortar', mx + 8, mz);
    tower.power = 1;
    const hit = () => { const was = g.hive.heart; (g as any).hitHeart(tower); return was - g.hive.heart; };
    const calm = hit();
    g.attacking = true;
    expect(hit() / calm).toBeCloseTo(0.35);
    g.attacking = false;
    const money = g.money;
    g.hive.heart = 1;
    hit();
    expect(g.money - money).toBe(HEART_PAY);
  });
});

test('ammo, policy locks and the fury survive saving', () => {
  const g = rich(), gun = find(g, 'gun')[0];
  gun.ammo = 0.25;
  g.rage = true;
  const copy = Sim.load(JSON.parse(JSON.stringify(g.save())));
  expect(find(copy, 'gun')[0].ammo).toBe(0.25);
  expect(copy.nextName).toBe('Fury of the hive');
});

describe('landmarks, trade and charters', () => {
  /** Fills in what a building asks for, one thing at a time, and returns the last reason. */
  const ready = (g: Sim, s: Struct) => {
    s.level = 3;
    s.power = 1;
    s.hp = s.max;
    (g as any).spare.fill(50);
    g.waste.fill(0);
    g.people = 3000;
    g.want = { home: 1, shop: 1, work: 1 };
    return g.growthBlock(s);
  };

  test('level 4 says exactly what is missing', () => {
    const g = rich();
    build(g, 'coal', hx - 8, hz + 4);
    const home = find(g, 'home').sort((a, b) => b.z - a.z)[0], shop = find(g, 'shop')[0], work = find(g, 'work')[0];
    // A shop alone is not enough appeal: it takes a service or two.
    expect(ready(g, home)).toContain('50% appeal');
    (g as any).peak = 5000;
    for (const tool of ['park', 'fire'] as const) {
      let done = false;
      for (let d = 1; d < 9 && !done; d++) for (let dx = -d; dx <= d && !done; dx++) for (let dz = -d; dz <= d && !done; dz++) {
        const p = g.plan(tool, home.x + dx, home.z + dz, home.x + dx, home.z + dz);
        done = p.tiles.every((t) => t.ok && !g.structAt(t.x, t.z)) && !g.apply(p);
      }
      expect(done, tool).toBe(true);
    }
    expect(ready(g, home)).toBe('');
    g.siege = 9;
    expect(g.growthBlock(home)).toBe('Landmarks open after siege 10');
    g.siege = 10;
    g.people = 2000;
    expect(g.growthBlock(home)).toContain('2400 people');
    g.people = 3000;
    g.waste.fill(0.2);
    expect(g.growthBlock(home)).toContain('cleaner air');
    g.waste.fill(0);
    for (const s of find(g, 'shop')) s.power = 0;
    g.traffic.update(g);
    expect(g.growthBlock(home)).toBe('Needs a shop with power within 10 road tiles');
    for (const s of [shop, work]) expect(ready(g, s)).toBe('Needs an avenue right beside it');
    build(g, 'avenue', hx - 12, hz + 2, hx + 12, hz + 2);
    const beside = find(g, 'work').find((s) => s.z === hz + 3)!;
    expect(ready(g, beside)).toBe('');
    g.want.work = 0;
    expect(g.growthBlock(beside)).toContain('Waiting for more people');
    beside.level = 4;
    expect(g.growthBlock(beside)).toBe('Fully grown');
  });

  test('a shop earns by who can reach it', () => {
    const g = rich();
    build(g, 'coal', hx - 8, hz + 4);
    build(g, 'road', hx + 2, hz + 10, hx + 2, hz + 18);
    (g as any).addStruct('shop', hx + 3, hz + 18, 3);
    for (const s of find(g, 'home')) s.level = 3;
    (g as any).refresh();
    for (let k = 0; k < 40; k++) g.traffic.update(g);
    const far = g.structAt(hx + 3, hz + 18)!, near = find(g, 'shop').filter((s) => s.x < hx + 3 && s.power > 0);
    expect(g.trade(far)).toBe(TRADE.least);
    expect(Math.max(...near.map((s) => g.trade(s)))).toBeGreaterThan(1);
    expect(g.trade(find(g, 'home')[0])).toBe(0);
    // Nobody shops in a siege, but the trade is remembered.
    const was = g.trade(near[0]);
    g.callSiege(5);
    run(g, 3);
    expect(g.trade(near[0])).toBe(was);
  });

  test('charters come in pairs, wait to be taken, and last', () => {
    const g = new Sim(7);
    expect(g.charterOffer).toBeNull();
    g.siege = 11;
    expect(g.charterOffer!.map((c) => c.id)).toEqual(['garden', 'foundry']);
    expect(g.takeCharter('market')).toContain('not on offer');
    expect(g.takeCharter('foundry')).toBe('');
    expect(g.takeCharter('garden')).toContain('not on offer');
    const copy = Sim.load(JSON.parse(JSON.stringify(g.save())));
    expect([...copy.charters]).toEqual(['foundry']);
    expect(copy.charterOffer!.map((c) => c.id)).toEqual(['market', 'arsenal']);
    const old = JSON.parse(JSON.stringify(g.save()));
    delete old.charters;
    expect(Sim.load(old).charterOffer![0].id).toBe('garden');
  });

  test('each charter does what it says', () => {
    const g = rich();
    build(g, 'wall', hx + 13, hz - 6);
    build(g, 'turbine', hx - 6, hz + 4);
    const wall = find(g, 'wall')[0], turbine = find(g, 'turbine')[0], home = find(g, 'home')[0];
    home.level = 3;
    const was = [wall.max, g.output(turbine), g.residents(home)];
    for (const id of ['garden', 'foundry', 'market', 'arsenal', 'streets', 'grids', 'highrise', 'militia'] as const) g.charters.add(id);
    (g as any).setLevel(wall, 1);
    expect([wall.max, g.output(turbine), g.residents(home)].map((n, i) => n / was[i])).toEqual([CHARTER.militia, CHARTER.grids, 1.2].map((n) => expect.closeTo(n, 1)));
    home.power = 1;
    home.level = 1;
    g.waste.fill(1);
    (g as any).spare.fill(50);
    g.want.home = 1;
    g.people = 3000;
    expect(g.growthBlock(home)).toBe('');
    g.charters.delete('garden');
    expect(g.growthBlock(home)).toContain('pollution');
  });
});

test('better towers cost more to keep, and a costly siege brings a plain warning', () => {
  const g = rich(), gun = find(g, 'gun')[0], was = g.upkeep(gun);
  g.improve(gun);
  expect(g.upkeep(gun)).toBeGreaterThan(was);
  g.callSiege(5);
  (g as any).tally.lost = 20;
  for (let k = 0; k < 6000 && g.attacking; k++) { g.events.length = 0; g.tick(); g.chp.fill(0); }
  expect(g.events.some((e) => e.k === 'msg' && e.text.includes('cost 20 buildings'))).toBe(true);
});

describe('third round fixes', () => {
  test('walls lost do not touch the reward, but are reported', () => {
    const g = rich();
    build(g, 'wall', hx + 13, hz - 6);
    g.callSiege(1);
    (g as any).hurt(find(g, 'wall')[0], 1e9);
    slay(g);
    expect([g.report!.lost, g.report!.walls]).toEqual([0, 1]);
    expect(g.report!.pay).toBeGreaterThan(0);
  });

  test('calling a siege early pays the income of the days skipped', () => {
    const g = new Sim(7);
    run(g, 1);
    const due = g.earlyIncome, was = g.money;
    expect(due).toBeCloseTo((g.income * (g.nextSiege - g.time)) / DAY, -1);
    expect(due).toBeGreaterThan(0);
    g.callSiege();
    expect(g.money).toBe(was + due);
    expect(g.earlyIncome).toBe(0);
  });

  test('improving all like towers is one step to undo, and stops when the money does', () => {
    const g = rich();
    for (let k = 0; k < 3; k++) build(g, 'gun', hx - 6 + k * 2, hz + 4);
    const guns = find(g, 'gun'), was = g.money;
    expect(g.improveAll(guns[0])).toBe(guns.length);
    g.undo();
    expect(g.money).toBe(was);
    expect(guns.every((s) => s.level === 1)).toBe(true);
    g.money = g.towerCost(guns[1]) * 1.5;
    expect(g.improveAll(guns[1])).toBe(1);
    expect(guns[1].level).toBe(2);
  });

  test('nothing built during a siege can be sold back in full after it', () => {
    const g = rich();
    g.callSiege(1);
    build(g, 'gun', hx - 6, hz + 4);
    expect(g.canUndo).toBe(true);
    slay(g);
    expect(g.canUndo).toBe(false);
  });

  test('the rebuild price is what rebuilding costs', () => {
    const g = rich();
    for (let k = 0; k < 2; k++) {
      build(g, 'gun', hx - 6, hz + 4);
      (g as any).hurt(g.structAt(hx - 6, hz + 4), 1e9);
    }
    const price = g.rebuildCost, was = g.money;
    expect(price).toBe(KINDS.gun.cost / 2);
    expect(g.rebuild()).toBe(1);
    expect(g.money).toBe(was - price);
    expect(g.rebuildCost).toBe(0);
  });

  test('a heart that breaks mid siege does not rename the siege under way', () => {
    const g = late();
    g.hive.open = true;
    g.callSiege(5);
    const was = g.nextName;
    (g as any).breakHeart();
    expect(g.nextName).toBe(was);
    slay(g);
    expect(g.nextName).toBe('Fury of the hive');
  });

  test('a damaged save is refused', () => {
    const d = new Sim(7).save();
    expect(() => Sim.load({ ...d, money: undefined as never })).toThrow();
    expect(() => Sim.load({ ...d, structs: d.structs.filter(([k]) => k !== 'hall') })).toThrow();
    expect(Sim.load(d).money).toBe(d.money);
  });
});

describe('goals', () => {
  test('a new town starts with power, and meeting a goal pays once and moves on', () => {
    const g = new Sim(7);
    expect(g.goal!.id).toBe('power');
    build(g, 'coal', hx - 6, hz + 4);
    const seen: string[] = [];
    for (let k = 0; k < 60; k++) { g.tick(); for (const e of g.events) if (e.k === 'goal') seen.push(e.name); g.events.length = 0; }
    expect(seen).toEqual(['Turn the lights on']);
    expect(g.goal!.id).toBe('trail');
  });

  test('goals survive a save, and an older town is not paid for the past', () => {
    const g = new Sim(7);
    g.siege = 12;
    g.goalsDone.add('ten');
    const d = g.save();
    expect([...Sim.load(d).goalsDone]).toEqual(['ten']);
    const old = Sim.load({ ...d, goals: undefined, feats: undefined }), was = old.money;
    expect(old.goalsDone.has('ten')).toBe(true);
    old.tick();
    expect(old.money).toBeLessThanOrEqual(was + 1);
  });

  test('every goal has its own id, and some goal is on offer in every siege until the hive is dead', () => {
    expect(new Set(GOALS.map((x) => x.id)).size).toBe(GOALS.length);
    const g = new Sim(7);
    for (g.siege = 0; g.siege < 60; g.siege++) expect(g.goal).not.toBeNull();
  });
});

describe('timber and stone', () => {
  const rich = (seed = 7) => { const g = new Sim(seed); g.siege = 5; g.money = 1e5; g.timber = g.stone = 200; return g; };
  /** Builds a site on the best ground, with a road from the hall's street and power to run it. */
  const dig = (g: Sim, kind: SiteKind) => {
    const at = g.bestSite(kind)!;
    build(g, 'road', hx + 2, hz + 2, at.x + 2, at.z);
    build(g, 'turbine', hx + 4, hz + 3);
    build(g, 'turbine', hx + 4, hz + 4);
    build(g, 'turbine', hx + 4, hz + 5);
    const at2 = g.bestSite(kind)!;
    expect(g.apply(g.plan(kind, at2.x, at2.z, at2.x, at2.z))).toBe('');
    run(g, 2);
    return find(g, kind)[0];
  };

  test('every home sector has woods and rock to work, and the horde can still reach the hall', { timeout: 20000 }, () => {
    for (let seed = 1; seed <= 40; seed++) {
      const g = new Sim(seed), mill = g.bestSite('sawmill'), quarry = g.bestSite('quarry');
      expect(mill?.share ?? 0, `woods on ${seed}`).toBeGreaterThan(0.5);
      expect(quarry?.share ?? 0, `rock on ${seed}`).toBeGreaterThan(0.5);
      for (const kind of ['farm', 'mine'] as const) expect(g.bestSite(kind)?.share ?? 0, `${kind} on ${seed}`).toBeGreaterThan(0.5);
      expect(g.routes()[0].length, `route on ${seed}`).toBeGreaterThan(20);
    }
  });

  test('a sawmill cuts timber only with woods in reach, power, and a road to a store', () => {
    const g = rich();
    expect(g.plan('sawmill', hx + 3, hz + 3, hx + 3, hz + 3).tiles.some((t) => t.ok)).toBe(false);
    const mill = dig(g, 'sawmill');
    expect(g.brings(mill)).toBeGreaterThan(3);
    const before = g.timber = 50;
    run(g, 60);
    expect(g.timber).toBeGreaterThan(before + 2);
    for (let z = mill.z - 3; z <= mill.z + 4; z++) for (let x = mill.x - 3; x <= mill.x + 4; x++) if (g.road[idx(x, z)]) build(g, 'clear', x, z);
    run(g, 2);
    expect(g.brings(mill)).toBe(0);
  });

  test('when power runs short, towers come before sites and sites before homes', () => {
    const g = rich(), mill = dig(g, 'sawmill');
    for (const s of find(g, 'turbine')) build(g, 'clear', s.x, s.z);
    while (find(g, 'gun').length < 9 && g.supply >= g.demandPower - 60) if (!(() => { for (let x = hx - 14; x < hx + 14; x++) if (!g.apply(g.plan('gun', x, hz + 4, x, hz + 4))) return true; return false; })()) break;
    const guns = find(g, 'gun').reduce((n, s) => n + g.usage(s), 0);
    expect(mill.power).toBeCloseTo(Math.max(0, Math.min(1, (g.supply - guns) / g.usage(mill))), 3);
    expect(find(g, 'gun')[0].power).toBeCloseTo(Math.min(1, g.supply / guns), 3);
  });

  test('stores over half full pay for up to half of rebuilding', () => {
    const g = rich(), gun = find(g, 'gun')[0];
    (g as any).hurt(gun, 1e9);
    // A $300 gun tower costs $150 to rebuild, and half of that is 6 loads at $12 each.
    expect(g.rebuildCost).toBe(150 - 6 * 12);
    const cash = g.money, held = g.timber + g.stone;
    g.rebuild();
    expect([g.money, g.timber + g.stone]).toEqual([cash - 78, held - 6]);
    (g as any).hurt(find(g, 'gun')[0], 1e9);
    g.timber = g.stone = g.room / 2;
    expect(g.rebuildCost).toBe(150);
  });

  test('a lost site can be rebuilt for half its price', () => {
    const g = rich(), mill = dig(g, 'sawmill');
    g.timber = g.stone = 0;
    (g as any).hurt(mill, 1e9);
    expect(g.rebuildCost).toBe(KINDS.sawmill.cost / 2);
    expect(g.rebuild()).toBe(1);
  });

  test('two sites never work the same ground', () => {
    const g = rich(), mill = dig(g, 'sawmill'), land = g.landOf(mill);
    const p = g.siteLand('sawmill', mill.x + 2, mill.z);
    build(g, 'sawmill', mill.x + 2, mill.z);
    run(g, 2);
    const other = find(g, 'sawmill')[1];
    if (other) expect(g.landOf(other)).toBeLessThanOrEqual(p.length);
    expect(land).toBeGreaterThan(p.length);
  });

  test('stores fill up, and a warehouse makes room', () => {
    const g = rich();
    g.timber = g.stone = 50;
    const mill = dig(g, 'sawmill');
    expect(g.sales).toBe(0);
    g.timber = g.room;
    run(g, 3);
    expect(g.timber).toBe(g.room);
    // What does not fit is sold.
    expect(g.sales).toBeCloseTo(g.brings(mill) * 8, 0);
    const room = g.room;
    const near = (() => { for (let d = 3; d < 20; d++) for (const [x, z] of [[hx + d, hz + 4], [hx - d, hz + 4], [hx + 4, hz + d], [hx + 4, hz - d]]) if (!g.apply(g.plan('warehouse', x, z, x, z))) return true; return false; })();
    expect(near).toBe(true);
    expect(g.room).toBeGreaterThan(room);
    run(g, 30);
    expect(g.timber).toBeGreaterThan(room);
  });

  test('stone laid over timber makes a stronger wall, and undo gives everything back', () => {
    const g = rich();
    build(g, 'wall', hx + 6, hz - 5, hx + 8, hz - 5);
    expect(g.timber).toBe(197);
    const wall = g.structAt(hx + 7, hz - 5)!, weak = wall.max, cash = g.money;
    build(g, 'stonewall', hx + 6, hz - 5, hx + 9, hz - 5);
    expect(g.stone).toBe(188);
    expect(wall.max).toBeGreaterThan(weak * 2);
    // Drawing timber over stone changes nothing and costs nothing.
    expect(g.plan('wall', hx + 6, hz - 5, hx + 9, hz - 5)).toMatchObject({ cost: 0, timber: 0 });
    g.undo();
    expect([g.stone, g.money, wall.max, wall.level]).toEqual([200, cash, weak, 1]);
    expect(g.structAt(hx + 9, hz - 5)).toBe(null);
  });

  test('towers ask for timber, then stone, and refuse without taking money', () => {
    const g = rich(), gun = find(g, 'gun')[0];
    g.siege = 6;
    expect(g.improve(gun)).toBe('');
    expect([g.timber, g.stone]).toEqual([195, 200]);
    g.stone = 0;
    const cash = g.money;
    expect(g.improve(gun)).toContain('stone');
    expect(g.money).toBe(cash);
    g.undo();
    expect(g.timber).toBe(200);
  });

  test('a town with no sites still gathers a little', () => {
    const g = new Sim(7);
    g.timber = 0;
    run(g, 120);
    expect(g.timber).toBeGreaterThan(1);
    expect(g.stone).toBeGreaterThan(0.5);
  });

  test('a town saved before there were materials loads with stone walls and full stores', () => {
    const g = rich();
    build(g, 'wall', hx + 6, hz - 5, hx + 8, hz - 5);
    const d = JSON.parse(JSON.stringify(g.save()));
    delete d.timber; delete d.stone; delete d.added;
    const old = Sim.load(d)!;
    expect(old.structAt(hx + 7, hz - 5)!.level).toBe(2);
    expect(old.structAt(hx + 7, hz - 5)!.hp).toBe(old.structAt(hx + 7, hz - 5)!.max);
    expect(old.timber).toBe(old.room);
    // And saving it again keeps the land as it is now.
    const again = Sim.load(JSON.parse(JSON.stringify(old.save())))!;
    expect([...again.terrain]).toEqual([...old.terrain]);
    expect(again.timber).toBe(old.timber);
  });
});

test('a hive that has just wrecked a grown city sends a smaller horde next', () => {
  const g = late(), full = g.nextSize;
  g.callSiege(1);
  (g as any).tally.lost = 300;
  g.chp.fill(0);
  for (let n = 0; n < 400 && g.attacking; n++) { g.chp.fill(0); g.tick(); }
  expect(g.gorged).toBeCloseTo(0.4);
  expect(Sim.load(JSON.parse(JSON.stringify(g.save()))).gorged).toBeCloseTo(0.4);
  const plump = g.nextSize;
  g.gorged = 0;
  expect(plump / g.nextSize).toBeCloseTo(0.6, 1);
  expect(full).toBeGreaterThan(0);
});

describe('ore and farms', () => {
  const rich = () => { const g = new Sim(7); g.siege = 10; g.money = 1e6; g.peak = 5000; build(g, 'coal', hx - 8, hz + 4); return g; };
  /** Builds something by the nearest road to a spot, laying one there first. */
  const site = (g: Sim, kind: SiteKind) => {
    const at = g.bestSite(kind)!;
    build(g, 'road', hx + 2, hz + 2, at.x + 2, at.z);
    const p = g.bestSite(kind)!;
    expect(g.apply(g.plan(kind, p.x, p.z, p.x, p.z))).toBe('');
    run(g, 2);
    return find(g, kind)[0];
  };
  const foundry = (g: Sim) => {
    for (let d = 3; d < 14; d++) for (let dx = -d; dx <= d; dx++) for (let dz = -d; dz <= d; dz++) {
      const p = g.plan('foundry', hx + dx, hz + dz, hx + dx, hz + dz);
      if (p.tiles.every((t) => t.ok && !g.structAt(t.x, t.z)) && !g.apply(p)) { run(g, 1.1); return find(g, 'foundry').at(-1)!; }
    }
    throw new Error('no room');
  };

  test('patches are saved with the town, and an older town gets them where it has not built', () => {
    const g = rich();
    const d = JSON.parse(JSON.stringify(g.save()));
    expect([...Sim.load(d).soil]).toEqual([...g.soil]);
    delete d.soil;
    delete d.ore;
    const old = Sim.load(d);
    expect(old.ore).toBe(0);
    expect(old.bestSite('mine')!.share).toBeGreaterThan(0.8);
    for (let i = 0; i < N * N; i++) if (old.soil[i]) expect(old.road[i] + old.at[i] + old.zone[i]).toBe(0);
  });

  test('a farm earns money and lifts nearby homes, but only on fertile ground', () => {
    const g = rich();
    expect(g.plan('farm', hx + 4, hz + 4, hx + 4, hz + 4).why).toContain('fertile');
    const farm = site(g, 'farm');
    expect(g.crops).toBeGreaterThan(50);
    expect(g.crops).toBeLessThanOrEqual(SITES.farm.perDay * SITES.farm.best);
    expect(g.fields.size).toBe(g.landOf(farm));
    expect(g.haul).toMatchObject({ timber: 2, stone: 1, ore: 0 });
    const home = find(g, 'home')[0], was = g.appeal(home), { x, z } = home;
    // Move the farm's reach over the home by asking about the ground beside it.
    expect([...g.around('farm', x, z)].length).toBeGreaterThan(120);
    g.cover[idx(x, z)] |= 8;
    expect(g.appeal(home)).toBeCloseTo(Math.min(1, was + FARM.appeal), 5);
  });

  test('a mine fills the stores with ore, and nothing in the game needs it', () => {
    const g = rich();
    site(g, 'mine');
    expect(g.haul.ore).toBeGreaterThan(2);
    run(g, DAY * 2);
    expect(g.ore).toBeGreaterThan(4);
    expect(g.shot).toBe(1);
    expect(Sim.load(JSON.parse(JSON.stringify(g.save()))).ore).toBe(g.ore);
  });

  test('a foundry with ore makes guns and mortars hit harder, and two is the most that count', () => {
    const g = rich(), one = foundry(g);
    expect(one.power).toBeGreaterThan(0.5);
    expect(g.shot).toBe(1);
    g.ore = 100;
    run(g, 1.1);
    expect(g.shot).toBeCloseTo(1 + FOUNDRY.hit, 5);
    expect(g.ore).toBeLessThan(100);
    foundry(g);
    foundry(g);
    run(g, 1.1);
    expect(g.shot).toBeCloseTo(1 + FOUNDRY.hit * FOUNDRY.most, 5);
    // It runs down at the pace it says, and then the shells are ordinary again.
    const from = g.ore;
    run(g, DAY);
    expect(from - g.ore).toBeCloseTo(FOUNDRY.ore * FOUNDRY.most, 0);
    g.ore = 0;
    run(g, 1.1);
    expect(g.shot).toBe(1);
    expect(g.ore).toBe(0);
  });
});

describe('the mining camp', () => {
  const ready = (seed = 7) => { const g = new Sim(seed); g.siege = CAMP_FROM; g.money = 1e5; return g; };
  const NORTH = HOME_SECTOR - SECTORS, [cx, cz] = sectorCentre(NORTH);

  test('one can go next door from siege 8, on any map, with a road that reaches the hall', { timeout: 30000 }, () => {
    const g = new Sim(7);
    g.money = 1e5;
    expect(g.settle(NORTH)).toContain(`after siege ${CAMP_FROM}`);
    for (let seed = 1; seed <= 12; seed++) for (const s of [NORTH, HOME_SECTOR - 1, HOME_SECTOR + 1, HOME_SECTOR + SECTORS]) {
      const t = ready(seed), was = t.money, { cost, road } = t.campPlan(s);
      expect(t.settle(s), `sector ${s} on ${seed}`).toBe('');
      expect(was - t.money).toBe(cost);
      expect(road.length).toBeGreaterThan(20);
      const camp = find(t, 'camp')[0];
      expect(camp.net).toBe(find(t, 'hall')[0].net);
      expect(t.settle(s === NORTH ? HOME_SECTOR - 1 : NORTH)).toContain('next camp can go up after siege');
    }
    expect(ready().settle(0)).toContain('Too far');
    expect(ready().settle(HIVE_SECTOR)).toContain('hive');
  });

  test('it has room for sites and towers, but not for a town', () => {
    const g = ready();
    expect(g.plan('gun', cx + 3, cz, cx + 3, cz).why).toContain('mining camp');
    g.settle(NORTH);
    expect(build(g, 'gun', cx + 2, cz + 1)).toBe('');
    expect(g.plan('zoneHome', cx + 2, cz + 2, cx + 3, cz + 3).why).toContain('not for a town');
    g.peak = 5000;
    expect(g.plan('park', cx + 2, cz + 2, cx + 2, cz + 2).why).toContain('not for a town');
    expect(g.plan('gun', ...sectorCentre(HOME_SECTOR - 1), ...sectorCentre(HOME_SECTOR - 1)).tiles[0].ok).toBe(false);
  });

  test('mines do better where the ground is known for ore, and stand idle once the camp falls', () => {
    const g = ready();
    g.settle(NORTH);
    let at: number[] | null = null;
    for (let z = cz - 20; z < cz + 20 && !at; z++) for (let x = cx - 20; x < cx + 20 && !at; x++) {
      const way = g.plan('road', cx, cz + 1, x + 2, z + 2);
      if (g.siteAt('mine', x, z) > 0.5 && !way.why && !way.tiles.some((t) => t.x >= x && t.x < x + 2 && t.z >= z && t.z < z + 2)) at = [x, z];
    }
    build(g, 'road', cx, cz + 1, at![0] + 2, at![1] + 2);
    expect(g.apply(g.plan('mine', at![0], at![1], at![0], at![1]))).toBe('');
    run(g, 2);
    const mine = find(g, 'mine')[0];
    expect(g.perk('mine', mine.x, mine.z)).toBe(1.5);
    expect(g.brings(mine)).toBeGreaterThan(1);
    const again = Sim.load(JSON.parse(JSON.stringify(g.save())));
    expect([...again.camps]).toEqual([NORTH]);
    (g as any).hurt(find(g, 'camp')[0], 1e9);
    expect(g.camps.size).toBe(0);
    expect(g.brings(mine)).toBe(0);
    expect(g.over).toBe(false);
    expect(g.settle(NORTH)).toBe('');
  });

  test('blight stays out of its sector, and it turns into an outpost for the difference in price', () => {
    for (let k = 0; k < 8; k++) {
      const g = ready();
      g.settle(NORTH);
      for (let n = 0; n <= k; n++) g.rng.next();
      (g as any).spreadBlight();
      expect(g.owners[NORTH]).toBe(Owner.None);
      expect(g.owners.filter((o) => o === Owner.Hive).length).toBe(2);
    }
    const g = ready();
    g.settle(NORTH);
    g.siege = BREAKOUT;
    const was = g.money;
    expect(g.claim(NORTH)).toBe('');
    expect(was - g.money).toBe(KINDS.outpost.cost - KINDS.camp.cost);
    expect(g.camps.size).toBe(0);
    expect(g.owners[NORTH]).toBe(Owner.City);
    expect(find(g, 'camp').length).toBe(0);
  });

  test('a second camp can go beyond the first, out in the ring, where the ground is richest', () => {
    const g = ready(), WEST = HOME_SECTOR - 1;
    expect(g.settle(WEST)).toBe('');
    g.siege = CAMP_AT[1];
    expect(g.settle(WEST - 1)).toBe('');
    expect(g.camps.size).toBe(2);
    expect(find(g, 'camp').every((s) => s.net === find(g, 'hall')[0].net)).toBe(true);
    expect(g.perk('farm', ...sectorCentre(WEST - 1))).toBe(PERK_YIELD.far);
    expect(g.perk('farm', ...sectorCentre(WEST))).toBe(PERK_YIELD.near);
  });
});

describe('the wider map', () => {
  const old = () => JSON.parse(readFileSync(new URL('./nine-sectors.json', import.meta.url), 'utf8'));

  test('a town from the nine-sector map moves to the middle with everything where it was', () => {
    const d = old(), g = Sim.load(d), by = SECTOR, was = SECTOR * 3;
    expect(g.owners[HOME_SECTOR]).toBe(Owner.City);
    expect(g.owners[HIVE_SECTOR]).toBe(Owner.Hive);
    expect(g.money).toBe(d.money);
    for (const [kind, x, z] of d.structs) expect(g.structAt(x + by, z + by)?.kind).toBe(kind);
    expect(g.structs.filter((s) => s).length).toBe(d.structs.length);
    for (const i of d.roads) expect(g.road[idx((i % was) + by, Math.floor(i / was) + by)]).toBeGreaterThan(0);
    run(g, 2);
    // Its sites still stand on the ground they were built for, and so on all the land they knew.
    for (const k of ['sawmill', 'quarry', 'farm']) for (const s of find(g, k)) expect(g.landOf(s)).toBe(d.lands[`${k} ${s.x - by} ${s.z - by}`]);
    const all = Sim.load(d);
    all.owners.fill(Owner.City);
    (all as any).rebuildFlow();
    for (let s = 0; s < SECTORS * SECTORS; s++) expect(all.ground.dist[idx(...sectorCentre(s))]).toBeLessThan(UNREACHED);
    expect(g.soil.slice(0, by * N).some((k) => k)).toBe(true);
    run(g, 60);
    expect(g.over).toBe(false);
    const again = Sim.load(JSON.parse(JSON.stringify(g.save())));
    expect(again.structs.filter((s) => s).length).toBe(g.structs.filter((s) => s).length);
    expect([...again.soil]).toEqual([...g.soil]);
  });

  test('the lair sleeps until its siege, then opens a front, and burning it out pays once', () => {
    const g = rich();
    g.hive.climb = g.hive.shell = 0;
    g.siege = LAIR.wakes - 1;
    g.callSiege(5);
    slay(g);
    expect(g.owners[LAIR.sector]).toBe(Owner.Hive);
    expect(g.routes().length).toBeGreaterThan(1);
    for (const s of [LAIR.sector - SECTORS]) g.owners[s] = Owner.City;
    g.siege = 60;
    const was = g.money, cost = g.claimCost(LAIR.sector);
    expect(g.claim(LAIR.sector)).toBe('');
    expect(g.money - was).toBe(LAIR.pay - cost);
    expect(g.feats.has('lair')).toBe(true);
  });
});

describe('city services', () => {
  const grown = () => { const g = new Sim(7); g.siege = 5; g.money = 1e5; g.peak = 5000; build(g, 'coal', hx - 8, hz + 4); run(g, 2); return g; };
  /** Puts a service on open ground as near as it can to a building. */
  const beside = (g: Sim, tool: 'park' | 'fire' | 'clinic' | 'school' | 'market', s: Struct) => {
    for (let d = 1; d < 12; d++) for (let dx = -d; dx <= d; dx++) for (let dz = -d; dz <= d; dz++) {
      const p = g.plan(tool, s.x + dx, s.z + dz, s.x + dx, s.z + dz);
      if (p.tiles.every((t) => t.ok && !g.structAt(t.x, t.z)) && !g.apply(p)) { run(g, 1.1); return find(g, tool)[0]; }
    }
    throw new Error(`no room for ${tool}`);
  };

  test('they open as the city grows, and stay open if it shrinks', () => {
    const g = new Sim(7);
    expect(g.locked('park')).toBe('Opens at 250 people');
    expect(g.plan('park', hx + 4, hz + 3, hx + 4, hz + 3).why).toContain('Opens at');
    g.peak = 260;
    expect(g.locked('park')).toBe('');
    run(g, 2);
    expect(g.people).toBeLessThan(250);
    expect(Sim.load(JSON.parse(JSON.stringify(g.save()))).locked('park')).toBe('');
    // A town saved before there were services opens what its people allow.
    const d = JSON.parse(JSON.stringify(g.save()));
    delete d.peak;
    expect(Sim.load(d).peak).toBe(g.people);
  });

  test('a park raises appeal and income, and takes off waste', () => {
    const g = grown(), home = find(g, 'home')[0], before = g.appeal(home), { income, wasteTotal } = g;
    beside(g, 'park', home);
    expect(g.appeal(home)).toBeGreaterThan(before + 0.25);
    expect(g.income).toBeGreaterThan(income);
    expect(g.wasteTotal).toBeLessThan(wasteTotal);
  });

  test('a service without power reaches nobody', () => {
    const g = grown(), home = find(g, 'home')[0], fire = beside(g, 'fire', home);
    const lit = g.appeal(home);
    build(g, 'clear', find(g, 'coal')[0].x, find(g, 'coal')[0].z);
    // The hall makes a little power, and towers come first for it.
    for (let x = hx - 12; x < hx + 14; x++) build(g, 'gun', x, hz + 4);
    run(g, 1.1);
    expect(fire.power).toBeLessThan(0.5);
    expect(g.appeal(home)).toBeLessThan(lit);
  });

  test('a fire station mends buildings in a siege', () => {
    const mended = (with_: boolean) => {
      const g = grown(), gun = find(g, 'gun')[0];
      if (with_) beside(g, 'fire', gun);
      g.callSiege(1);
      gun.hp = gun.max / 2;
      run(g, 5);
      return gun.hp / gun.max;
    };
    expect(mended(false)).toBeCloseTo(0.5, 3);
    expect(mended(true)).toBeGreaterThan(0.53);
  });

  test('homes lost near a clinic are lived in again after the siege, one size smaller', () => {
    const g = grown(), home = find(g, 'home')[0], { x, z } = home, clinic = beside(g, 'clinic', home);
    (g as any).setLevel(home, 3);
    const far = find(g, 'home').find((s) => Math.hypot(s.x - clinic.x, s.z - clinic.z) > 13);
    g.callSiege(1);
    (g as any).hurt(home, 1e9);
    if (far) (g as any).hurt(far, 1e9);
    expect(g.structAt(x, z)).toBe(null);
    for (let n = 0; n < 4000 && g.attacking; n++) { g.chp.fill(0); g.tick(); }
    expect(g.structAt(x, z)).toMatchObject({ kind: 'home', level: 2 });
    expect(g.report!.lost).toBe(far ? 2 : 1);
  });

  test('a school makes research cheaper', () => {
    const g = grown(), full = g.techCost('masonry');
    beside(g, 'school', find(g, 'home')[0]);
    expect(g.techCost('masonry')).toBe(Math.round(full * 0.085) * 10);
  });

  test('a market buys and sells, and never at a profit', () => {
    const g = grown(), cash = g.money;
    g.timber = 100;
    expect(g.deal('timber', 20)).toContain('market');
    beside(g, 'market', find(g, 'home')[0]);
    const held = g.timber, was = g.money;
    expect(cash).toBeGreaterThan(was);
    expect(g.deal('timber', 20)).toBe('');
    expect(g.deal('timber', -20)).toBe('');
    expect(g.timber).toBe(held);
    expect(g.money).toBeLessThan(was);
    g.stone = 5;
    expect(g.deal('stone', -20)).toContain('only 5');
    g.timber = g.room;
    expect(g.deal('timber', 20)).toContain('no room');
  });
});

describe('new creatures', () => {
  /** A siege under way with nothing of its own on the map. */
  const quiet = (seed = 7) => { const g = new Sim(seed); g.siege = 12; g.money = 1e6; g.callSiege(0); (g as any).spawnLeft = 1; (g as any).spawnWait = 1e9; return g; };

  test('winged ones cross walls and water to reach a building, and mortars cannot hurt them', () => {
    const g = quiet(), home = find(g, 'home')[0] ?? find(g, 'hall')[0];
    build(g, 'wall', home.x - 3, home.z - 3, home.x + 3, home.z - 3);
    drop(g, Breed.Winged, 1, home.x, home.z - 14);
    const whole = g.structs.reduce((n, s) => n + (s ? s.hp : 0), 0);
    run(g, 10);
    expect(g.cz[0]).toBeGreaterThan(home.z - 5);
    expect(g.structs.reduce((n, s) => n + (s ? s.hp : 0), 0)).toBeLessThan(whole);
    expect(find(g, 'wall').every((s) => s.hp === s.max)).toBe(true);
    const hp = g.chp[0];
    (g as any).shells.push({ x: g.cx[0], z: g.cz[0], t: 0, damage: 500, form: 0 });
    (g as any).fire();
    expect(g.chp[0]).toBe(hp);
  });

  test('a spitter stops short and hurts a wall it cannot touch', () => {
    const g = quiet();
    for (const s of g.structs) if (s?.kind === 'gun') (g as any).removeStruct(s);
    build(g, 'wall', hx - 12, hz - 13, hx + 12, hz - 13);
    drop(g, Breed.Spitter, 1, hx + 0.5, hz - 16);
    run(g, 6);
    const near = find(g, 'wall').filter((s) => s.hp < s.max);
    expect(near.length).toBeGreaterThan(0);
    expect(Math.hypot(near[0].x + 0.5 - g.cx[0], near[0].z + 0.5 - g.cz[0])).toBeGreaterThan(1.5);
  });

  test('a mender heals the wounded beside it, but not itself', () => {
    const g = quiet(), full = (g as any).fullHealth(Breed.Plain);
    drop(g, Breed.Plain, 1, 20.5, 20.5, full / 2);
    drop(g, Breed.Mender, 1, 20.5, 20.5, 5);
    run(g, 1.2);
    expect(g.chp[0]).toBeGreaterThan(full / 2);
    expect(g.chp[0]).toBeLessThanOrEqual(full);
    expect(g.chp[1]).toBe(5);
  });

  test('a carrier bursts into young when it dies', () => {
    const g = quiet(), { sent } = g.progress;
    drop(g, Breed.Carrier, 1, 20.5, 20.5, 0);
    g.tick();
    expect(g.count).toBe(BROOD);
    expect([...g.breed.slice(0, BROOD)].every((b) => b === Breed.Plain)).toBe(true);
    expect(g.progress.sent).toBe(sent + BROOD);
  });

  test('each kind waits for its siege, then joins every horde', () => {
    const g = new Sim(7);
    for (const [k, r] of RARE.entries()) {
      g.siege = r.from - 2;
      expect(g.rareShares[k]).toBe(0);
      g.siege = 60;
      expect(g.rareShares[k]).toBeGreaterThanOrEqual(r.most);
    }
    g.siege = 40;
    g.callSiege(1500);
    const seen = new Set<number>();
    for (let n = 0; n < 1200 && g.attacking; n++) { g.tick(); for (let i = 0; i < g.count; i++) seen.add(g.breed[i]); }
    for (const r of RARE) expect(seen.has(r.breed)).toBe(true);
  });
});

describe('new defences', () => {
  const base = () => { const g = rich(); g.timber = g.stone = 200; build(g, 'coal', hx - 8, hz + 4); return g; };
  const tower = (g: Sim, kind: 'gun' | 'arc' | 'mortar', level = 3) => {
    expect(build(g, kind, hx + 8, hz + 3)).toBe('');
    const s = g.structAt(hx + 8, hz + 3)!;
    while (s.level < level) expect(g.improve(s)).toBe('');
    return s;
  };

  test('a tower is refitted from level 3, for a price, and undo puts it back', () => {
    const g = base(), s = tower(g, 'gun', 2);
    expect(g.refit(s, 1)).toContain('level 3');
    g.improve(s);
    const was = g.money, reach = g.range(s);
    expect(g.refit(s, 2)).toBe('');
    expect(was - g.money).toBe(FORMS.gun[1].cost);
    expect(g.range(s)).toBeGreaterThan(reach);
    expect(Sim.load(JSON.parse(JSON.stringify(g.save()))).structAt(s.x, s.z)!.form).toBe(2);
    g.undo();
    expect(s.form).toBe(0);
    expect(g.money).toBe(was);
  });

  test('a lost tower is rebuilt with its refit', () => {
    const g = base(), s = tower(g, 'mortar');
    g.refit(s, 1);
    (g as any).hurt(s, 1e9);
    g.rebuild();
    expect(g.structAt(s.x, s.z)).toMatchObject({ kind: 'mortar', level: 3, form: 1 });
  });

  test('a long gun picks out a mender behind a crowd', () => {
    const g = base(), s = tower(g, 'gun');
    s.form = 2;
    g.callSiege(0); (g as any).spawnLeft = 1; (g as any).spawnWait = 1e9;
    drop(g, Breed.Plain, 12, s.x + 3, s.z);
    drop(g, Breed.Mender, 1, s.x + 7, s.z);
    const at = g.count - 1;
    g.chp.fill(1e4, 0, at);
    g.chp[at] = 500;
    (g as any).fire();
    expect(g.chp[at]).toBeLessThan(500);
    expect(Math.min(...g.chp.slice(0, at))).toBe(1e4);
  });

  test('a flak gun does far more to the winged than a plain gun does', () => {
    const harm = (form: number) => {
      const g = base(), s = tower(g, 'gun');
      for (const o of g.structs) if (o && o !== s && (o.kind === 'gun')) (g as any).removeStruct(o);
      s.form = form;
      g.callSiege(0); (g as any).spawnLeft = 1; (g as any).spawnWait = 1e9;
      drop(g, Breed.Winged, 6, s.x + 3, s.z);
      run(g, 1);
      return 6e6 - g.chp.slice(0, 6).reduce((a, b) => a + b, 0);
    };
    expect(harm(1)).toBeGreaterThan(harm(0) * 3);
  });

  test('a battery fills from spare power and keeps towers firing when the lights go out', () => {
    const g = base(), s = tower(g, 'arc');
    build(g, 'battery', hx + 9, hz + 4);
    const cell = find(g, 'battery')[0];
    expect(cell.ammo).toBe(0);
    run(g, 90);
    expect(cell.ammo).toBeGreaterThan(0.9);
    for (const o of g.structs) if (o && KINDS[o.kind].supply) (o.kind === 'hall' ? null : (g as any).removeStruct(o));
    run(g, 3);
    expect(s.power).toBeGreaterThan(0.5);
    expect(cell.ammo).toBeLessThan(1);
  });

  test('a watchtower helps the towers around it reach further', () => {
    const g = base(), s = tower(g, 'gun'), was = g.range(s);
    expect(g.scouting).toBe(false);
    expect(build(g, 'watch', hx + 9, hz + 3)).toBe('');
    run(g, 2);
    expect(g.range(s) / was).toBeCloseTo(WATCH.range);
    expect(g.scouting).toBe(true);
  });

  test('a barracks sends out soldiers who hold back and hurt what comes near, and they go home after', () => {
    const g = base();
    expect(build(g, 'barracks', hx + 9, hz + 4)).toBe('');
    run(g, 1);
    g.callSiege(0); (g as any).spawnLeft = 1; (g as any).spawnWait = 1e9;
    expect(g.troops).toHaveLength(SQUAD.men);
    for (const s of g.structs) if (s?.kind === 'gun') (g as any).removeStruct(s);
    drop(g, Breed.Plain, 10, hx + 16.5, hz + 2.5, 1e5);
    run(g, 12);
    expect(g.chp.slice(0, 10).some((h) => h < 1e5)).toBe(true);
    expect(g.troops.some((t) => t.hp < g.troops[0].hp || g.troops.length < SQUAD.men)).toBe(true);
    (g as any).spawnLeft = 0;
    slay(g);
    expect(g.troops).toHaveLength(0);
  });
});
