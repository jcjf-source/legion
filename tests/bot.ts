import { Breed, CHARTERS, DAY, DT, HIVE_SECTOR, HOME_SECTOR, N, SECTORS, SITES, type SiteKind, T, TECHS, TOWER_WAVE, sectorCentre } from '../src/sim/config';
import { Sim, isZoned, type Tool } from '../src/sim/sim';

export const run = (g: Sim, seconds: number) => {
  for (let t = 0; t < seconds && !g.over; t += DT) {
    g.tick();
    g.events.length = 0;
  }
};

const [hx, hz] = sectorCentre(HOME_SECTOR);
export const build = (g: Sim, tool: Tool, x0: number, z0: number, x1 = x0, z1 = z0) =>
  g.apply(g.plan(tool, x0, z0, x1, z1));

export interface Style {
  defend: boolean;
  walls: boolean;
  /** Builds far fewer towers, looks in every third day, seldom improves anything and never focuses fire. */
  weak?: boolean;
  /** Builds this many level 3 towers, then never touches the city again. */
  idle?: number;
  /** Which charter to take from each pair, 0 or 1. */
  charters?: number[];
}

/** What the bot wants in hand before it marches on the Maw. */
const WAR_CHEST = 20000;

/** A plain, sensible player: grows a grid town, keeps the lights on, and spends the rest on defence. */
export class Bot {
  private step = 0;
  private towers = 0;
  /** An idle player who has built all it means to. */
  done = false;
  /** From here on the money goes to the march, unless there is plenty or home is in trouble. */
  private get saving() { return this.g.siege >= 32 && !this.g.hive.open && this.g.money < WAR_CHEST + 8000 && (this.g.report?.lost ?? 0) < 40; }
  constructor(private g: Sim, private opts: Style) {}

  day() {
    const g = this.g, offer = g.charterOffer, idle = this.opts.idle;
    if (idle) this.done ||= g.structs.filter((s) => s && s.kind in { gun: 1, arc: 1, mortar: 1 } && s.level >= 3).length >= idle;
    if (this.done) return;
    if (offer) g.takeCharter(offer[this.opts.charters?.[CHARTERS.findIndex((c) => c.pair === offer)] ?? 0].id);
    if (g.hive.open) this.attackHeart();
    // Saving for the march comes before mending everything.
    if (this.opts.defend) this.dig();
    if (!this.opts.weak && !this.opts.idle && !process.env.NOSERVE) this.serve();
    if (!this.opts.weak && !this.opts.idle && this.opts.defend && !process.env.NODEF) this.equip();
    if (g.rebuildCost && this.opts.defend && (!this.saving || g.rebuildCost < g.money * 0.4)) g.rebuild();
    this.plug();
    this.relink();
    // More than any upgrade waits for, or it could sit on its money for ever.
    if (g.supply < g.demandPower + 10) this.place(g.money > 2600 && !g.charters.has('grids') ? 'coal' : 'turbine', hx - 14, hz + 10, 40);
    // A tower whose street has been cut off gets a turbine of its own.
    const dark = g.structs.find((s) => s && s.kind in { gun: 1, arc: 1, mortar: 1 } && s.power <= 0);
    if (dark && g.money > 400) this.place('turbine', dark.x, dark.z, 5);
    // Lights before guns: a dark city earns nothing.
    if (g.supply < g.demandPower && g.siege > 5 && g.money < 3000) return;
    const siegeSoon = (g.nextSiege - g.time) / DAY < 3;
    if (this.opts.defend) {
      const goal = this.opts.weak ? 2 + Math.floor(g.siege * 1.2) + (g.money > 20000 ? 4 : 0) : idle ? Math.min(idle, 5 + Math.floor(g.siege * 1.3)) : Math.min(45, 7 + g.siege * 2);
      const hold = this.study(), best = TOWER_WAVE.filter((w) => w <= g.siege).length - 1;
      // Better towers come before more towers, then idle money becomes more of them.
      const grown = g.structs.every((s) => !s || !(s.kind in { gun: 1, arc: 1, mortar: 1 }) || s.level >= best);
      // Counts what stands, wherever it was put.
      if (!this.opts.weak && !idle) this.towers = g.structs.filter((s) => s && s.kind in { gun: 1, arc: 1, mortar: 1 }).length;
      while (!this.saving && !hold && g.money > 900 && (this.towers < goal || (!this.opts.weak && !idle && grown && g.money > 12000 && this.towers < 60))) {
        const want: Tool = this.towers % 3 === 1 ? 'mortar' : this.towers % 3 === 2 ? 'arc' : 'gun', tool = g.locked(want) ? 'gun' : want;
        if (!this.guardRoute(tool) && !this.place(tool, hx + 3, hz, 20)) break;
        this.towers++;
      }
      if (!this.opts.weak && !idle && !this.saving) this.guardFlank();
      if (!this.opts.weak || g.money > 5000) this.invest(hold);
      if (this.opts.walls && siegeSoon && g.money > 1500) this.ring();
    }
    if (g.money > 900 && !siegeSoon && !this.saving) this.expand();
    if (g.siege >= 10 && g.money > 4000 && !this.saving) this.widen();
  }

  /** Upkeep eats a city with too many weak towers, so past this many the money goes into better ones. */
  private get full() { return this.g.structs.filter((s) => s && s.kind in { gun: 1, arc: 1, mortar: 1 }).length >= Math.min(60, 14 + this.g.siege * 2); }

  /** Where the city lost buildings in the last siege. */
  breaches: [number, number][] = [];
  /** A few leakers can gut an unguarded street, so whatever was lost out of reach of the towers gets some of its own. */
  private plug() {
    const g = this.g;
    if (this.opts.weak || this.opts.idle || !this.opts.defend) return;
    for (let n = 0; this.breaches.length && g.money > 1200 && n < 3 && !this.full;) {
      const [x, z] = this.breaches.shift()!;
      if (Math.max(Math.abs(x - hx), Math.abs(z - hz)) > 24) continue;
      const near = g.structs.filter((s) => s && s.kind in { gun: 1, arc: 1, mortar: 1 } && Math.hypot(s.x - x, s.z - z) < 7).length;
      if (near < 2 && this.place(near % 2 && !g.locked('arc') ? 'arc' : 'gun', x, z, 4)) n++;
    }
    this.breaches = [];
  }

  /** Joins one stretch of road that has buildings on it but no way to the city hall. */
  private relink() {
    const g = this.g, hall = g.net[g.roadNear(hx - 1, hz - 1, 3)];
    if (g.money < 300) return;
    const lone = g.structs.find((s) => s && s.net >= 0 && s.net !== hall && (isZoned(s.kind) || s.kind in { gun: 1, arc: 1, mortar: 1 })
      && Math.max(Math.abs(s.x - hx), Math.abs(s.z - hz)) < 24);
    if (lone) this.join(g.roadNear(lone.x, lone.z));
  }

  /** Lays the cheapest road from a tile to the city hall over open ground, through zoned buildings if it must. */
  private join(start: number) {
    const g = this.g, hall = g.net[g.roadNear(hx - 1, hz - 1, 3)], cost = new Map([[start, 0]]), from = new Map<number, number>(), open = new Set([start]);
    while (open.size) {
      let i = -1;
      for (const o of open) if (i < 0 || cost.get(o)! < cost.get(i)!) i = o;
      open.delete(i);
      if (g.net[i] === hall) {
        for (let t: number | undefined = i; t !== undefined; t = from.get(t)) {
          const x = t % N, z = Math.floor(t / N), s = g.structAt(x, z);
          if (s && isZoned(s.kind)) build(g, 'clear', x, z);
          build(g, 'road', x, z);
        }
        return;
      }
      for (const j of [i - 1, i + 1, i - N, i + N]) {
        const x = j % N, z = Math.floor(j / N), s = g.structAt(x, z);
        const p = g.road[j] ? null : g.plan('road', x, z, x, z);
        if (p && !p.tiles[0]?.ok && !(s && isZoned(s.kind))) continue;
        const c = cost.get(i)! + (p ? 10 + p.cost : 1);
        if (c < (cost.get(j) ?? 1e9)) { cost.set(j, c); from.set(j, i); open.add(j); }
      }
    }
  }

  /** Once a second in a siege: focus fire on a breaker, or else on the thickest part of the horde within reach. */
  fight() {
    const g = this.g;
    if (g.focusWait > 0 || !g.count) return;
    const worth = (i: number) => g.crowd[(g.cz[i] | 0) * N + (g.cx[i] | 0)] + (g.breed[i] === Breed.Breaker || g.breed[i] === Breed.Carrier ? 100 : g.breed[i] === Breed.Mender ? 60 : 0);
    const best = [...Array(g.count).keys()].filter((i) => Math.hypot(g.cx[i] - hx, g.cz[i] - hz) < 40).sort((a, b) => worth(b) - worth(a));
    for (const i of best.slice(0, 5)) if (g.focusAt(g.cx[i], g.cz[i]) === null) return;
  }

  /** Buys what it can study. True while it is putting money aside for the next thing, which it only dares after an easy siege. */
  private study(): boolean {
    const g = this.g;
    if (this.saving) return false;
    for (const t of TECHS) if (!g.techs.has(t.id) && t.cost < g.money - 1500) g.research(t.id);
    return !this.opts.weak && (g.report?.lost ?? 0) < 25 && TECHS.some((t) => g.techProblem(t.id).startsWith('Needs $'));
  }

  /** Research first, then better towers, then the push on the hive. */
  private invest(hold: boolean) {
    const g = this.g, idle = this.opts.idle, spare = () => g.money - 1500;
    if (g.marchProblem().startsWith('Research')) g.research('expedition');
    if (this.saving && !g.marchProblem().startsWith('Research')) {
      if (g.claims) for (const s of [HIVE_SECTOR + SECTORS, HIVE_SECTOR - 1]) if (!g.claim(s)) break;
    }
    // The road, the power and the first towers all have to be paid for at once.
    if (!g.marchProblem() && g.money > (g.siege > 40 ? WAR_CHEST - 6000 : WAR_CHEST)) g.march();
    if (g.hive.open && this.camp < 20) return;
    // Even out the levels, cheapest first, with power to spare.
    const towers = g.structs.filter((s) => s && s.kind in { gun: 1, arc: 1, mortar: 1 }).map((s) => s!).sort((a, b) => a.level - b.level);
    for (const s of this.opts.weak ? towers.slice(0, 2) : hold ? [] : towers) if (g.supply > g.demandPower + 8 && g.towerCost(s) < spare() - (this.saving ? 12000 : 0) && !(idle && s.level >= 3)) g.improve(s);
    if (!g.locked('depot') && !g.structs.some((s) => s?.kind === 'depot') && spare() > 800) this.place('depot', hx + 6, hz - 2, 16);
    if (g.claims && spare() > 3000) for (const s of [HIVE_SECTOR + SECTORS, HIVE_SECTOR - 1]) if (!g.claim(s)) break;
    if (g.traffic.flow < 0.85 && spare() > (g.traffic.flow < 0.7 ? 500 : 2000)) {
      const w = g.traffic.worst(g)!;
      for (let x = hx - 14; x <= hx + 14; x++) if (g.road[w.z * N + x] === 1) build(g, 'avenue', x, w.z);
      for (let z = hz - 14; z <= hz + 18; z++) if (g.road[z * N + hx + 2] === 1) build(g, 'avenue', hx + 2, z);
    }
  }

  /** Where the road into the Maw ends, or -1 before there is one. */
  private front = -1;
  /** Towers standing around the heart. */
  private get camp() {
    const [mx, mz] = sectorCentre(HIVE_SECTOR);
    return this.g.structs.filter((s) => s && s.kind in { gun: 1, arc: 1, mortar: 1 } && Math.hypot(s.x - mx, s.z - mz) < 21).length;
  }
  /** Runs a road from the city to the near side of the heart, then brings mortars and arcs up around its end. */
  private attackHeart() {
    const g = this.g, [mx, mz] = sectorCentre(HIVE_SECTOR);
    const far = (i: number) => Math.hypot((i % N) + 0.5 - mx, Math.floor(i / N) + 0.5 - mz);
    const home = (i: number) => Math.hypot((i % N) - hx, Math.floor(i / N) - hz);
    if (this.front < 0) {
      // Open ground only, with room for the camp.
      const room = (i: number) => {
        let n = 0;
        for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) if (g.terrain[i + dz * N + dx] <= T.Forest && !g.plan('wall', (i % N) + dx, Math.floor(i / N) + dz, (i % N) + dx, Math.floor(i / N) + dz).why) n++;
        return n;
      };
      for (let i = 0; i < N * N; i++)
        if (far(i) > 14 && far(i) < 17 && (this.front < 0 || home(i) < home(this.front)) && g.plan('gun', i % N, Math.floor(i / N), i % N, Math.floor(i / N)).why.startsWith('Must be within') && room(i) > 110) this.front = i;
    }
    // Every siege tramples some of the way in, so it is mended first.
    const at = this.front, hall = g.net[g.roadNear(hx - 1, hz - 1, 3)];
    if (g.net[at] !== hall) {
      this.join(at);
      if (g.net[at] !== hall) return;
      // A cross street gives the towers somewhere to stand.
      build(g, 'road', (at % N) - 5, Math.floor(at / N), (at % N) + 5, Math.floor(at / N));
    }
    if (g.supply < g.demandPower + 25) this.place('coal', hx - 14, hz + 10, 40);
    if (!g.structs.some((s) => s?.kind === 'depot' && Math.hypot(s.x - mx, s.z - mz) < 30)) this.place('depot', at % N, Math.floor(at / N), 10);
    for (let k = this.camp; k < 40 && g.money > 2500; k++) if (!this.place(k % 3 ? 'mortar' : 'arc', at % N, Math.floor(at / N), 9)) break;
  }

  /** One new city service a day, where it reaches the most homes that lack it. */
  private serve() {
    const g = this.g, have = (k: string) => g.structs.some((s) => s?.kind === k);
    if (this.saving || g.money < 2500 || g.supply < g.demandPower + 4) return;
    for (const [tool, bit, least] of [['park', 1, 14], ['fire', 2, 30], ['clinic', 4, 30]] as const) {
      if (g.locked(tool)) continue;
      let best = least - 1, at = [0, 0];
      for (let z = hz - 20; z <= hz + 20; z += 2) for (let x = hx - 20; x <= hx + 20; x += 2) {
        let n = 0;
        for (const i of g.around(tool, x, z)) if (!(g.cover[i] & bit) && g.at[i] && g.structs[g.at[i] - 1]!.kind === 'home') n++;
        if (n > best && g.plan(tool, x, z, x, z).tiles.every((t) => t.ok)) { best = n; at = [x, z]; }
      }
      if (best >= least && !build(g, tool, at[0], at[1])) return;
    }
    if (!g.locked('school') && !have('school') && g.siege > 6) this.place('school', hx - 4, hz + 5, 14);
  }

  /** Refits towers a few at a time, and adds a barracks, a battery and watchtowers where most towers stand. */
  private equip() {
    const g = this.g, have = (k: string) => g.structs.filter((s) => s?.kind === k).length;
    if (this.saving) return;
    const armed = g.structs.filter((s) => s && s.kind in { gun: 1, arc: 1, mortar: 1 }).map((s) => s!);
    for (const s of armed) if (g.money > 6000 && s.level >= Math.min(4, 2 + TOWER_WAVE.filter((w) => w <= g.siege).length / 3) && !s.form && (s.id * 7) % 3) g.refit(s, (s.id * 7) % 3);
    if (g.money < 4000 || g.supply < g.demandPower + 6) return;
    if (!g.locked('barracks') && have('barracks') < (g.siege < 20 ? 1 : 2)) {
      const r = g.routes()[0], i = r[Math.max(0, r.length - 4)];
      this.place('barracks', i % N, Math.floor(i / N), 10);
    }
    if (!g.locked('battery') && !have('battery')) this.place('battery', hx - 7, hz + 4, 14);
    if (!g.locked('watch') && have('watch') < (g.siege < 15 ? 1 : 4)) {
      let best = 3, at = armed[0];
      for (const s of armed) { const n = armed.filter((o) => !(g.cover[o.z * N + o.x] & 16) && Math.hypot(o.x - s.x, o.z - s.z) < 6).length; if (n > best) { best = n; at = s; } }
      if (best > 3) this.place('watch', at.x, at.z, 4);
    }
  }

  private camped = 9;
  /** Sites for timber and stone, a few more as the campaign goes on. */
  private dig() {
    const g = this.g, have = (k: string) => g.structs.filter((s) => s?.kind === k).length, few = this.opts.weak || this.opts.idle;
    const want: [SiteKind, number][] = [['sawmill', g.siege < 1 ? 0 : g.siege < 5 || few ? 1 : g.siege < 14 ? 2 : 3], ['quarry', g.siege < 2 ? 0 : g.siege < 7 || few ? 1 : g.siege < 14 ? 2 : 4]];
    if (!few && !process.env.NOORE) want.push(['farm', g.siege < 3 ? 0 : g.siege < 6 ? 1 : 2], ['mine', g.siege < 8 ? 0 : g.siege < 14 ? 1 : 2]);
    for (const [kind, n] of want) {
      // One is always worth having. More, or mending a lost one, only while the material is wanted: each one is another way in.
      const { makes } = SITES[kind], plenty = !!makes && g[makes] > g.room * 0.6;
      if (plenty && have(kind)) g.lost = g.lost.filter((l) => l.kind !== kind);
      if (have(kind) >= (plenty ? 1 : n) || g.locked(kind) || g.money < 1600) continue;
      const at = g.bestSite(kind);
      if (!at) continue;
      if (g.roadNear(at.x, at.z, 2) < 0) this.join((at.z + 2) * N + at.x);
      if (g.apply(g.plan(kind, at.x, at.z, at.x, at.z))) this.place(kind, at.x, at.z, 4);
    }
    if (!few && !process.env.NOORE && g.siege >= 8 && g.money > 3500 && g.supply > g.demandPower + 8 && g.haul.ore > 1.5 && have('foundry') < (g.siege < 14 ? 1 : 2)) this.place('foundry', hx + 8, hz + 8, 14);
    // CAMP=<sector> sets up a mining camp there once it can be paid for, with a mine or a farm and two guns.
    const camp = Number(process.env.CAMP ?? HIVE_SECTOR - 1);
    if (!few && camp && !g.camps.size && g.siege < 25 && g.money > 5000 && !g.settle(camp)) this.camped = 0;
    if (g.camps.size && g.money > 3000 && !g.attacking && this.camped < 5) {
      const kind = (['gun', 'mine', 'farm', 'gun', 'arc'] as const)[this.camped], [cx, cz] = sectorCentre([...g.camps][0]);
      let top = 0, at = [0, 0];
      for (let z = cz - 20; z <= cz + 20; z++) for (let x = cx - 20; x <= cx + 20; x++) {
        const n = kind === 'mine' || kind === 'farm' ? g.siteAt(kind, x, z) - (g.roadNear(x, z, 2) >= 0 ? 0 : 0.2) : 1 - Math.hypot(x - cx - 3, z - cz) / 40;
        if (n > top && (kind === 'mine' || kind === 'farm' ? g.roadNear(x, z, 2) >= 0 : true) && g.plan(kind, x, z, x, z).tiles.every((t) => t.ok)) { top = n; at = [x, z]; }
      }
      if (top) build(g, kind, at[0], at[1]);
      this.camped++;
    }
    if (!g.locked('warehouse') && !few && g.money > 2500 && have('warehouse') < (g.siege > 14 ? 3 : 1)) this.place('warehouse', hx - 6, hz - 3, 16);
  }

  private expand() {
    const g = this.g, r = 6 + (this.step % 6 >> 1) * 5, side = this.step % 2 ? 1 : -1;
    const z = hz + 2 + side * r;
    this.step++;
    build(g, 'road', hx + 2, hz + 2, hx + 2, z);
    build(g, 'road', hx - 14, z, hx + 14, z);
    build(g, 'zoneHome', hx - 14, z - 2, hx - 2, z + 2);
    build(g, 'zoneShop', hx - 1, z - 2, hx + 4, z + 2);
    build(g, 'zoneWork', hx + 5, z - 2, hx + 14, z + 2);
  }

  /** Landmarks want avenues, so the main streets are widened one at a time. */
  private widen() {
    const g = this.g, rows = [2, -4, 8, -9, 13, -14, 18];
    const dz = rows.find((r) => { for (let x = hx - 14; x <= hx + 14; x++) if (g.road[(hz + r) * N + x] === 1) return true; return false; });
    if (dz === undefined) return;
    for (let x = hx - 14; x <= hx + 14; x++) if (g.road[(hz + dz) * N + x] === 1) build(g, 'avenue', x, hz + dz);
  }

  private place(tool: Tool, x: number, z: number, reach: number): boolean {
    for (let d = 0; d < reach; d++)
      for (let dx = -d; dx <= d; dx++)
        for (let dz = -d; dz <= d; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== d) continue;
          const p = this.g.plan(tool, x + dx, z + dz, x + dx, z + dz);
          if (p.tiles.every((t) => t.ok) && !this.g.apply(p)) return true;
        }
    return false;
  }

  /** Any trail with few towers on it gets more, such as one from fresh blight or an announced second prong. */
  private guardFlank() {
    const g = this.g, enough = Math.min(12, 2 + Math.floor(g.siege / 3));
    for (const route of g.routes()) {
      const i = route[Math.max(0, route.length - 8)], x = i % N, z = Math.floor(i / N);
      const near = g.structs.filter((s) => s && s.kind in { gun: 1, arc: 1, mortar: 1 } && Math.hypot(s.x - x, s.z - z) < 9).length;
      for (let k = near; k < (this.full ? 5 : enough) && g.money > 1200; k++) if (!this.place(g.locked('mortar') ? 'gun' : (['gun', 'arc', 'mortar'] as const)[k % 3], x, z, 9)) break;
    }
  }

  /** Puts a tower where the horde will arrive, on whichever trail is covered least. */
  private guardRoute(tool: Tool): boolean {
    const g = this.g, ends = g.routes().map((r) => r[Math.max(0, r.length - 6)]);
    const cover = (i: number) => g.structs.reduce((n, s) => n + (s && s.kind in { gun: 1, arc: 1, mortar: 1 } && Math.hypot(s.x - (i % N), s.z - Math.floor(i / N)) < 9 ? s.level : 0), 0);
    const i = ends.reduce((a, b) => (cover(b) < cover(a) ? b : a));
    return this.place(tool, i % N, Math.floor(i / N), 14);
  }

  private ring() {
    const g = this.g, r = 19;
    // Stone goes where it does most good: over the walls on the horde's side, while towers have enough.
    if (g.stone > 330 && g.money > 3000 && !g.locked('stonewall')) { build(g, 'stonewall', hx - 2, hz - r, hx + r, hz - r); if (g.stone > 330) build(g, 'stonewall', hx + r, hz - r, hx + r, hz + 6); }
    build(g, 'wall', hx - r, hz - r, hx + r, hz - r);
    build(g, 'wall', hx + r, hz - r, hx + r, hz + r);
    build(g, 'wall', hx + r, hz + r, hx - r, hz + r);
    build(g, 'wall', hx - r, hz + r, hx - r, hz - r);
  }
}

export function play(
  seed: number, sieges: number, opts: Style, log?: (s: string) => void,
) {
  const g = new Sim(seed), bot = new Bot(g, opts);
  // JITTER=<n> plays the same map with a little more money, which soon changes how everything falls out.
  g.money += Number(process.env.JITTER ?? 0) * 40;
  let seen = 0, day = -1, second = 0, walls = 0;
  const fell: Record<string, number> = {};
  while (!g.over && !g.won && g.siege < sieges && g.time < 40000) {
    g.tick();
    for (const e of g.events) {
      if (e.k === 'lost' && (e.kind === 'wall' || e.kind === 'gate')) walls++;
      // A lost site is no reason to put towers out there.
      else if (e.k === 'lost') { if (!(e.kind in SITES)) bot.breaches.push([e.x, e.z]); fell[e.kind] = (fell[e.kind] ?? 0) + 1; }
      if (opts.weak && e.k === 'msg' && e.tone === 'bad') log?.(`   ! ${e.text}`);
    }
    g.events.length = 0;
    if (g.attacking && opts.defend && !opts.weak && Math.floor(g.time) !== second) {
      second = Math.floor(g.time);
      bot.fight();
    }
    const d = Math.floor(g.time / DAY);
    if (d !== day && !g.attacking && g.siege === seen) {
      day = d;
      if (!opts.weak || d % 3 === 0) bot.day();
    }
    if (g.siege !== seen) {
      seen = g.siege;
      const r = g.report!;
      const kept = (k: string) => g.structs.filter((s) => s?.kind === k).map((s) => s!), shops = kept('shop'), towers = [...kept('gun'), ...kept('arc'), ...kept('mortar')];
      const mean = (n: number[]) => (n.reduce((a, b) => a + b, 0) / Math.max(1, n.length)).toFixed(2);
      log?.(
        `s${r.n} ${r.name} day${d} sent ${r.sent} left ${r.left} lost ${r.lost - walls}+${walls} (${Object.entries(fell).map(([k, n]) => `${k} ${n}`).join(' ')}) walled ${Math.round(r.wallShare * 100)}% breeds ${[r.after.climb, r.after.shell, r.after.run, r.after.ground].map((n) => Math.round(n * 100)).join('/')} dmg ${[r.damage.gun, r.damage.arc, r.damage.mortar].map((n) => Math.round(n / 1000)).join('/')} flow ${g.traffic.flow.toFixed(2)} dry ${Math.round(g.dry)}s tech ${g.techs.size}${r.heart ? ` HEARTS ${g.hive.hearts}` : ''}${r.pay ? ` pay ${r.pay}` : ''}${r.relief ? ' RELIEF' : ''} dark ${g.dark} cut ${g.cutOff} services ${['park', 'fire', 'clinic', 'school', 'market'].map((k) => g.structs.filter((s) => s?.kind === k).length).join('/')} def ${['watch', 'battery', 'barracks'].map((k) => g.structs.filter((s) => s?.kind === k).length).join('/')} refits ${g.structs.filter((s) => s?.form).length} camp ${[...g.camps].join()} sites ${['farm', 'mine', 'foundry'].map((k) => g.structs.filter((s) => s?.kind === k).length).join('/')} forge ${g.forge.toFixed(1)} homes ${[1, 2, 3, 4].map((l) => g.structs.filter((s) => s?.kind === 'home' && s.level === l).length).join('/')}` +
          ` | $${Math.round(g.money)} +${Math.round(g.income)} pop ${g.people} power ${g.supply}/${Math.round(g.demandPower)} waste ${Math.round(g.wasteTotal)} timber ${Math.floor(g.timber)}+${g.haul.timber.toFixed(1)} stone ${Math.floor(g.stone)}+${g.haul.stone.toFixed(1)} of ${g.room} towers ${towers.length}x${mean(towers.map((s) => s.level))} top ${[...kept('home'), ...shops, ...kept('work')].filter((s) => s.level === 4).length} trade ${mean(shops.map((s) => g.trade(s)))}${g.siege > 30 && !g.hive.open ? ` | ${g.marchProblem() || 'ready to march'}, techs ${[...g.techs].join(' ')}, own ${[...g.owners].join('')}` : ''}`,
      );
      walls = 0;
      for (const k in fell) delete fell[k];
    }
  }
  log?.(g.won ? `won after ${g.siege}, ${(g.time / 3600).toFixed(1)} hours` : g.over ? `fell in siege ${g.siege + 1}` : `alive after ${g.siege}`);
  return g;
}
