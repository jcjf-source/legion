import * as THREE from 'three';
import { hash01 } from '../sim/rng';

const SIZE = 256;

/** What a face is made of. The number is the texture layer, and picks how rough and how metallic it is. */
export const SURFACE = { plaster: 0, brick: 1, concrete: 2, tile: 3, metal: 4, gravel: 5, stone: 6, soil: 7, rock: 8, shell: 9, tarmac: 10, leaf: 11, curtain: 12, wood: 13, facade: 14 } as const;
const LAYERS = 12;

/** Per surface: texture layer, repeats per map tile, bumpiness, roughness, metalness. Read by the building shader. */
export const SURFACE_TABLE: [number, number, number, number, number][] = [
  [0, 1.7, 0.55, 0.86, 0], [1, 1.9, 1.1, 0.82, 0], [2, 1.3, 0.8, 0.78, 0], [3, 2.6, 1.3, 0.6, 0], [4, 2.0, 0.8, 0.42, 0.85],
  [5, 2.2, 1.0, 0.95, 0], [6, 1.25, 1.35, 0.84, 0], [7, 1.2, 1.0, 0.95, 0], [8, 0.8, 1.2, 0.85, 0], [9, 1.6, 1.3, 0.28, 0.1],
  [10, 1.6, 0.7, 0.88, 0], [11, 1.8, 1.1, 0.62, 0], [4, 1.1, 0.35, 0.2, 0.7], [0, 2.4, 0.9, 0.75, 0],
  // Walls whose windows the shader draws. Metalness above 1.5 is how it knows them.
  [2, 1.3, 0.5, 0.6, 2],
];

/** Repeating smooth noise with `cells` bumps across. */
function noise(cells: number, seed: number) {
  const g = new Float32Array(cells * cells);
  for (let i = 0; i < g.length; i++) g[i] = hash01(i * 13 + seed * 7919);
  return (u: number, v: number) => {
    const x = (u - Math.floor(u)) * cells, y = (v - Math.floor(v)) * cells, x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
    const a = fx * fx * (3 - 2 * fx), b = fy * fy * (3 - 2 * fy), x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
    const p = g[y0 * cells + x0], q = g[y0 * cells + x1], r = g[y1 * cells + x0], s = g[y1 * cells + x1];
    return p + (q - p) * a + (r - p) * b + (p - q - r + s) * a * b;
  };
}

/** Repeating cells: distance to the nearest point, to the next nearest, and a number for the cell. */
function cells(n: number, seed: number) {
  // Every cell's point and number are worked out once, not for every pixel around it.
  const px = new Float64Array(n * n), py = new Float64Array(n * n), ids = new Float64Array(n * n);
  for (let k = 0; k < n * n; k++) {
    px[k] = 0.8 * hash01(k * 3 + seed);
    py[k] = 0.8 * hash01(k * 3 + 1 + seed);
    ids[k] = hash01(k + seed * 31);
  }
  return (u: number, v: number): [number, number, number] => {
    const x = (u - Math.floor(u)) * n, y = (v - Math.floor(v)) * n, cx = x | 0, cy = y | 0;
    let a = 9, b = 9, id = 0;
    for (let j = -1; j <= 1; j++) {
      const row = ((cy + j + n) % n) * n;
      for (let i = -1; i <= 1; i++) {
        const k = row + ((cx + i + n) % n), dx = cx + i + 0.1 + px[k] - x, dy = cy + j + 0.1 + py[k] - y, d = Math.sqrt(dx * dx + dy * dy);
        if (d < a) { b = a; a = d; id = ids[k]; } else if (d < b) b = d;
      }
    }
    return [a, b, id];
  };
}

const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 0 in the joint between blocks, 1 on the face. `x` and `y` are positions within one block. */
const joint = (x: number, y: number, jx: number, jy: number) => step(0, jx, Math.min(x, 1 - x)) * step(0, jy, Math.min(y, 1 - y));

/** For each layer: height, shade of colour and extra roughness at a point. */
type Paint = (u: number, v: number) => [number, number, number];

function paints(): Paint[] {
  const n8 = noise(8, 1), n16 = noise(16, 2), n32 = noise(32, 3), n64 = noise(64, 4), n128 = noise(128, 5), n4 = noise(4, 6);
  const soft = (u: number, v: number) => n8(u, v) * 0.5 + n16(u, v) * 0.3 + n32(u, v) * 0.2;
  const grit = (u: number, v: number) => n64(u, v) * 0.55 + n128(u, v) * 0.45;
  const pebbles = cells(22, 5), stones = cells(9, 8), scales = cells(12, 12), leaves = cells(16, 17), crack = cells(5, 21);
  const block = (u: number, v: number, cols: number, rows: number, jx: number, jy: number): [number, number] => {
    const row = Math.floor(v * rows), x = u * cols + (row % 2) * 0.5, c = ((Math.floor(x) % cols) + cols) % cols;
    return [joint(x - Math.floor(x), v * rows - row, jx, jy), hash01(row * 57 + c * 13 + cols)];
  };
  return [
    // Plaster: trowel marks and fine grain
    (u, v) => { const s = soft(u, v), g = grit(u, v); return [s * 0.5 + g * 0.12, 0.86 + s * 0.2 + g * 0.06, s * 0.15]; },
    // Brick
    (u, v) => { const [f, id] = block(u, v, 6, 14, 0.07, 0.14), g = grit(u, v); return [f * 0.5 + g * 0.14 * f + id * 0.08, f * (0.68 + id * 0.34 + g * 0.12) + (1 - f) * 0.92, (1 - f) * 0.15]; },
    // Cast concrete: shutter panels, bolt holes and streaks
    (u, v) => {
      const x = (u * 2) % 1, y = (v * 2) % 1, f = joint(x, y, 0.02, 0.02), hole = step(0.035, 0.05, Math.hypot(Math.min(x, 1 - x) - 0.2, Math.min(y, 1 - y) - 0.2));
      const s = soft(u, v), streak = n32(u, 0.3) * 0.6 + n64(u, v * 0.06) * 0.4;
      return [f * 0.3 * hole + s * 0.1 + grit(u, v) * 0.08, (0.7 + 0.3 * f) * (0.8 + 0.16 * s + 0.16 * streak) * (0.7 + 0.3 * hole), s * 0.2];
    },
    // Roof tiles: rounded, each row lapping over the next
    (u, v) => {
      const rows = 9, cols = 8, row = Math.floor(v * rows), y = v * rows - row, x = (u * cols + (row % 2) * 0.5) % 1, id = hash01(row * 91 + Math.floor(u * cols + (row % 2) * 0.5) % cols);
      const bow = Math.sqrt(Math.max(0, 1 - Math.pow(x * 2 - 1, 2) * 0.9)), lap = (1 - y) * 0.6 * step(0, 0.1, y);
      return [bow * 0.5 + lap, (0.62 + id * 0.32) * (0.6 + 0.4 * step(0, 0.16, y)) * (0.75 + 0.35 * bow) + grit(u, v) * 0.1, n16(u, v) * 0.25];
    },
    // Sheet metal: seams, rivets, scuffs
    (u, v) => {
      const x = (u * 3) % 1, y = (v * 2) % 1, f = joint(x, y, 0.018, 0.012);
      const rx = Math.min(x, 1 - x) - 0.07, ry = ((y * 8) % 1) / 8 - 0.0625, rivet = 1 - step(0.012, 0.024, Math.hypot(rx, ry * 0.66));
      const scuff = soft(u, v), brushed = n128(u * 0.5, v * 0.02);
      return [f * 0.22 + rivet * 0.2 + scuff * 0.06, (0.72 + 0.28 * f) * (0.86 + 0.18 * scuff) + rivet * 0.06, scuff * 0.5 + brushed * 0.12 + (1 - f) * 0.3];
    },
    // Gravel
    (u, v) => { const [a, , id] = pebbles(u, v), h = Math.max(0, 1 - a * 1.3); return [h * 0.7 + grit(u, v) * 0.1, 0.55 + h * 0.4 + id * 0.25, 0]; },
    // Dressed stone: courses of uneven blocks with worn edges
    (u, v) => {
      const row = Math.floor(v * 6), cols = 3 + (row % 2), x = u * cols + hash01(row * 7) , c = Math.floor(x) % cols, id = hash01(row * 31 + c * 5), s = soft(u, v);
      const f = joint(x - Math.floor(x), v * 6 - row, 0.05 + s * 0.05, 0.09 + s * 0.09);
      return [f * 0.6 + s * 0.3 * f + grit(u, v) * 0.12 + id * 0.08, (0.5 + 0.5 * f) * (0.78 + id * 0.24 + s * 0.14), (1 - f) * 0.1];
    },
    // Soil and turf
    (u, v) => { const s = soft(u, v), g = grit(u, v), [a] = pebbles(u, v); return [s * 0.4 + g * 0.45 + Math.max(0, 0.35 - a) * 0.4, 0.62 + g * 0.5 + s * 0.12, 0]; },
    // Rock: ridges, strata and cracks
    (u, v) => {
      const r = (k: number) => 1 - Math.abs(k * 2 - 1), warp = n4(u, v) * 0.12;
      const h = r(n4(u + warp, v)) * 0.4 + r(n8(u, v + warp)) * 0.3 + r(n16(u, v)) * 0.18 + r(n32(u, v)) * 0.12, [a, b] = crack(u + n16(u, v) * 0.05, v + n16(v, u) * 0.05), c = step(0, 0.09, b - a);
      return [h * 1.1 * (0.75 + 0.25 * c) + grit(u, v) * 0.1, (0.55 + h * 0.55) * (0.6 + 0.4 * c), n16(u, v) * 0.2];
    },
    // Hive shell: overlapping scales with a wet shine
    (u, v) => { const [a, b, id] = scales(u, v), f = step(0, 0.16, b - a); return [f * 0.45 + (1 - a) * 0.3 + n64(u, v) * 0.05, 0.5 + 0.4 * f + id * 0.25, n32(u, v) * 0.35]; },
    // Tarmac: fine stones, patched in places
    (u, v) => { const g = grit(u, v), s = soft(u, v), [a, b] = stones(u, v), c = step(0, 0.025, b - a + (s > 0.5 ? 1 : 0)); return [g * 0.5 + c * 0.12, (0.72 + g * 0.4 + s * 0.16) * (0.7 + 0.3 * c), s * 0.15]; },
    // Leaves
    (u, v) => { const [a, , id] = leaves(u, v), [b, , jd] = pebbles(u + 0.03, v), h = Math.max(1 - a * 1.2, (1 - b * 1.3) * 0.8); return [h * 0.9, 0.42 + h * 0.6 + (id + jd) * 0.12, id * 0.2]; },
  ];
}

/** Bumps, shading and roughness for every material, worked out at start-up so there is nothing to download. */
export function surfaceTexture(): THREE.DataArrayTexture {
  const d = new Uint8Array(SIZE * SIZE * 4 * LAYERS), h = new Float32Array(SIZE * SIZE), m = SIZE - 1;
  paints().forEach((paint, layer) => {
    const base = layer * SIZE * SIZE * 4;
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const i = y * SIZE + x, [height, shade, rough] = paint((x + 0.5) / SIZE, (y + 0.5) / SIZE);
        h[i] = height;
        d[base + i * 4 + 2] = Math.min(255, Math.max(0, shade * 160));
        d[base + i * 4 + 3] = Math.min(255, Math.max(0, rough * 255));
      }
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const dx = h[y * SIZE + ((x - 1) & m)] - h[y * SIZE + ((x + 1) & m)], dy = h[((y - 1) & m) * SIZE + x] - h[((y + 1) & m) * SIZE + x];
        const k = 3.2, l = Math.sqrt(dx * k * dx * k + dy * k * dy * k + 1), o = base + (y * SIZE + x) * 4;
        d[o] = 127.5 + (dx * k * 127) / l;
        d[o + 1] = 127.5 + (dy * k * 127) / l;
      }
  });
  const t = new THREE.DataArrayTexture(d, SIZE, SIZE, LAYERS);
  t.format = THREE.RGBAFormat;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 2;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
