import { LORRIES, CHARTER, CUT_OFF_DELAY, KINDS, LANDMARK, N, ROAD_CAPACITY, SHOP_DETOUR, SHOP_JOBS, TILES, TRADE, WORK_JOBS } from './config';
import { DX, DZ, FlowField, UNREACHED } from './flow';
import { isService, isSite, type Sim, type Struct } from './sim';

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
  toStore = new FlowField();
  private hauling = false;
  /** 1 when everyone travels freely, falling towards 0.2 in gridlock. */
  flow = 1;
  /** Homes that cannot reach any work by road, as of the last quiet moment. */
  cutOff = 0;
  /** Shoppers for each job of the lit shops on a road tile, by tile. Kept through sieges, when nobody shops. */
  private shoppers = new Map<number, number>();
  /** Extra walk that a full shop's door is worth, which sends people on to the next one. */
  private queue = new Map<number, number>();
  /** Road tiles within a short walk of a lit shop. */
  private nearShop = new Uint8Array(TILES);
  private wide = 1;
  private fresh = new Float32Array(TILES);
  private enter = new Uint16Array(TILES);
  private none = new Uint8Array(TILES);

  fullness(i: number, road: number) { return this.load[i] / (ROAD_CAPACITY[road] * this.wide); }

  update(sim: Sim, instant = false) {
    const { enter, fresh, load } = this;
    this.wide = sim.charters.has('streets') ? CHARTER.streets : 1;
    for (let i = 0; i < TILES; i++) {
      const r = sim.road[i];
      // Nobody drives through the horde, so creatures on a road cut whatever lies beyond.
      enter[i] = !r || (sim.count > 0 && sim.crowd[i] > 0) ? 0 : Math.round(10 * delay(this.fullness(i, r)));
    }
    const work = new Map<number, number>(), shop = new Map<number, number>(), depot = new Map<number, number>();
    const doors = new Map<number, number>(), jobs = new Map<number, number>();
    const lit = sim.structs.some((s) => s?.kind === 'shop' && s.power > 0);
    for (const s of sim.structs) {
      if (!s || s.kind === 'wall' || s.kind === 'gate') continue;
      const d = sim.roadNear(s.x, s.z, s.size);
      if (d < 0) continue;
      doors.set(s.id, d);
      if (s.kind === 'work') work.set(d, 0);
      else if (s.kind === 'shop') {
        if (lit && s.power <= 0) continue;
        shop.set(d, this.queue.get(d) ?? 0);
        if (lit) jobs.set(d, (jobs.get(d) ?? 0) + SHOP_JOBS[s.level]);
      }
      else if (KINDS[s.kind].stores && s.power > 0) depot.set(d, 0);
    }
    this.toWork.build(enter, this.none, work, false);
    this.toShop.build(enter, this.none, shop, false);
    this.toDepot.build(enter, this.none, depot, false);

    this.hauling = sim.structs.some((s) => s && (isSite(s.kind) || s.kind === 'foundry'));
    if (this.hauling) {
      const store = new Map<number, number>();
      for (const s of sim.structs) if (s && (s.kind === 'hall' || s.kind === 'outpost' || s.kind === 'warehouse') && doors.has(s.id)) store.set(doors.get(s.id)!, 0);
      this.toStore.build(enter, this.none, store, false);
    }

    this.stroll(jobs.keys());

    fresh.fill(0);
    // A horde on the roads cuts them for a while. That is not the city's fault, so it is not counted.
    const quiet = sim.count === 0;
    let trips = 0, time = 0, cutOff = 0;
    const came = new Map<number, number>();
    let shopping = false;
    const strand = (n: number) => { if (quiet) { trips += n; time += n * CUT_OFF_DELAY; } };
    const send = (from: number, field: FlowField, n: number) => {
      if (field.dist[from] >= UNREACHED || n <= 0) return;
      let slow = 0, steps = 0, end = from;
      for (let i = from; i >= 0; i = field.next[i]) {
        fresh[i] += n;
        slow += delay(this.fullness(i, sim.road[i] || 1));
        steps++;
        end = i;
      }
      if (field === this.toShop && shopping) came.set(end, (came.get(end) ?? 0) + n);
      trips += n;
      time += (n * slow) / steps;
    };
    const civil = sim.attacking && sim.policies.curfew ? 0 : 1;
    for (const s of sim.structs) {
      if (!s) continue;
      const d = doors.get(s.id);
      // A town with no work or shops at all yet is young, not cut apart.
      const go = (field: FlowField, any: boolean, n: number) => {
        if (d !== undefined && field.dist[d] < UNREACHED) send(d, field, n);
        else if (any) strand(n);
      };
      if (s.kind === 'home') {
        const n = sim.residents(s) * civil;
        if (d === undefined || this.toWork.dist[d] >= UNREACHED) cutOff++;
        go(this.toWork, work.size > 0, n * 0.55);
        shopping = true;
        go(this.toShop, shop.size > 0, n * 0.45);
        shopping = false;
      } else if (s.kind === 'work') go(this.toShop, shop.size > 0, WORK_JOBS[s.level] * 0.6 * civil);
      else if (d === undefined) continue;
      else if (s.kind === 'shop') fresh[d] += SHOP_JOBS[s.level] * 0.3 * civil;
      else if (isSite(s.kind) && s.power > 0) send(d, this.toStore, LORRIES * sim.siteOf(s));
      else if ((isService(s.kind) || s.kind === 'foundry') && s.power > 0) fresh[d] += 6 * civil;
      else if (sim.usesAmmo(s) && s.ammo < 0.95) send(d, this.toDepot, 4);
    }
    // Drivers change their habits gradually, which also stops two equal routes flickering.
    const k = instant ? 1 : 0.35;
    for (let i = 0; i < TILES; i++) load[i] = sim.road[i] ? load[i] + (fresh[i] - load[i]) * k : 0;
    if (quiet) this.cutOff = cutOff;
    if (quiet && civil) this.serve(jobs, came);
    this.flow = trips ? Math.max(0.2, trips / time) : 1;
  }

  /** Marks every road tile within reach of a lit shop, for homes that want to become landmarks. */
  private stroll(from: Iterable<number>) {
    this.nearShop.fill(0);
    let edge = [...from];
    for (const i of edge) this.nearShop[i] = 1;
    for (let step = 0; step < LANDMARK.shop; step++) {
      const next: number[] = [];
      for (const i of edge) for (let k = 0; k < 4; k++) {
        const x = (i % N) + DX[k], z = ((i / N) | 0) + DZ[k], j = z * N + x;
        if (x < 0 || z < 0 || x >= N || z >= N || !this.enter[j] || this.nearShop[j]) continue;
        this.nearShop[j] = 1;
        next.push(j);
      }
      edge = next;
    }
  }

  /** Counts who came to each shop door, and lengthens or shortens the queue there. */
  private serve(jobs: Map<number, number>, came: Map<number, number>) {
    const shoppers = new Map<number, number>(), queue = new Map<number, number>();
    for (const [d, n] of jobs) {
      const now = (came.get(d) ?? 0) / n, was = this.shoppers.get(d) ?? now, to = was + (now - was) * 0.35;
      shoppers.set(d, to);
      const q = (this.queue.get(d) ?? 0) + Math.max(-3, Math.min(3, (to / TRADE.perJob - 1) * 6));
      queue.set(d, Math.round(Math.max(0, Math.min(SHOP_DETOUR * 10, q))));
    }
    this.shoppers = shoppers;
    this.queue = queue;
  }

  /** What a shop earns for its size: 1 with a full house of shoppers. */
  trade(sim: Sim, s: Struct): number {
    if (s.kind !== 'shop' || s.power <= 0) return 0;
    const n = this.shoppers.get(sim.roadNear(s.x, s.z, s.size)) ?? 0;
    return Math.max(TRADE.least, Math.min(TRADE.most, n / TRADE.perJob));
  }

  /** Whether a road tile is a short walk from a lit shop. */
  shopNear(i: number) { return i >= 0 && this.nearShop[i] > 0; }

  /** How quickly ammunition reaches a tower: 1 beside a depot, 0 when cut off. */
  supplyRate(sim: Sim, s: Struct): number {
    const d = sim.roadNear(s.x, s.z, s.size);
    if (d < 0 || this.toDepot.dist[d] >= UNREACHED) return 0;
    return 1 / (1 + this.toDepot.dist[d] / 450);
  }

  /** How much of a site's work reaches a store: 1 right beside one, less down a long or jammed road, 0 when cut off. */
  haulRate(sim: Sim, s: Struct): number {
    const d = sim.roadNear(s.x, s.z, s.size);
    if (!this.hauling || d < 0 || this.toStore.dist[d] >= UNREACHED) return 0;
    return 1 / (1 + this.toStore.dist[d] / 900);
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

