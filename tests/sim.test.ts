import { describe, expect, test } from 'vitest';
import { HIVE_SECTOR, HOME_SECTOR, Owner, SECTORS, idx, sectorCentre } from '../src/sim/config';
import { UNREACHED } from '../src/sim/flow';
import { Sim } from '../src/sim/sim';
import { build, play, run } from './bot';

const [hx, hz] = sectorCentre(HOME_SECTOR);
const find = (g: Sim, kind: string) => g.structs.filter((s) => s?.kind === kind).map((s) => s!);

/** Everything that matters about a battle, as one comparable string. */
const print = (g: Sim) =>
  JSON.stringify([g.count, [...g.cx.slice(0, g.count)], [...g.chp.slice(0, g.count)], g.money, g.save().structs]);

describe('the map', () => {
  test.each([1, 7, 21, 99, 1234])('seed %i: every sector can reach the town', (seed) => {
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
    const g = new Sim(7);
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
    const g = new Sim(7), r = 14;
    g.money = 1e6;
    build(g, 'wall', hx - r, hz - r, hx + r, hz - r);
    build(g, 'wall', hx + r, hz - r, hx + r, hz + r);
    build(g, 'wall', hx + r, hz + r, hx - r, hz + r);
    build(g, 'wall', hx - r, hz + r, hx - r, hz - r);
    for (const [x, z] of [[11, 3], [10, 1], [9, 3], [8, 1], [7, 3], [6, 1], [3, -7], [1, -8], [3, -4], [3, -2]])
      build(g, 'gun', hx + x, hz + z);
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
