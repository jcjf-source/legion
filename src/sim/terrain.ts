import { FIRST_SECTORS, HIVE_SECTOR, HOME_SECTOR, N, RIM, SECTOR, SECTORS, SECTOR_DEFS, T, TILES, idx, inside, isOuter, sectorAt, sectorCentre } from './config';
import { hash01 } from './rng';

function noise(x: number, z: number, seed: number): number {
  const xi = Math.floor(x), zi = Math.floor(z);
  const fx = x - xi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const h = (a: number, b: number) => hash01(Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ seed);
  const top = h(xi, zi) * (1 - u) + h(xi + 1, zi) * u;
  const bottom = h(xi, zi + 1) * (1 - u) + h(xi + 1, zi + 1) * u;
  return top * (1 - v) + bottom * v;
}

function fbm(x: number, z: number, seed: number): number {
  return noise(x, z, seed) * 0.6 + noise(x * 2.1, z * 2.1, seed + 7) * 0.28 + noise(x * 4.3, z * 4.3, seed + 13) * 0.12;
}

const riverX = (z: number, seed: number) =>
  103 + Math.sin(z * 0.055 + (seed % 7)) * 5 + Math.sin(z * 0.13) * 1.8;

/** Distance from the corner of the first, smaller map, so that towns begun on it keep the land they know. */
const EDGE = RIM * SECTOR;

/** Builds the map for a seed. Every sector centre is guaranteed to have a walkable lane to the home town. */
export function makeTerrain(seed: number): Uint8Array {
  const t = new Uint8Array(TILES);
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const u = x - EDGE, v = z - EDGE, s = sectorAt(x, z), { perk } = SECTOR_DEFS[s];
      // Deep in the wild sectors the ground runs to one thing. Their edges blend in with the land around.
      const [cx, cz] = sectorCentre(s), deep = isOuter(s) ? Math.max(0, 1 - Math.hypot(x - cx, z - cz) / 26) : 0;
      const hills = fbm(u / 17, v / 17, seed) + (perk === 'rock' ? deep * 0.16 : 0);
      const woods = fbm(u / 11, v / 11, seed + 101) + (perk === 'wood' ? deep * 0.3 : 0);
      let k = T.Grass;
      if (hills > 0.66) k = T.Mountain;
      else if (woods > 0.57) k = T.Forest;
      if (Math.abs(u + 0.5 - riverX(v, seed)) < 2 + noise(v / 9, 3, seed) * 1.6) k = T.Water;
      t[idx(x, z)] = k;
    }
  }

  const sectors = [...Array(SECTORS * SECTORS).keys()];
  // The middle of the map first, exactly as it always was, then the ring around it.
  for (const s of [...sectors.filter((o) => !isOuter(o)), ...sectors.filter(isOuter)]) {
    const [cx, cz] = sectorCentre(s), sx = s % SECTORS, sz = Math.floor(s / SECTORS), outer = isOuter(s);
    clear(t, cx, cz, s === HOME_SECTOR ? 13 : 7);
    // A wobbly lane towards home, or to the nearest sector that has one: rock becomes grass, river becomes a ford.
    const inward = (n: number) => Math.min(SECTORS - 1 - RIM, Math.max(RIM, n));
    const [hx, hz] = sectorCentre(outer ? inward(sz) * SECTORS + inward(sx) : HOME_SECTOR), way = outer ? 100 + s : (sz - RIM) * FIRST_SECTORS + sx - RIM;
    const steps = Math.ceil(Math.hypot(cx - hx, cz - hz) * 2);
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      const bend = Math.sin(k * Math.PI) * (noise(k * 4, way, seed + 5) - 0.5) * 14;
      const len = Math.hypot(hx - cx, hz - cz) || 1;
      const x = Math.floor(cx + (hx - cx) * k - ((hz - cz) / len) * bend);
      const z = Math.floor(cz + (hz - cz) * k + ((hx - cx) / len) * bend);
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!inside(x + dx, z + dz)) continue;
          const j = idx(x + dx, z + dz);
          if (outer && !isOuter(sectorAt(x + dx, z + dz)) && t[j] === T.Forest) continue;
          if (t[j] === T.Mountain || (t[j] === T.Forest && dx === 0)) t[j] = T.Grass;
          else if (t[j] === T.Water) t[j] = T.Ford;
        }
    }
  }
  const [nx, nz] = sectorCentre(HIVE_SECTOR);
  clear(t, nx, nz, 9);
  return t;
}

function clear(t: Uint8Array, cx: number, cz: number, r: number) {
  for (let z = -r; z <= r; z++)
    for (let x = -r; x <= r; x++) {
      if (x * x + z * z > r * r || !inside(cx + x, cz + z)) continue;
      const j = idx(cx + x, cz + z);
      if (t[j] !== T.Water) t[j] = T.Grass;
    }
}
