import { DAY, DT, HIVE_SECTOR, HOME_SECTOR, N, Owner, SECTORS, TECHS, sectorCentre } from '../src/sim/config';
import { Sim, type Tool } from '../src/sim/sim';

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
  constructor(private g: Sim, private opts: { defend: boolean; walls: boolean }) {}

  day() {
    const g = this.g;
    if (g.rebuildCost && this.opts.defend) g.rebuild();
    if (g.supply < g.demandPower + 6) this.place(g.money > 2600 ? 'coal' : 'turbine', hx - 14, hz + 10, 40);
    const siegeSoon = (g.nextSiege - g.time) / DAY < 3;
    if (this.opts.defend) {
      const goal = Math.min(26, 2 + g.siege * 3);
      while (this.towers < goal && g.siege < 8 && g.money > 900) {
        const tool: Tool = this.towers % 3 === 1 ? 'mortar' : this.towers % 3 === 2 ? 'arc' : 'gun';
        if (!this.guardRoute(tool)) break;
        this.towers++;
      }
      this.invest();
      if (this.opts.walls && siegeSoon && g.money > 1500) this.ring();
    }
    if (g.money > 900 && !siegeSoon) this.expand();
  }

  /** Research first, then better towers, then the push on the hive. */
  private invest() {
    const g = this.g, spare = () => g.money - 1500;
    for (const t of TECHS) if (t.cost < spare() && (g.siege < 7 || t.id === 'expedition')) g.research(t.id);
    const saving = g.siege >= 7;
    if (!saving) for (const s of g.structs) if (s && s.kind in { gun: 1, arc: 1, mortar: 1 } && g.supply > g.demandPower + 6 && g.towerCost(s) < spare()) g.improve(s);
    if (spare() > 3000 && g.siege >= 3 && g.owners[HIVE_SECTOR + SECTORS] !== Owner.City) {
      g.claim(HOME_SECTOR + 1);
    }
    if (g.traffic.flow < 0.85 && spare() > 2000) {
      const w = g.traffic.worst(g)!;
      for (let x = hx - 14; x <= hx + 14; x++) if (g.road[w.z * N + x]) build(g, 'avenue', x, w.z);
      for (let z = hz - 14; z <= hz + 18; z++) if (g.road[z * N + hx + 2]) build(g, 'avenue', hx + 2, z);
    }
    if (g.siege >= 6 && spare() > 8000) g.strike();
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

  private guardRoute(tool: Tool): boolean {
    const route = this.g.routes()[0];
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
  let seen = 0, day = -1;
  while (!g.over && !g.won && g.siege < sieges && g.time < 6000) {
    g.tick();
    g.events.length = 0;
    const d = Math.floor(g.time / DAY);
    if (d !== day && !g.attacking && g.siege === seen) {
      day = d;
      bot.day();
    }
    if (g.siege !== seen) {
      seen = g.siege;
      const r = g.report!;
      log?.(
        `s${r.n} day${d} sent ${r.sent} lost ${r.lost} walled ${Math.round(r.wallShare * 100)}% breeds ${[r.after.climb, r.after.shell, r.after.run].map((n) => Math.round(n * 100)).join('/')} dmg ${[r.damage.gun, r.damage.arc, r.damage.mortar].map((n) => Math.round(n / 1000)).join('/')} flow ${g.traffic.flow.toFixed(2)} dry ${Math.round(g.dry)}s tech ${g.techs.size}${r.strike ? ' STRIKE' : ''}` +
          ` | $${Math.round(g.money)} +${Math.round(g.income)} pop ${g.people} power ${g.supply}/${Math.round(g.demandPower)} waste ${Math.round(g.wasteTotal)}`,
      );
    }
  }
  log?.(g.won ? `won after ${g.siege}` : g.over ? `fell in siege ${g.siege + 1}` : `alive after ${g.siege}`);
  return g;
}
