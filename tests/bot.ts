import { Breed, DAY, DT, HIVE_SECTOR, HOME_SECTOR, N, SECTORS, TECHS, sectorCentre } from '../src/sim/config';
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

/** A plain, sensible player: grows a grid town, keeps the lights on, and spends the rest on defence. */
export class Bot {
  private step = 0;
  private towers = 0;
  /** From here on the money goes to the march, unless there is plenty. */
  private get saving() { return this.g.siege >= 31 && !this.g.hive.open && this.g.money < 25000; }
  constructor(private g: Sim, private opts: { defend: boolean; walls: boolean }) {}

  day() {
    const g = this.g;
    if (g.hive.open) this.attackHeart();
    if (g.rebuildCost && this.opts.defend) g.rebuild();
    this.relink();
    if (g.supply < g.demandPower + 6) this.place(g.money > 2600 ? 'coal' : 'turbine', hx - 14, hz + 10, 40);
    // A tower whose street has been cut off gets a turbine of its own.
    const dark = g.structs.find((s) => s && s.kind in { gun: 1, arc: 1, mortar: 1 } && s.power <= 0);
    if (dark && g.money > 400) this.place('turbine', dark.x, dark.z, 5);
    // Lights before guns: a dark city earns nothing.
    if (g.supply < g.demandPower && g.siege > 5 && g.money < 3000) return;
    const siegeSoon = (g.nextSiege - g.time) / DAY < 3;
    if (this.opts.defend) {
      const goal = Math.min(80, 3 + Math.floor(g.siege * 2.4));
      while (!this.saving && this.towers < goal && g.money > 900) {
        const want: Tool = this.towers % 3 === 1 ? 'mortar' : this.towers % 3 === 2 ? 'arc' : 'gun', tool = g.locked(want) ? 'gun' : want;
        if (!this.guardRoute(tool, this.towers) && !this.place(tool, hx + 3, hz, 20)) break;
        this.towers++;
      }
      this.guardFlank();
      this.invest();
      if (this.opts.walls && siegeSoon && g.money > 1500) this.ring();
    }
    if (g.money > 900 && !siegeSoon && !this.saving) this.expand();
  }

  /** Joins one stretch of road that has buildings on it but no way to the city hall. */
  private relink() {
    const g = this.g, hall = g.net[g.roadNear(hx - 1, hz - 1, 3)];
    if (g.money < 300) return;
    const lone = g.structs.find((s) => s && s.net >= 0 && s.net !== hall && (isZoned(s.kind) || s.kind in { gun: 1, arc: 1, mortar: 1 })
      && Math.max(Math.abs(s.x - hx), Math.abs(s.z - hz)) < 24);
    if (!lone) return;
    // Cheapest way over open ground, through zoned buildings if it must.
    const start = g.roadNear(lone.x, lone.z), cost = new Map([[start, 0]]), from = new Map<number, number>(), open = new Set([start]);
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
    const worth = (i: number) => g.crowd[(g.cz[i] | 0) * N + (g.cx[i] | 0)] + (g.breed[i] === Breed.Breaker ? 100 : 0);
    const best = [...Array(g.count).keys()].filter((i) => Math.hypot(g.cx[i] - hx, g.cz[i] - hz) < 40).sort((a, b) => worth(b) - worth(a));
    for (const i of best.slice(0, 5)) if (g.focusAt(g.cx[i], g.cz[i]) === null) return;
  }

  /** Research first, then better towers, then the push on the hive. */
  private invest() {
    const g = this.g, spare = () => g.money - 1500;
    if (g.marchProblem().startsWith('Research')) g.research('expedition');
    if (this.saving && !g.marchProblem().startsWith('Research')) {
      if (g.claims) for (const s of [HIVE_SECTOR + SECTORS, HIVE_SECTOR - 1]) if (!g.claim(s)) break;
    }
    for (const t of TECHS) if (!this.saving && t.cost < spare()) g.research(t.id);
    // Even out the levels, cheapest first, with power to spare.
    const towers = g.structs.filter((s) => s && s.kind in { gun: 1, arc: 1, mortar: 1 }).map((s) => s!).sort((a, b) => a.level - b.level);
    for (const s of towers) if (g.supply > g.demandPower + 8 && g.towerCost(s) < spare() - (this.saving ? 12000 : 0)) g.improve(s);
    if (!g.locked('depot') && !g.structs.some((s) => s?.kind === 'depot') && spare() > 800) this.place('depot', hx + 6, hz - 2, 16);
    if (g.claims && spare() > 3000) for (const s of [HIVE_SECTOR + SECTORS, HIVE_SECTOR - 1]) if (!g.claim(s)) break;
    if (!g.marchProblem()) g.march();
    if (g.traffic.flow < 0.85 && spare() > (g.traffic.flow < 0.7 ? 500 : 2000)) {
      const w = g.traffic.worst(g)!;
      for (let x = hx - 14; x <= hx + 14; x++) if (g.road[w.z * N + x] === 1) build(g, 'avenue', x, w.z);
      for (let z = hz - 14; z <= hz + 18; z++) if (g.road[z * N + hx + 2] === 1) build(g, 'avenue', hx + 2, z);
    }
  }

  private roadIn = false;
  /** Runs an avenue along the hive's own path back to its nest, then brings mortars and guns up to the heart. */
  private attackHeart() {
    const g = this.g, [mx, mz] = sectorCentre(HIVE_SECTOR), path = g.ground.trace(mz * N + mx);
    const far = (i: number) => Math.hypot((i % N) + 0.5 - mx, Math.floor(i / N) + 0.5 - mz);
    if (!this.roadIn) {
      for (const i of path) if (far(i) > 9) build(g, 'road', i % N, Math.floor(i / N));
      this.roadIn = true;
      return;
    }
    if (g.supply < g.demandPower + 25) this.place('coal', hx - 14, hz + 10, 40);
    const front = path.filter((i) => far(i) > 14 && far(i) < 19), at = front[front.length >> 1] ?? path[18];
    const near = g.structs.filter((s) => s && s.kind in { gun: 1, arc: 1, mortar: 1 } && Math.hypot(s.x - mx, s.z - mz) < 21).length;
    if (!g.structs.some((s) => s?.kind === 'depot' && Math.hypot(s.x - mx, s.z - mz) < 30)) this.place('depot', at % N, Math.floor(at / N), 10);
    for (let k = near; k < 40 && g.money > 2500; k++) if (!this.place(k % 3 ? 'mortar' : 'arc', at % N, Math.floor(at / N), 9)) break;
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

  /** A second prong was announced: put a few towers where it will arrive. */
  private guardFlank() {
    const g = this.g;
    if (g.omen?.id !== 'prongs') return;
    const route = g.routes().at(-1)!, i = route[Math.max(0, route.length - 8)], x = i % N, z = Math.floor(i / N);
    const near = g.structs.filter((s) => s && s.kind in { gun: 1, arc: 1, mortar: 1 } && Math.hypot(s.x - x, s.z - z) < 7).length;
    for (let k = near; k < 6 && g.money > 2000; k++) if (!this.place(k % 2 ? 'arc' : 'gun', x, z, 8)) break;
  }

  private guardRoute(tool: Tool, n: number): boolean {
    const routes = this.g.routes(), route = routes[n % routes.length];
    const i = route[Math.max(0, route.length - 6)];
    return this.place(tool, i % N, Math.floor(i / N), 14);
  }

  private ring() {
    const g = this.g, r = 19;
    build(g, 'wall', hx - r, hz - r, hx + r, hz - r);
    build(g, 'wall', hx + r, hz - r, hx + r, hz + r);
    build(g, 'wall', hx + r, hz + r, hx - r, hz + r);
    build(g, 'wall', hx - r, hz + r, hx - r, hz - r);
  }
}

export function play(
  seed: number, sieges: number, opts: { defend: boolean; walls: boolean }, log?: (s: string) => void,
) {
  const g = new Sim(seed), bot = new Bot(g, opts);
  let seen = 0, day = -1, second = 0, walls = 0;
  while (!g.over && !g.won && g.siege < sieges && g.time < 40000) {
    g.tick();
    for (const e of g.events) if (e.k === 'lost' && (e.kind === 'wall' || e.kind === 'gate')) walls++;
    g.events.length = 0;
    if (g.attacking && opts.defend && Math.floor(g.time) !== second) {
      second = Math.floor(g.time);
      bot.fight();
    }
    const d = Math.floor(g.time / DAY);
    if (d !== day && !g.attacking && g.siege === seen) {
      day = d;
      bot.day();
    }
    if (g.siege !== seen) {
      seen = g.siege;
      const r = g.report!;
      log?.(
        `s${r.n} ${r.name} day${d} sent ${r.sent} left ${r.left} lost ${r.lost - walls}+${walls} walled ${Math.round(r.wallShare * 100)}% breeds ${[r.after.climb, r.after.shell, r.after.run, r.after.ground].map((n) => Math.round(n * 100)).join('/')} dmg ${[r.damage.gun, r.damage.arc, r.damage.mortar].map((n) => Math.round(n / 1000)).join('/')} flow ${g.traffic.flow.toFixed(2)} dry ${Math.round(g.dry)}s tech ${g.techs.size}${r.heart ? ` HEARTS ${g.hive.hearts}` : ''}${r.pay ? ` pay ${r.pay}` : ''}${r.relief ? ' RELIEF' : ''} dark ${g.dark} cut ${g.cutOff}` +
          ` | $${Math.round(g.money)} +${Math.round(g.income)} pop ${g.people} power ${g.supply}/${Math.round(g.demandPower)} waste ${Math.round(g.wasteTotal)}`,
      );
      walls = 0;
    }
  }
  log?.(g.won ? `won after ${g.siege}, ${(g.time / 3600).toFixed(1)} hours` : g.over ? `fell in siege ${g.siege + 1}` : `alive after ${g.siege}`);
  return g;
}
