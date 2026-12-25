import { HIVE_SECTOR, HOME_SECTOR, SECTORS, SECTOR_DEFS, SITES, Soil, T, TILES, idx, inside, sectorCentre, type SiteKind } from './config';
import { hash01 } from './rng';

/** Tiles of the right ground within reach of a 2x2 site whose near corner is at (x, z). `taken` tiles do not count. */
export function* reach(terrain: Uint8Array, soil: Uint8Array, kind: SiteKind, x: number, z: number, taken: (i: number) => boolean): Generator<number> {
  const { ground, radius } = SITES[kind], cx = x + 1, cz = z + 1, r = Math.ceil(radius);
  for (let tz = z - r; tz <= z + 1 + r; tz++)
    for (let tx = x - r; tx <= x + 1 + r; tx++) {
      if (!inside(tx, tz) || Math.hypot(tx + 0.5 - cx, tz + 0.5 - cz) > radius) continue;
      const i = idx(tx, tz);
      if ((ground < Soil.Ore ? terrain[i] : terrain[i] === T.Grass && soil[i]) === ground && !taken(i)) yield i;
    }
}

/** How well a site with this many tiles in reach works: 1 is a full site, and a very good one does better. */
export const siteShare = (kind: SiteKind, tiles: number) => Math.min(SITES[kind].best, tiles / SITES[kind].need);

const NONE = new Uint8Array(TILES);
const share = (t: Uint8Array, kind: SiteKind, x: number, z: number) => {
  let n = 0;
  for (const _ of reach(t, NONE, kind, x, z, () => false)) n++;
  return siteShare(kind, n);
};

/**
 * Random hills and woods do not always reach the home sector, so this adds what is missing: a small patch a short walk
 * from the hall, and a big one further out on the side the horde comes from. Rock is only put on open ground with a way
 * round it, so it cannot close a route. Returns the tiles it changed, which are kept in the save.
 */
export function enrich(terrain: Uint8Array, seed: number, taken: (i: number) => boolean): [number, number][] {
  const changed: [number, number][] = [], [hx, hz] = sectorCentre(HOME_SECTOR);
  const free = (x: number, z: number) => Math.abs(x - hx) < 23 && Math.abs(z - hz) < 23 && (terrain[idx(x, z)] === T.Grass || terrain[idx(x, z)] === T.Forest) && !taken(idx(x, z));
  /** Best site to be had between two distances from the hall. */
  const best = (kind: SiteKind, from: number, to: number) => {
    let top = 0;
    for (let z = hz - 22; z <= hz + 21; z++)
      for (let x = hx - 22; x <= hx + 21; x++) {
        const d = Math.hypot(x + 1 - hx, z + 1 - hz);
        if (d < from || d > to || !free(x, z) || !free(x + 1, z) || !free(x, z + 1) || !free(x + 1, z + 1)) continue;
        top = Math.max(top, share(terrain, kind, x, z));
      }
    return top;
  };
  const add = (kind: SiteKind, near: number, far: number, size: number, salt: number, side: boolean) => {
    const rock = SITES[kind].ground === T.Mountain;
    let at: [number, number] | null = null, score = -1;
    for (let k = 0; k < 400; k++) {
      const a = hash01(seed * 13 + salt * 997 + k) * Math.PI * 2, d = near + hash01(seed * 7 + salt * 131 + k * 3) * (far - near);
      const x = Math.round(hx + Math.cos(a) * d), z = Math.round(hz + Math.sin(a) * d), wide = Math.ceil(size) + (rock ? 2 : 0);
      if (Math.abs(x - hx) + wide > 22 || Math.abs(z - hz) + wide > 22) continue;
      let ok = 0, all = 0;
      for (let dz = -wide; dz <= wide; dz++) for (let dx = -wide; dx <= wide; dx++) if (Math.hypot(dx, dz) <= wide) { all++; if (free(x + dx, z + dz)) ok++; }
      if (rock ? ok < all : ok < all * 0.7) continue;
      // The hive is to the north-east.
      const s = side ? (x - hx) - (z - hz) + 60 : 60 + hash01(k + salt);
      if (s > score) { score = s; at = [x, z]; }
    }
    if (!at) return;
    const wide = Math.ceil(size);
    for (let dz = -wide; dz <= wide; dz++)
      for (let dx = -wide; dx <= wide; dx++) {
        const x = at[0] + dx, z = at[1] + dz;
        if (Math.hypot(dx, dz) > size - hash01(x * 57 + z * 113 + seed) * 0.8 || !free(x, z)) continue;
        const i = idx(x, z);
        if (terrain[i] !== SITES[kind].ground) { terrain[i] = SITES[kind].ground; changed.push([i, terrain[i]]); }
      }
  };
  for (const [kind, small, big] of [['sawmill', 2.6, 4.4], ['quarry', 1.8, 3]] as const) {
    if (best(kind, 14, 19) < 0.45) add(kind, 15.5, 17.5, small, kind === 'quarry' ? 1 : 2, false);
    if (best(kind, 14, 30) < 1.1) add(kind, 17, 25, big, kind === 'quarry' ? 3 : 4, true);
  }
  return changed;
}

/**
 * Lays ore seams and fertile fields on open grass. The home sector gets a poor patch of each a short walk from the hall
 * and a rich one further out, the ore towards the hive. Every other sector has one of each, and three of its speciality.
 * Returns the tiles, which are kept in the save.
 */
export function seams(terrain: Uint8Array, seed: number, taken: (i: number) => boolean, only: (sector: number) => boolean = () => true): [number, number][] {
  const out: [number, number][] = [], used = new Set<number>(), middles: [number, number][] = [];
  const open = (x: number, z: number) => inside(x, z) && terrain[idx(x, z)] === T.Grass && !taken(idx(x, z)) && !used.has(idx(x, z));
  let salt = 0;
  const lay = (sector: number, soil: Soil, near: number, far: number, size: number, side: boolean) => {
    const [cx, cz] = sectorCentre(sector), wide = Math.ceil(size);
    let at: [number, number] | null = null, top = 0;
    salt++;
    if (!only(sector)) return;
    for (let k = 0; k < 300; k++) {
      const a = hash01(seed * 17 + salt * 1009 + k) * Math.PI * 2, d = near + hash01(seed * 5 + salt * 211 + k * 3) * (far - near);
      const x = Math.round(cx + Math.cos(a) * d), z = Math.round(cz + Math.sin(a) * d);
      if (Math.abs(x - cx) + wide > 27 || Math.abs(z - cz) + wide > 27 || middles.some(([mx, mz]) => Math.hypot(mx - x, mz - z) < 9)) continue;
      let ok = 0, all = 0;
      for (let dz = -wide; dz <= wide; dz++) for (let dx = -wide; dx <= wide; dx++) if (Math.hypot(dx, dz) <= size) { all++; if (open(x + dx, z + dz)) ok++; }
      // The hive is to the north-east.
      const s = ok / all + (side ? ((x - cx) - (z - cz)) / 120 : 0) + hash01(k + salt * 31) * 0.05;
      if (s > top) { top = s; at = [x, z]; }
    }
    if (!at) return;
    middles.push(at);
    for (let dz = -wide; dz <= wide; dz++)
      for (let dx = -wide; dx <= wide; dx++) {
        const x = at[0] + dx, z = at[1] + dz;
        if (Math.hypot(dx, dz) > size - hash01(x * 71 + z * 131 + seed) * 0.9 || !open(x, z)) continue;
        used.add(idx(x, z));
        out.push([idx(x, z), soil]);
      }
  };
  // The rich ones need the most room, so they choose first.
  lay(HOME_SECTOR, Soil.Fertile, 17, 24, 4.3, false);
  lay(HOME_SECTOR, Soil.Ore, 18, 24, 3.7, true);
  lay(HOME_SECTOR, Soil.Fertile, 13, 17, 2.9, false);
  lay(HOME_SECTOR, Soil.Ore, 14, 18, 2.4, false);
  for (let s = 0; s < SECTORS * SECTORS; s++) {
    if (s === HOME_SECTOR || s === HIVE_SECTOR) continue;
    const { perk } = SECTOR_DEFS[s];
    for (let k = 0; k < (perk === 'ore' ? 3 : 1); k++) lay(s, Soil.Ore, 8, 22, 3.7, false);
    for (let k = 0; k < (perk === 'farm' ? 3 : 1); k++) lay(s, Soil.Fertile, 8, 22, 4.3, false);
  }
  return out;
}
