import { HIVE_SECTOR, HOME_SECTOR, N, SECTORS, T, TILES, idx, inside, sectorCentre } from './config';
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

/** Builds the map for a seed. Every sector centre is guaranteed to have a walkable lane to the home town. */
export function makeTerrain(seed: number): Uint8Array {
  const t = new Uint8Array(TILES);
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const hills = fbm(x / 17, z / 17, seed);
      const woods = fbm(x / 11, z / 11, seed + 101);
      let k = T.Grass;
      if (hills > 0.66) k = T.Mountain;
      else if (woods > 0.57) k = T.Forest;
      if (Math.abs(x + 0.5 - riverX(z, seed)) < 2 + noise(z / 9, 3, seed) * 1.6) k = T.Water;
      t[idx(x, z)] = k;
    }
  }

  const [hx, hz] = sectorCentre(HOME_SECTOR);
  for (let s = 0; s < SECTORS * SECTORS; s++) {
    const [cx, cz] = sectorCentre(s);
    clear(t, cx, cz, s === HOME_SECTOR ? 13 : 7);
    // A wobbly lane towards home: rock becomes grass, river becomes a ford.
    const steps = Math.ceil(Math.hypot(cx - hx, cz - hz) * 2);
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      const bend = Math.sin(k * Math.PI) * (noise(k * 4, s, seed + 5) - 0.5) * 14;
      const len = Math.hypot(hx - cx, hz - cz) || 1;
      const x = Math.floor(cx + (hx - cx) * k - ((hz - cz) / len) * bend);
      const z = Math.floor(cz + (hz - cz) * k + ((hx - cx) / len) * bend);
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!inside(x + dx, z + dz)) continue;
          const j = idx(x + dx, z + dz);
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
