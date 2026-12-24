import { N, TILES } from './config';

export const UNREACHED = 0x3fffffff;
const BUCKETS = 2048;
export const DX = [1, -1, 0, 0, 1, 1, -1, -1];
export const DZ = [0, 0, 1, -1, 1, -1, 1, -1];

/**
 * One shared map of "which way next" for the whole horde. It is worked out backwards from the
 * things the hive wants, so 4,000 creatures cost the same to steer as one.
 */
export class FlowField {
  dist = new Int32Array(TILES);
  /** Index of the next tile to step to, or -1 on a target or unreachable tile. */
  next = new Int32Array(TILES);
  private buckets: number[][] = Array.from({ length: BUCKETS }, () => []);

  /** `enter[i]` is the cost to step onto tile i (0 = impassable). `goals` maps tile to starting cost. */
  build(enter: Uint16Array, solid: Uint8Array, goals: Map<number, number>, diagonals = true) {
    const ways = diagonals ? 8 : 4;
    const { dist, next, buckets } = this;
    dist.fill(UNREACHED);
    next.fill(-1);
    for (const b of buckets) b.length = 0;
    let pending = 0;
    for (const [i, c] of goals) {
      dist[i] = c;
      buckets[c % BUCKETS].push(i);
      pending++;
    }
    for (let d = 0; pending > 0; d++) {
      const b = buckets[d % BUCKETS];
      for (let k = 0; k < b.length; k++) {
        const i = b[k];
        pending--;
        if (dist[i] !== d) continue;
        const x = i % N, z = (i / N) | 0;
        const step = enter[i];
        for (let n = 0; n < ways; n++) {
          const nx = x + DX[n], nz = z + DZ[n];
          if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
          const j = nz * N + nx;
          if (enter[j] === 0) continue;
          if (n > 3) {
            // No squeezing diagonally between two solid tiles, or past a cliff.
            const a = z * N + nx, c = nz * N + x;
            if (enter[a] === 0 || enter[c] === 0 || solid[a] || solid[c]) continue;
          }
          const nd = d + (n > 3 ? Math.round(step * 1.414) : step);
          if (nd < dist[j]) {
            dist[j] = nd;
            next[j] = i;
            buckets[nd % BUCKETS].push(j);
            pending++;
          }
        }
      }
      b.length = 0;
    }
  }

  /** Follows the field from a tile to its target. */
  trace(from: number): number[] {
    const out = [from];
    for (let i = this.next[from]; i >= 0 && out.length < 600; i = this.next[i]) out.push(i);
    return out;
  }
}
