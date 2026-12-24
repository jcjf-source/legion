import { KINDS, N, ROAD_CAPACITY, SHOP_JOBS, TILES, WORK_JOBS } from './config';
import { FlowField, UNREACHED } from './flow';
import type { Sim, Struct } from './sim';

/** Travel time on a tile compared with an empty road, from how full it is. */
const delay = (full: number) => 1 + Math.min(5, Math.max(0, full - 0.7) * 2);

/**
 * Who is on the roads. Homes send people to the nearest work and shops, industry sends goods to shops,
 * and depots send ammunition to towers. They all share the same tiles, so any of them can hold up the rest.
 */
export class Traffic {
  load = new Float32Array(TILES);
  toWork = new FlowField();
  toShop = new FlowField();
  toDepot = new FlowField();
  /** 1 when everyone travels freely, falling towards 0.2 in gridlock. */
  flow = 1;
  private fresh = new Float32Array(TILES);
  private enter = new Uint16Array(TILES);
  private none = new Uint8Array(TILES);

  fullness(i: number, road: number) { return this.load[i] / ROAD_CAPACITY[road]; }

  update(sim: Sim, instant = false) {
    const { enter, fresh, load } = this;
    for (let i = 0; i < TILES; i++) {
      const r = sim.road[i];
      // Nobody drives through the horde, so creatures on a road cut whatever lies beyond.
      enter[i] = !r || (sim.count > 0 && sim.crowd[i] > 0) ? 0 : Math.round(10 * delay(load[i] / ROAD_CAPACITY[r]));
    }
    const work = new Map<number, number>(), shop = new Map<number, number>(), depot = new Map<number, number>();
    const doors = new Map<number, number>();
    for (const s of sim.structs) {
      if (!s || s.kind === 'wall' || s.kind === 'gate') continue;
      const d = sim.roadNear(s.x, s.z, s.size);
      if (d < 0) continue;
      doors.set(s.id, d);
      if (s.kind === 'work') work.set(d, 0);
      else if (s.kind === 'shop') shop.set(d, 0);
      else if (KINDS[s.kind].stores && s.power > 0) depot.set(d, 0);
    }
    this.toWork.build(enter, this.none, work, false);
    this.toShop.build(enter, this.none, shop, false);
    this.toDepot.build(enter, this.none, depot, false);

    fresh.fill(0);
    let trips = 0, time = 0;
    const send = (from: number, field: FlowField, n: number) => {
      if (field.dist[from] >= UNREACHED || n <= 0) return;
      let slow = 0, steps = 0;
      for (let i = from; i >= 0; i = field.next[i]) {
        fresh[i] += n;
        slow += delay(load[i] / ROAD_CAPACITY[sim.road[i] || 1]);
        steps++;
      }
      trips += n;
      time += (n * slow) / steps;
    };
    const civil = sim.attacking && sim.policies.curfew ? 0 : 1;
    for (const s of sim.structs) {
      const d = s ? doors.get(s.id) : undefined;
      if (!s || d === undefined) continue;
      if (s.kind === 'home') {
        const n = sim.residents(s) * civil;
        send(d, this.toWork, n * 0.55);
        send(d, this.toShop, n * 0.45);
      } else if (s.kind === 'work') send(d, this.toShop, WORK_JOBS[s.level] * 0.6 * civil);
      else if (s.kind === 'shop') fresh[d] += SHOP_JOBS[s.level] * 0.3 * civil;
      else if (sim.usesAmmo(s) && s.ammo < 0.95) send(d, this.toDepot, 4);
    }
    // Drivers change their habits gradually, which also stops two equal routes flickering.
    const k = instant ? 1 : 0.35;
    for (let i = 0; i < TILES; i++) load[i] = sim.road[i] ? load[i] + (fresh[i] - load[i]) * k : 0;
    this.flow = trips ? Math.max(0.2, trips / time) : 1;
  }

  /** How quickly ammunition reaches a tower: 1 beside a depot, 0 when cut off. */
  supplyRate(sim: Sim, s: Struct): number {
    const d = sim.roadNear(s.x, s.z, s.size);
    if (d < 0 || this.toDepot.dist[d] >= UNREACHED) return 0;
    return 1 / (1 + this.toDepot.dist[d] / 450);
  }

  /** Worst tile, for telling the player where the jam is. */
  worst(sim: Sim): { x: number; z: number; full: number } | null {
    let best = 0, at = -1;
    for (let i = 0; i < TILES; i++) {
      if (!sim.road[i]) continue;
      const f = this.fullness(i, sim.road[i]);
      if (f > best) { best = f; at = i; }
    }
    return at < 0 ? null : { x: at % N, z: Math.floor(at / N), full: best };
  }
}

