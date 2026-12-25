import type * as THREE from 'three';
import type { Kind } from '../sim/config';
import { hash01 } from '../sim/rng';
import { Shape } from './geometry';

export const COLORS = {
  grass: 0x8fb25a, grassDark: 0x7fa550, forest: 0x648f4a, sand: 0xd6c48f, rock: 0x9a958c, rockHigh: 0xc9c5bb,
  waterDeep: 0x3f87a3, water: 0x4f9db5, ford: 0x8fbfae, blight: 0x4a2a45,
  road: 0x4a4d52, kerb: 0x9b968a, dash: 0xe9e2cc,
  plaster: 0xf3e9d6, clay: 0xc8623f, clayDark: 0xa94c33, brick: 0xb8705a, stone: 0xb7b1a3, stoneDark: 0x8d887d,
  steel: 0x7d8b93, steelDark: 0x55636c, teal: 0x2f8f8a, mustard: 0xe0ab3c, white: 0xf7f5ee, coal: 0x3b3a3c,
  home: 0x6cbf5f, shop: 0x4d9fd6, work: 0xe3b23c, hive: 0x7a1f4d, spark: 0x8fe9ff,
};
const C = COLORS;

type Models = Record<string, THREE.BufferGeometry>;

/** How many designs exist for each kind and level of zoned building. */
export const LOOKS = 5;
/** Glow value for signs and lamps that shine in their own colour. */
const NEON = -1;

const pick = <T,>(list: T[], n: number): T => list[Math.floor(hash01(n) * list.length)];

function house(n: number): Shape {
  const s = new Shape(), r = (k: number) => hash01(n * 97 + k);
  const wall = pick([0xf3e9d6, 0xe8c9a0, 0xd9dfd8, 0xc98f6d, 0xe9dcc6, 0xa9b9bd], n * 3 + 1);
  const roof = pick([0xc4532f, 0x9c3f2c, 0x5a4a4a, 0xd0703a, 0x45606b], n * 5 + 2);
  const w = 0.5 + r(1) * 0.12, d = 0.42 + r(2) * 0.1, h = 0.3 + r(3) * 0.16;
  s.box(0, 0, 0, w + 0.06, 0.05, d + 0.06, 0x8d887d);
  s.box(0, 0.05, 0, w, h, d, wall).windows(0, 0.15, 0, w, d, 2, h > 0.4 ? 2 : 1, 0.19, 0.105);
  s.roof(0, h + 0.05, 0, w + 0.14, 0.24 + r(4) * 0.1, d + 0.16, roof, wall);
  s.box(0, h + 0.035, d / 2 + 0.085, w + 0.14, 0.02, 0.02, 0xeeeeee).box(0, h + 0.035, -d / 2 - 0.085, w + 0.14, 0.02, 0.02, 0xeeeeee);
  if (r(7) < 0.55) s.box(-w * 0.2, h + 0.1, d * 0.3, 0.14, 0.13, 0.14, wall).roof2(-w * 0.2, h + 0.23, d * 0.3, 0.19, 0.08, 0.2, roof, wall).box(-w * 0.2, h + 0.125, d * 0.3 + 0.075, 0.08, 0.08, 0.01, 0x25404e, 0x25404e, 0.7);
  s.box(0, 0.005, 0.38, 0.12, 0.012, 0.2, 0xa8a090);
  for (let k = 0; k < 7; k++) s.box(-0.39 + k * 0.045 + (k > 3 ? 0.45 : 0), 0, 0.46, 0.012, 0.1, 0.012, 0xeeeeee);
  s.box(w * 0.28, h + 0.12, -d * 0.2, 0.08, 0.28, 0.08, C.brick, C.coal);
  // Porch or side wing
  if (r(5) < 0.5) s.box(0, 0.05, d / 2 + 0.05, 0.2, 0.03, 0.12, 0xb7a68a).box(0, 0.27, d / 2 + 0.06, 0.24, 0.03, 0.16, roof).box(0, 0.05, d / 2 + 0.005, 0.1, 0.2, 0.02, 0x5b3a28);
  else s.box(-w / 2 - 0.08, 0.02, 0.05, 0.2, 0.22, 0.3, wall).roof(-w / 2 - 0.08, 0.24, 0.05, 0.26, 0.1, 0.36, roof, wall).box(0.08, 0.05, d / 2 + 0.005, 0.1, 0.2, 0.02, 0x2f5f63);
  s.box(-0.06, 0.24, d / 2 + 0.02, 0.03, 0.04, 0.03, 0xffc46b, 0xffc46b, NEON);
  // Garden: hedge, bush and sometimes a pool
  s.box(0.44, 0, 0, 0.05, 0.11, 0.86, 0x3f6e34).box(-0.44, 0, 0, 0.05, 0.11, 0.86, 0x3f6e34);
  s.blob(0.3, 0.1, 0.32, 0.1, 0.9, 0x5a8c3c, n, 0);
  if (r(6) < 0.35) s.box(-0.22, 0, -0.36, 0.3, 0.02, 0.16, 0xd8d2c4, 0x49b5c4);
  return s;
}

function flats(n: number): Shape {
  const s = new Shape(), r = (k: number) => hash01(n * 89 + k + 400);
  const wall = pick([0xc9704c, 0xe5d2b0, 0xb35a45, 0xd9a878, 0x8fa3a6], n * 7 + 3);
  const floors = 3 + Math.floor(r(1) * 3), step = 0.27, h = floors * step + 0.1, w = 0.68 + r(2) * 0.12, d = 0.56 + r(3) * 0.14;
  s.box(0, 0, 0, w + 0.05, 0.1, d + 0.05, 0x6d6a64).box(0, 0.1, 0, w, h, d, wall, 0x77736b);
  s.windows(0, 0.2, 0, w, d, 3, floors, step, 0.115);
  for (let f = 1; f < floors; f++) if (r(4) < 0.6) s.box(0, 0.1 + f * step - 0.01, d / 2 + 0.05, w * 0.8, 0.02, 0.1, C.stone).box(0, 0.12 + f * step, d / 2 + 0.095, w * 0.8, 0.055, 0.012, 0x4b5458);
  s.box(0, h + 0.1, 0, w + 0.06, 0.05, d + 0.06, C.stone, 0x5d5a55);
  if (r(5) < 0.5) s.roof(0, h + 0.15, 0, w + 0.02, 0.24, d + 0.02, pick([0x9c3f2c, 0x4d565c], n), wall);
  else s.box(0.14, h + 0.15, -0.08, 0.2, 0.16, 0.2, C.stoneDark).prism(-0.2, h + 0.15, 0.1, 0.09, 0.09, 0.2, 7, 0x7a5434).blob(-0.02, h + 0.2, 0.16, 0.08, 0.8, 0x5a8c3c, n, 0);
  // Rain pipes, window boxes and a string course
  for (const a of [-1, 1]) s.box((a * w) / 2 - a * 0.03, 0.1, d / 2 + 0.012, 0.018, h, 0.018, 0x4b5458);
  s.box(0, 0.1 + step - 0.045, 0, w + 0.03, 0.03, d + 0.03, C.stone).prism(w * 0.3, h + 0.15, d * 0.25, 0.03, 0.03, 0.12, 6, C.steel, C.coal);
  s.box(0, 0.1, d / 2 + 0.03, 0.16, 0.2, 0.05, 0x2d3a40).box(0, 0.31, d / 2 + 0.06, 0.24, 0.02, 0.1, 0xffc46b, 0x555555, NEON);
  return s;
}

function tower(n: number): Shape {
  const s = new Shape(), r = (k: number) => hash01(n * 83 + k + 900);
  const skin = pick([0xe9e4d8, 0xc58a66, 0x9fb0b5, 0x6d7f88, 0xd8c5a2], n * 11 + 5), trim = pick([C.clay, C.teal, 0x3b4a52, 0xb98f4a], n * 13);
  const floors = 11 + Math.floor(r(1) * 6), step = 0.25, w = 0.6 + r(2) * 0.1;
  s.box(0, 0, 0, 0.88, 0.34, 0.88, 0x6d6a64, C.stone).windows(0, 0.06, 0, 0.88, 0.88, 4, 1, 0.3, 0.17);
  let y = 0.34, left = floors, size = w;
  while (left > 0) {
    const f = Math.min(left, Math.max(3, Math.ceil(left * (0.5 + r(left) * 0.25))));
    s.box(0, y, 0, size, f * step, size, skin, 0x67645e).windows(0, y + 0.07, 0, size, size, size > 0.5 ? 4 : 3, f, step, 0.11);
    for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) s.box((a * size) / 2, y, (b * size) / 2, 0.05, f * step + 0.05, 0.05, trim);
    y += f * step;
    left -= f;
    size *= 0.78;
  }
  // Plant on the roof: cooling units, tank and ducts
  s.box(size * 0.2, y, size * 0.35, 0.09, 0.07, 0.07, C.steel, C.coal).box(-size * 0.25, y, -size * 0.36, 0.12, 0.08, 0.06, C.steel, C.coal).box(-size * 0.36, y, size * 0.2, 0.05, 0.05, 0.16, 0x4b5458);
  s.box(0, 0.3, 0.45, 0.3, 0.03, 0.1, trim).box(0, 0.02, 0.442, 0.2, 0.25, 0.01, 0x25404e, 0x25404e, 1.3);
  s.box(0, y, 0, size * 0.8, 0.18, size * 0.8, C.stoneDark).prism(0.05, y + 0.18, 0, 0.02, 0.008, 0.6, 4, C.steel);
  s.box(0.05, y + 0.78, 0, 0.05, 0.05, 0.05, 0xff3b30, 0xff3b30, NEON);
  s.blob(0.33, 0.42, 0.33, 0.09, 0.8, 0x5a8c3c, n, 0).blob(-0.34, 0.42, 0.3, 0.08, 0.8, 0x6d9a45, n + 1, 0);
  return s;
}

const SIGNS = [0x2fd6c3, 0xff5a7a, 0xffb02e, 0x6aa8ff, 0xb678ff];

function shop(n: number): Shape {
  const s = new Shape(), r = (k: number) => hash01(n * 79 + k + 1300);
  const wall = pick([0xead9b8, 0xd7dcd6, 0xb56a4c, 0x5d8a89, 0xcfae7c], n * 17 + 7), sign = SIGNS[n % 5], w = 0.72 + r(1) * 0.12, h = 0.36 + r(2) * 0.16;
  s.box(0, 0, 0, w, h, 0.62, wall, 0x6b675f).box(0, h, 0, w + 0.04, 0.05, 0.66, C.stone, 0x5d5a55);
  // Glass front with a striped awning
  s.box(0, 0.05, 0.312, w * 0.86, 0.17, 0.01, 0x25404e, 0x25404e, 1.1);
  for (let k = 0; k < 6; k++) {
    const x0 = -w * 0.45 + (k * w * 0.9) / 6, x1 = x0 + (w * 0.9) / 6, c = k % 2 ? 0xf5efe2 : sign;
    s.quad([x0, 0.24, 0.47], [x1, 0.24, 0.47], [x1, 0.32, 0.31], [x0, 0.32, 0.31], c).quad([x1, 0.235, 0.47], [x0, 0.235, 0.47], [x0, 0.315, 0.31], [x1, 0.315, 0.31], c);
  }
  s.box(0, h - 0.02, 0.34, w * 0.6, 0.11, 0.03, sign, sign, NEON);
  s.box(w * 0.25, h + 0.05, -0.12, 0.18, 0.1, 0.18, C.steel, C.steelDark).box(-w * 0.2, h + 0.05, -0.1, 0.12, 0.07, 0.2, C.steel);
  if (r(3) < 0.5) s.prism(-0.36, 0, 0.42, 0.012, 0.012, 0.2, 4, 0xeeeeee).prism(-0.36, 0.17, 0.42, 0.12, 0, 0.08, 8, sign);
  return s.windows(0, 0.1, 0, w, 0.62, 2, 1, 0.2, 0.09);
}

function store(n: number): Shape {
  const s = new Shape(), r = (k: number) => hash01(n * 73 + k + 1700);
  const wall = pick([0x4f8f8e, 0xe5ded0, 0x93614c, 0x7d8b93, 0xc9a56b], n * 19 + 9), sign = SIGNS[(n + 2) % 5];
  const floors = 3 + Math.floor(r(1) * 3), h = 0.42 + floors * 0.28;
  s.box(0, 0, 0, 0.88, 0.4, 0.84, 0x55595a, C.stone).box(0, 0.06, 0.422, 0.78, 0.25, 0.01, 0x25404e, 0x25404e, 1.2).box(0, 0.06, -0.422, 0.78, 0.25, 0.01, 0x25404e, 0x25404e, 1.2);
  s.box(0, 0.4, 0, 0.78, h - 0.4, 0.72, wall, 0x67645e).windows(0, 0.47, 0, 0.78, 0.72, 4, floors, 0.28, 0.135);
  s.box(0, 0.33, 0.44, 0.84, 0.05, 0.05, sign, sign, NEON);
  s.box(0.41, 0.55, 0.3, 0.05, Math.min(0.7, h - 0.6), 0.16, sign, sign, NEON);
  for (const a of [-1, 1]) s.box(a * 0.39, 0.4, 0.36, 0.035, h - 0.36, 0.035, C.stone).box(a * 0.39, 0.4, -0.36, 0.035, h - 0.36, 0.035, C.stone);
  s.box(0, h, 0.35, 0.8, 0.06, 0.03, C.stone).box(0, h, -0.35, 0.8, 0.06, 0.03, C.stone).box(0.385, h, 0, 0.03, 0.06, 0.72, C.stone).box(-0.385, h, 0, 0.03, 0.06, 0.72, C.stone);
  s.prism(0.24, h, 0.2, 0.07, 0.07, 0.1, 8, C.steel, C.coal).box(0.02, h + 0.02, 0.22, 0.3, 0.035, 0.035, 0x4b5458);
  return s.box(-0.15, h, 0, 0.26, 0.14, 0.3, C.steel, C.steelDark).box(0.22, h, -0.15, 0.14, 0.1, 0.14, C.steelDark);
}

function skyscraper(n: number): Shape {
  const s = new Shape(), r = (k: number) => hash01(n * 71 + k + 2100);
  const glass = pick([0x2f6f7c, 0x34506e, 0x5a7f83, 0x34506e, 0x28434d], n * 23 + 11), sign = SIGNS[(n + 1) % 5];
  const floors = 15 + Math.floor(r(1) * 9), step = 0.235, top = 0.45 + floors * step;
  s.box(0, 0, 0, 0.92, 0.42, 0.92, 0xcfc8b8, C.stone).windows(0, 0.08, 0, 0.92, 0.92, 4, 1, 0.3, 0.19, 1.4);
  if (n % 5 < 2) {
    // Round tower
    s.drum(0, 0.42, 0, 0.37, 0.34, top - 0.42, 14, glass, 3);
    s.prism(0, top, 0, 0.3, 0.05, 0.4, 12, C.steel);
  } else {
    const split = Math.floor(floors * (0.55 + r(2) * 0.2)), low = split * step;
    s.box(0, 0.42, 0, 0.7, low, 0.7, glass, C.steelDark).windows(0, 0.5, 0, 0.7, 0.7, 4, split, step, 0.14);
    s.box(0.04, 0.42 + low, 0.04, 0.5, (floors - split) * step, 0.5, glass, C.steelDark).windows(0.04, 0.5 + low, 0.04, 0.5, 0.5, 3, floors - split, step, 0.13);
    for (const a of [-0.35, 0.35]) s.box(a, 0.42, 0.35, 0.03, low + 0.1, 0.03, 0xd8d4c8).box(a, 0.42, -0.35, 0.03, low + 0.1, 0.03, 0xd8d4c8);
    s.box(0.04, top - 0.12, 0.3, 0.4, 0.16, 0.02, sign, sign, NEON);
  }
  s.prism(0, top + 0.1, 0, 0.022, 0.006, 1.1, 4, C.steel).box(0, top + 1.2, 0, 0.055, 0.055, 0.055, 0xff3b30, 0xff3b30, NEON);
  return s;
}

function stack(s: Shape, x: number, z: number, h: number, r: number) {
  return s.prism(x, 0, z, r, r * 0.72, h, 8, 0x9a5a45, C.coal).prism(x, h * 0.72, z, r * 0.82, r * 0.79, h * 0.07, 8, 0xe9e2d2).prism(x, h - 0.05, z, r * 0.8, r * 0.8, 0.06, 8, 0x55403a, C.coal);
}

function works(n: number, level: number): Shape {
  const s = new Shape(), r = (k: number) => hash01(n * 67 + k + level * 500);
  const wall = pick([0xb98a4e, 0x7d8b93, 0x9a5f49, 0xa39a86, 0x5f7470], n * 29 + level), h = 0.3 + level * 0.17 + r(1) * 0.12, w = 0.6 + r(2) * 0.2;
  s.box(-0.06, 0, 0.04, w, h, 0.78, wall, C.steelDark).windows(-0.06, 0.12, 0.04, w, 0.78, 4, level, 0.26, 0.12, 0.9);
  if (r(3) < 0.6) {
    // Saw-tooth roof with lit skylights
    const teeth = 3, t = w / teeth;
    for (let k = 0; k < teeth; k++) {
      const x0 = -0.06 - w / 2 + k * t, x1 = x0 + t, z0 = -0.35, z1 = 0.43;
      s.quad([x0, h, z1], [x1, h + 0.17, z1], [x1, h + 0.17, z0], [x0, h, z0], C.steel).quad([x1, h, z1], [x1, h, z0], [x1, h + 0.17, z0], [x1, h + 0.17, z1], 0x25404e, 0.8);
      s.tri([x0, h, z1], [x1, h, z1], [x1, h + 0.17, z1], wall).tri([x1, h, z0], [x0, h, z0], [x1, h + 0.17, z0], wall);
    }
  } else s.box(-0.1, h, 0.1, 0.3, 0.12, 0.3, C.steel, C.steelDark).prism(0.12, h, -0.1, 0.09, 0.09, 0.16, 8, C.white);
  const pipes = level === 1 ? 1 : level;
  for (let k = 0; k < pipes; k++) stack(s, 0.38 - k * 0.05, -0.36 + k * 0.27, 0.75 + level * 0.36 + r(k + 9) * 0.3, 0.075 + level * 0.008);
  if (level > 1) s.prism(-0.33, 0, -0.4, 0.13, 0.13, 0.35 + level * 0.16, 10, C.mustard, 0xc6b27a).box(0.1, h * 0.7, -0.4, 0.6, 0.05, 0.05, C.steel);
  if (level > 2) s.box(0.36, 0.7, 0.38, 0.14, 0.05, 0.14, C.steelDark).prism(0.36, 0, 0.38, 0.09, 0.09, 0.7, 8, C.white);
  // Ducts, a loading dock with crates, and drums in the yard
  s.box(-0.06 + w / 2 + 0.02, h * 0.55, 0.2, 0.05, 0.05, 0.4, C.steel).prism(-0.36, 0, 0.3, 0.035, 0.035, 0.09, 7, 0x2f8f8a).prism(-0.41, 0, 0.36, 0.035, 0.035, 0.09, 7, 0xc97a35);
  s.box(0.24, 0, 0.44, 0.1, 0.09, 0.08, 0x8f6540).box(0.25, 0.09, 0.44, 0.07, 0.06, 0.06, 0x7a5434);
  return s.box(-0.06, 0, 0.435, 0.22, 0.24, 0.02, 0x3a4348).box(-0.06, 0.28, 0.45, 0.06, 0.04, 0.04, 0xffa040, 0xffa040, NEON);
}

/** Grown-up blocks of homes, each with its own outline. */
function landmarkHome(n: number): Shape {
  const s = new Shape(), WHITE = 0xe9e4d8, ROOF = 0x5d5a55, LAWN = 0x5a8c3c;
  const garden = (x: number, y: number, z: number, w: number, d: number, seed: number) => {
    s.box(x, y, z, w, 0.03, d, 0x4b7531);
    for (let k = 0; k < 3; k++) s.blob(x + (hash01(seed + k) - 0.5) * w * 0.8, y + 0.07, z + (hash01(seed + k + 9) - 0.5) * d * 0.8, 0.055 + hash01(seed + k * 3) * 0.03, 0.9, k % 2 ? LAWN : 0x6d9a45, seed + k, 0);
  };
  s.box(0, 0, 0, 0.94, 0.06, 0.94, 0x6d6a64, 0xa8a090);
  if (n === 0) {
    // Hanging gardens: terraces stepping back in a spiral
    const at = [[0, 0, 0.88, 0.88, 1.2], [-0.07, -0.07, 0.72, 0.72, 1.3], [0.05, -0.11, 0.54, 0.56, 1.35], [0.07, -0.02, 0.4, 0.38, 1.1]];
    let y = 0.06;
    at.forEach(([x, z, w, d, h], k) => {
      s.facade(x, y, z, w, h, d, WHITE, 0xa8a090, 3).box(x, y + h, z, w + 0.05, 0.045, d + 0.05, 0xc58a66, 0xa8a090);
      y += h + 0.045;
      if (k < 3) for (const a of [0.8, 2.4, 3.9, 5.5]) garden(x + Math.sin(a) * w * 0.44, y - 0.01, z + Math.cos(a) * d * 0.44, 0.14, 0.14, k * 40 + a * 10);
    });
    garden(0.07, y - 0.01, -0.02, 0.3, 0.28, 77);
    s.prism(0.07, y, -0.02, 0.015, 0.008, 0.5, 4, C.steel).box(0.07, y + 0.5, -0.02, 0.05, 0.05, 0.05, 0xff3b30, 0xff3b30, NEON);
  } else if (n === 1) {
    // Twins holding hands
    s.box(0, 0.06, 0, 0.9, 0.3, 0.8, 0x6d7f88, 0x4b7531).box(0, 0.12, 0.402, 0.7, 0.17, 0.01, 0x25404e, 0x25404e, 1.2);
    for (const a of [-1, 1]) {
      const h = a < 0 ? 5.5 : 4.7, x = a * 0.24, z = a * 0.1;
      s.facade(x, 0.36, z, 0.34, h, 0.5, 0xc9704c, ROOF, 1).box(x, 0.36 + h, z, 0.38, 0.07, 0.54, WHITE, ROOF).box(x, 0.43 + h, z, 0.2, 0.16, 0.26, WHITE, ROOF);
      for (const q of [-0.25, 0.25]) s.box(x + a * 0.175, 0.36, z + q, 0.04, h + 0.12, 0.04, WHITE);
      s.box(x, 0.6 + h, z, 0.05, 0.05, 0.05, 0xff3b30, 0xff3b30, NEON);
    }
    for (const y of [2.1, 3.9]) s.box(0, y, 0, 0.18, 0.2, 0.24, C.steelDark).box(0, y + 0.05, 0, 0.17, 0.1, 0.25, 0xffc46b, 0x555555, NEON);
  } else if (n === 2) {
    // A round tower ringed with balconies
    s.prism(0, 0.06, 0, 0.45, 0.45, 0.42, 14, WHITE, 0x4b7531).prism(0, 0.2, 0, 0.455, 0.455, 0.16, 14, 0x25404e, 0x25404e, 0.9);
    s.drum(0, 0.48, 0, 0.34, 0.34, 5.1, 14, 0xd8c5a2, 3);
    for (let k = 0; k < 10; k++) s.prism(0, 0.78 + k * 0.5, 0, 0.4, 0.4, 0.05, 14, WHITE, k === 9 ? ROOF : WHITE);
    s.prism(0, 5.58, 0, 0.36, 0.36, 0.1, 14, WHITE, ROOF).prism(0, 5.68, 0, 0.24, 0.24, 0.26, 12, 0xffd79a, C.steelDark, -0.8).prism(0, 5.94, 0, 0.27, 0.2, 0.07, 12, C.teal);
    s.prism(0, 6, 0, 0.018, 0.008, 0.6, 4, C.steel).box(0, 6.6, 0, 0.05, 0.05, 0.05, 0xff3b30, 0xff3b30, NEON);
  } else if (n === 3) {
    // Brick and brass, with a crown that glows
    const tiers = [[0.86, 1.1], [0.68, 1.9], [0.5, 1.5], [0.36, 0.6]];
    let y = 0.06;
    for (const [w, h] of tiers) {
      s.facade(0, y, 0, w, h, w, 0xb35a45, ROOF, 1);
      for (const a of [-1, 1]) for (const b of [-1, 1]) s.box((a * w) / 2, y, (b * w) / 2, 0.07, h + 0.12, 0.07, 0xd8c5a2).box(a * w * 0.17, y, (b * w) / 2, 0.035, h + 0.07, 0.03, 0xd8c5a2).box((a * w) / 2, y, b * w * 0.17, 0.03, h + 0.07, 0.035, 0xd8c5a2);
      y += h;
    }
    s.prism(0, y, 0, 0.23, 0.17, 0.26, 8, 0xffc46b, 0xffc46b, -0.9).prism(0, y + 0.26, 0, 0.21, 0, 0.75, 8, C.teal).prism(0, y + 0.9, 0, 0.018, 0.006, 0.7, 4, C.mustard);
  } else {
    // Shifted boxes, each with a roof garden where the next one leaves room
    const skins = [0xe9e4d8, 0x9fb0b5, 0xe0ab3c, 0xe9e4d8, 0x6d7f88], off = [[0.06, 0.05], [-0.09, 0.03], [0.08, -0.08], [-0.05, 0.07], [0.04, -0.03]];
    s.box(0, 0.06, 0, 0.5, 5.4, 0.5, 0x55595a, ROOF);
    skins.forEach((c, k) => {
      const [x, z] = off[k], w = 0.74 - k * 0.055, y = 0.2 + k * 1.06;
      s.facade(x, y, z, w, 0.96, w * 0.94, c, 0xa8a090, k % 2 ? 1 : 3).box(x, y - 0.04, z, w - 0.02, 0.04, w * 0.9, 0x55595a);
      garden(x + Math.sign(x) * w * 0.3, y + 0.96, z + Math.sign(z) * w * 0.3, 0.2, 0.2, k * 31 + 5);
    });
    s.box(0, 5.46, 0, 0.24, 0.16, 0.24, C.steel, C.steelDark).box(0.08, 5.62, 0, 0.05, 0.05, 0.05, 0xff3b30, 0xff3b30, NEON);
  }
  return s;
}

/** The tallest things in the city. Each shop tower carries its light a different way. */
function landmarkShop(n: number): Shape {
  const s = new Shape(), sign = SIGNS[n % 5], DARK = 0x28434d;
  s.box(0, 0, 0, 0.94, 0.36, 0.94, 0xcfc8b8, 0x5d5a55).box(0, 0.07, 0.472, 0.8, 0.2, 0.01, 0x25404e, 0x25404e, 1.4).box(0, 0.07, -0.472, 0.8, 0.2, 0.01, 0x25404e, 0x25404e, 1.4)
    .box(0.472, 0.07, 0, 0.01, 0.2, 0.8, 0x25404e, 0x25404e, 1.4).box(-0.472, 0.07, 0, 0.01, 0.2, 0.8, 0x25404e, 0x25404e, 1.4).box(0, 0.33, 0, 0.965, 0.045, 0.965, sign, 0x5d5a55, NEON);
  s.quad([-0.47, 0.361, 0.47], [0.47, 0.361, 0.47], [0.47, 0.361, -0.47], [-0.47, 0.361, -0.47], 0x5d5a55);
  const mast = (x: number, y: number, z: number, h: number) => s.prism(x, y, z, 0.024, 0.006, h, 4, C.steel).box(x, y + h, z, 0.055, 0.055, 0.055, 0xff3b30, 0xff3b30, NEON);
  if (n === 0) {
    // A shard: two leaning blades of glass with light between them
    s.turned(Math.PI / 4, () => { s.drum(0, 0.36, 0, 0.56, 0.1, 7.6, 4, 0x5a7f83, 2); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, x = Math.sin(a), z = Math.cos(a); s.quad([x * 0.57 - z * 0.012, 0.4, z * 0.57 + x * 0.012], [x * 0.57 + z * 0.012, 0.4, z * 0.57 - x * 0.012], [x * 0.105 + z * 0.012, 8, z * 0.105 - x * 0.012], [x * 0.105 - z * 0.012, 8, z * 0.105 + x * 0.012], sign, NEON); } });
    mast(0, 7.9, 0, 0.8);
  } else if (n === 1) {
    // A turning tower
    const parts = 11;
    for (let k = 0; k < parts; k++) {
      const w = 0.62 - k * 0.012, y = 0.36 + k * 0.58;
      s.turned(k * 0.143, () => s.facade(0, y, 0, w, 0.55, w, 0x34506e, 0x34506e, 2)).turned(k * 0.143, () => s.box(0, y + 0.55, 0, w + 0.02, 0.03, w + 0.02, 0xd8d4c8, 0x5d5a55));
    }
    const y = 0.36 + parts * 0.58;
    s.turned(parts * 0.143, () => s.box(0, y, 0, 0.42, 0.22, 0.42, sign, C.steelDark, NEON));
    mast(0, y + 0.2, 0, 1);
  } else if (n === 2) {
    // A round tower wearing rings of light
    s.drum(0, 0.36, 0, 0.36, 0.4, 3.2, 16, 0x2f6f7c, 3).drum(0, 3.56, 0, 0.4, 0.26, 2.9, 16, 0x2f6f7c, 2);
    for (const [y, r] of [[1.6, 0.39], [3.5, 0.415], [5.1, 0.34]]) s.prism(0, y, 0, r, r, 0.07, 16, sign, sign, NEON);
    s.prism(0, 6.46, 0, 0.27, 0.3, 0.1, 16, C.steel, C.steelDark).prism(0, 6.56, 0, 0.18, 0.02, 0.5, 12, C.steel);
    mast(0, 7, 0, 1);
  } else if (n === 3) {
    // The grand old tower: setbacks, ribs and a lit lantern
    let y = 0.36;
    for (const [w, h] of [[0.8, 0.9], [0.64, 3.1], [0.48, 1.2], [0.34, 0.6]]) {
      s.facade(0, y, 0, w, h, w, 0xcfc8b8, 0x5d5a55, 1);
      for (const a of [-1, 1]) for (const b of [-1, 1]) s.box(a * w * 0.25, y, (b * w) / 2, 0.05, h + 0.09, 0.035, 0xe9e4d8).box((a * w) / 2, y, b * w * 0.25, 0.035, h + 0.09, 0.05, 0xe9e4d8);
      y += h;
    }
    s.box(0, y, 0, 0.24, 0.5, 0.24, sign, C.steel, -0.7).prism(0, y + 0.5, 0, 0.2, 0.05, 0.4, 8, C.steel);
    mast(0, y + 0.85, 0, 1.2);
  } else {
    // Two slabs with slanted tops, leaning on a spine of light
    for (const a of [-1, 1]) {
      const x0 = a < 0 ? -0.4 : 0.05, x1 = x0 + 0.35, h = a < 0 ? 5.6 : 6.9, z0 = -0.3 + a * 0.05, z1 = 0.3 + a * 0.05, lo = h, hi = h + 0.7, l = a < 0 ? lo : hi, r = a < 0 ? hi : lo;
      s.made('facade', () => s.quad([x0, 0.36, z1], [x1, 0.36, z1], [x1, r, z1], [x0, l, z1], DARK, 2).quad([x1, 0.36, z0], [x0, 0.36, z0], [x0, l, z0], [x1, r, z0], DARK, 2)
        .quad([x1, 0.36, z1], [x1, 0.36, z0], [x1, r, z0], [x1, r, z1], DARK, 2).quad([x0, 0.36, z0], [x0, 0.36, z1], [x0, l, z1], [x0, l, z0], DARK, 2));
      s.quad([x0, l, z1], [x1, r, z1], [x1, r, z0], [x0, l, z0], C.steel);
    }
    s.box(0, 0.36, 0, 0.1, 6.2, 0.4, sign, sign, -0.8);
    mast(0.1, 7.4, 0, 0.7);
  }
  return s;
}

/** Heavy industry with a landmark of its own. */
function landmarkWork(n: number): Shape {
  const s = new Shape(), HOT = 0xffa040;
  s.box(0, 0, 0, 0.96, 0.05, 0.96, 0x837d72);
  const band = (x: number, z: number, h: number, r: number) => { stack(s, x, z, h, r); return s.prism(x, h * 0.5, z, r * 0.9, r * 0.88, 0.05, 8, 0xe9e2d2).box(x, h, z, 0.05, 0.04, 0.05, 0xff3b30, 0xff3b30, NEON); };
  const hall = (x: number, z: number, w: number, h: number, d: number, c: number) => s.facade(x, 0.05, z, w, h, d, c, C.steelDark, 3).box(x, h + 0.05, z, w + 0.04, 0.05, d + 0.04, C.steelDark, C.steel).box(x, 0.07, z + d / 2, w * 0.5, 0.24, 0.02, HOT, HOT, -0.55);
  if (n === 0) {
    // Cooling tower
    const rings = [[0.36, 0], [0.29, 0.8], [0.235, 1.7], [0.225, 2.2], [0.25, 2.8]];
    for (let k = 0; k < 4; k++) s.prism(-0.1, 0.05 + rings[k][1], -0.1, rings[k][0], rings[k + 1][0], rings[k + 1][1] - rings[k][1], 16, k % 2 ? 0xcfc8b8 : 0xe9e4d8, C.coal);
    s.prism(-0.1, 2.72, -0.1, 0.258, 0.262, 0.1, 16, 0xc23b27, C.coal);
    hall(0.12, 0.28, 0.66, 0.62, 0.32, 0x6d7f88);
    band(0.36, -0.12, 3.3, 0.075);
    s.box(0.2, 0.5, 0, 0.07, 0.07, 0.5, C.steel);
  } else if (n === 1) {
    // Blast furnace: a fat throat, hoops, and a pipe swooping down from the top
    s.prism(-0.08, 0.05, -0.05, 0.3, 0.3, 0.35, 10, 0x6f6a62).prism(-0.08, 0.4, -0.05, 0.26, 0.3, 0.7, 10, 0x9a5a45).prism(-0.08, 1.1, -0.05, 0.3, 0.17, 1.2, 10, 0x9a5a45).prism(-0.08, 2.3, -0.05, 0.17, 0.2, 0.35, 10, C.steelDark, C.coal);
    for (const [y, r] of [[0.42, 0.29], [1.05, 0.315], [1.7, 0.25]]) s.prism(-0.08, y, -0.05, r, r, 0.06, 10, C.steelDark);
    s.prism(-0.08, 0.2, -0.05, 0.31, 0.31, 0.1, 10, HOT, HOT, -1.2).prism(-0.08, 2.65, -0.05, 0.13, 0.06, 0.1, 8, HOT, HOT, NEON);
    s.box(0.17, 2.35, -0.05, 0.4, 0.09, 0.09, C.steel).prism(0.36, 0.05, -0.05, 0.09, 0.07, 2.4, 8, C.steel).box(0.36, 1.2, -0.05, 0.2, 0.05, 0.2, C.steelDark);
    band(0.3, -0.36, 3.5, 0.08); band(-0.36, -0.38, 3.0, 0.08);
    hall(0.05, 0.32, 0.78, 0.5, 0.26, 0x9a5f49);
  } else if (n === 2) {
    // Silos under a headhouse, with a lit conveyor
    for (const x of [-0.27, 0.02, 0.31]) for (const z of [-0.28, 0.0]) s.prism(x, 0.05, z, 0.145, 0.145, 2.1, 10, 0xe9e4d8, 0xa39a86);
    s.facade(0.02, 2.15, -0.14, 0.8, 0.42, 0.3, C.teal, C.steelDark, 3).facade(-0.24, 2.57, -0.14, 0.26, 0.6, 0.28, C.teal, C.steelDark, 1).box(-0.24, 3.17, -0.14, 0.32, 0.05, 0.34, C.steelDark);
    s.quad([0.33, 0.35, 0.42], [0.43, 0.35, 0.42], [0.43, 2.4, 0.0], [0.33, 2.4, 0.0], C.mustard).quad([0.43, 0.25, 0.42], [0.33, 0.25, 0.42], [0.33, 2.25, 0.0], [0.43, 2.25, 0.0], C.steelDark);
    s.quad([0.435, 0.27, 0.42], [0.435, 2.27, 0], [0.435, 2.36, 0], [0.435, 0.36, 0.42], HOT, -0.8).quad([0.325, 0.27, 0.42], [0.325, 0.36, 0.42], [0.325, 2.36, 0], [0.325, 2.27, 0], HOT, -0.8);
    hall(-0.12, 0.31, 0.6, 0.46, 0.26, 0x5f7470);
    s.box(-0.24, 3.22, -0.14, 0.05, 0.05, 0.05, 0xff3b30, 0xff3b30, NEON);
  } else if (n === 3) {
    // Refinery: slim columns, ladders of light and two pressure balls
    for (const [x, z, h, r] of [[-0.32, -0.3, 3.4, 0.075], [-0.1, -0.33, 2.6, 0.1], [0.12, -0.3, 3.9, 0.065], [0.32, -0.32, 2.2, 0.095]]) {
      s.prism(x, 0.05, z, r, r, h, 9, 0xd8d4c8, C.steel);
      for (let y = 0.5; y < h; y += 0.55) s.prism(x, y, z, r + 0.035, r + 0.035, 0.03, 9, C.steelDark).box(x + 0.02, y + 0.05, z + r + 0.02, 0.03, 0.035, 0.03, 0xffd08a, 0xffd08a, -1.6);
    }
    for (const x of [-0.24, 0.2]) s.made('metal', () => s.blob(x, 0.42, 0.12, 0.21, 1, 0xf7f5ee, 0, 1)).prism(x, 0.05, 0.12, 0.12, 0.12, 0.25, 6, C.steelDark);
    s.box(0, 1.1, -0.3, 0.8, 0.05, 0.05, C.mustard).box(0, 1.9, -0.31, 0.6, 0.045, 0.045, 0xc97a35).box(0, 0.6, -0.18, 0.86, 0.05, 0.05, C.teal);
    s.prism(0.12, 3.95, -0.3, 0.05, 0, 0.22, 6, 0xff8a2a, 0xff8a2a, -2.5);
    hall(0, 0.38, 0.8, 0.26, 0.14, 0xa39a86);
  } else {
    // The great foundry: a high ribbed hall, four chimneys in a row
    s.facade(-0.06, 0.05, 0.12, 0.8, 1.3, 0.62, 0xb35a45, C.steelDark, 1);
    for (let k = 0; k < 5; k++) s.box(-0.42 + k * 0.18, 0.05, 0.43, 0.045, 1.38, 0.04, 0xd8c5a2);
    s.roof(-0.06, 1.35, 0.12, 0.86, 0.34, 0.68, 0x45606b, 0xb35a45).box(-0.06, 1.62, 0.12, 0.7, 0.12, 0.12, HOT, C.steelDark, -0.7);
    for (let k = 0; k < 4; k++) band(-0.36 + k * 0.24, -0.33, 3.1 + (k % 2) * 0.4, 0.085);
    s.box(0.41, 0.05, 0.1, 0.1, 0.9, 0.3, C.steel, C.steelDark).box(-0.06, 0.07, 0.435, 0.3, 0.42, 0.02, HOT, HOT, -0.8);
  }
  return s;
}

/** What is left where a building stood, and where a wall did. */
function ruin(): Shape {
  const s = new Shape(), r = (k: number) => hash01(k * 13 + 77), SOOT = 0x57524c, BRICK = 0x9a5f49;
  // Two walls broken off at different heights, and what fell between them
  const wall = (x0: number, z0: number, x1: number, z1: number, tall: number[]) => {
    for (let k = 0; k < tall.length; k++) {
      const t = (k + 0.5) / tall.length, w = Math.hypot(x1 - x0, z1 - z0) / tall.length, along = Math.abs(x1 - x0) > Math.abs(z1 - z0);
      s.box(x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t, along ? w : 0.07, tall[k], along ? 0.07 : w, k % 2 ? BRICK : 0xa39a86, SOOT);
    }
  };
  wall(-0.36, -0.34, 0.34, -0.34, [0.5, 0.36, 0.42, 0.18]);
  wall(-0.36, -0.32, -0.36, 0.34, [0.44, 0.24, 0.3, 0.1]);
  s.made('gravel', () => { for (let k = 0; k < 6; k++) s.blob((r(k) - 0.5) * 0.6, 0.03, (r(k + 20) - 0.5) * 0.6, 0.13 + r(k + 40) * 0.1, 0.65, k % 2 ? 0x67645e : 0x7a6a5c, k, 0); });
  s.box(0.1, 0.12, 0.05, 0.06, 0.05, 0.6, 0x3b3a3c).box(-0.05, 0.16, 0.12, 0.55, 0.045, 0.05, 0x5b3a28).box(0.28, 0, 0.26, 0.13, 0.12, 0.1, BRICK);
  return s;
}
function rubble(): Shape {
  const s = new Shape(), r = (k: number) => hash01(k * 17 + 31);
  s.made('stone', () => {
    for (let k = 0; k < 9; k++) s.turned(r(k) * 0.9, () => s.box((r(k + 10) - 0.5) * 0.95, 0, (r(k + 20) - 0.5) * 0.6, 0.12 + r(k + 30) * 0.16, 0.07 + r(k + 40) * 0.13, 0.1 + r(k + 50) * 0.12, k % 2 ? 0xa39c8d : 0x8b8579, 0x77716a));
    s.blob(0, 0.02, 0, 0.32, 0.4, 0x6f6a62, 5, 0).box(-0.34, 0, 0.08, 0.26, 0.34, 0.36, 0xa39c8d, 0x77716a);
  });
  return s;
}

export function makeModels(): Models {
  const m: Models = {};
  for (let n = 0; n < LOOKS; n++) {
    m[`home1${n}`] = house(n).build();
    m[`home2${n}`] = flats(n).build();
    m[`home3${n}`] = tower(n).build();
    m[`shop1${n}`] = shop(n).build();
    m[`shop2${n}`] = store(n).build();
    m[`shop3${n}`] = skyscraper(n).build();
    m[`home4${n}`] = landmarkHome(n).build();
    m[`shop4${n}`] = landmarkShop(n).build();
    m[`work4${n}`] = landmarkWork(n).build();
    for (const level of [1, 2, 3]) m[`work${level}${n}`] = works(n, level).build();
  }

  m.hall = new Shape().box(0, 0, 0, 2.8, 0.16, 2.8, C.stone).box(0, 0.16, 0, 2.2, 1.0, 1.5, C.plaster)
    .windows(0, 0.42, 0, 2.2, 1.5, 6, 1, 0.3, 0.24).roof(0, 1.16, 0, 2.36, 0.5, 1.7, C.teal, C.plaster)
    .box(0, 0.16, 0.92, 1.0, 0.9, 0.36, C.plaster).roof2(0, 1.06, 0.98, 1.16, 0.36, 0.6, C.teal, C.white)
    .column(-0.42, 1.2).column(-0.14, 1.2).column(0.14, 1.2).column(0.42, 1.2).box(0, 0.16, 1.22, 1.16, 0.06, 0.24, C.white).box(0, 0.16, 1.34, 1.3, 0.03, 0.14, C.stone)
    .box(0, 0.24, 1.105, 0.2, 0.44, 0.02, 0x5b3a28).prism(-1.15, 0.16, 1.15, 0.03, 0.02, 0.5, 5, C.steelDark).prism(1.15, 0.16, 1.15, 0.03, 0.02, 0.5, 5, C.steelDark)
    .prism(-1.15, 0.66, 1.15, 0.06, 0.06, 0.1, 6, 0xffc46b, 0xffc46b, NEON).prism(1.15, 0.66, 1.15, 0.06, 0.06, 0.1, 6, 0xffc46b, 0xffc46b, NEON).box(0, 1.16, 0, 0.62, 1.5, 0.62, C.plaster)
    .windows(0, 1.9, 0, 0.62, 0.62, 1, 1, 0.3, 0.3).prism(0, 2.66, 0, 0.5, 0, 0.8, 4, C.teal)
    .prism(0, 3.4, 0, 0.02, 0.02, 0.6, 4, C.steelDark).quad([0, 3.75, 0], [0.42, 3.8, 0], [0.42, 3.98, 0], [0, 4.0, 0], C.clay)
    .quad([0.42, 3.8, 0], [0, 3.75, 0], [0, 4.0, 0], [0.42, 3.98, 0], C.clay).build();
  m.outpost = new Shape().box(0, 0, 0, 1.8, 0.4, 1.8, C.stone, C.stoneDark).box(-0.35, 0.4, -0.35, 0.8, 0.9, 0.8, C.plaster)
    .windows(-0.35, 0.7, -0.35, 0.8, 0.8, 2, 1, 0.3, 0.16).prism(-0.35, 1.3, -0.35, 0.66, 0, 0.5, 4, C.teal)
    .prism(0.5, 0.4, 0.5, 0.03, 0.03, 1.8, 4, C.steelDark).quad([0.5, 1.8, 0.5], [1.0, 1.85, 0.5], [1.0, 2.1, 0.5], [0.5, 2.15, 0.5], C.clay)
    .quad([1.0, 1.85, 0.5], [0.5, 1.8, 0.5], [0.5, 2.15, 0.5], [1.0, 2.1, 0.5], C.clay).build();

  m.depot = new Shape().box(0, 0, 0, 1.9, 0.06, 1.9, C.stoneDark).box(-0.25, 0.06, -0.2, 1.2, 0.6, 1.2, 0xa5936a)
    .roof(-0.25, 0.66, -0.2, 1.3, 0.35, 1.34, C.teal, 0xa5936a).box(-0.25, 0.06, 0.41, 0.5, 0.42, 0.04, C.coal)
    .box(0.65, 0.06, 0.55, 0.3, 0.26, 0.3, 0x7a5434).box(0.62, 0.32, 0.55, 0.24, 0.2, 0.24, 0x8f6540)
    .box(0.65, 0.06, 0.1, 0.3, 0.26, 0.3, 0x7a5434).box(0.65, 0.06, -0.4, 0.26, 0.4, 0.4, C.steelDark).build();
  // A long open shed with its saw bench out front, and trunks waiting beside it
  const mill = new Shape().box(0, 0, 0, 1.94, 0.05, 1.94, 0x8a6b45).box(-0.28, 0.05, -0.42, 1.2, 0.62, 0.86, 0xa9713c)
    .roof(-0.28, 0.67, -0.42, 1.36, 0.36, 1.04, 0x6e3f2a, 0xa9713c).box(-0.28, 0.05, 0.02, 0.62, 0.46, 0.03, C.coal)
    .prism(0.52, 0.05, -0.78, 0.09, 0.07, 1.35, 7, C.steelDark, C.coal).box(0.42, 0.05, 0.56, 0.9, 0.24, 0.34, 0x7d5a34).box(0.42, 0.29, 0.56, 0.96, 0.03, 0.38, C.steel);
  for (let k = 0; k < 6; k++) {
    const row = k < 3 ? 0 : k < 5 ? 1 : 2, at = k - (row === 0 ? 0 : row === 1 ? 3 : 5);
    log(mill, -0.82 + at * 0.19 + row * 0.095, 0.13 + row * 0.155, 0.56, 0.085, 0.66, k);
  }
  for (let k = 0; k < 4; k++) mill.box(0.72, 0.05 + k * 0.07, -0.3, 0.34, 0.055, 0.74 - (k % 2) * 0.04, k % 2 ? 0xd6a564 : 0xc89352);
  m.sawmill = mill.build();
  m.saw = new Shape().made('metal', (s) => { for (let k = 0; k < 14; k++) {
    const a = (k / 14) * 6.283, b = ((k + 1) / 14) * 6.283, p = (t: number, r: number, z: number) => [Math.sin(t) * r, Math.cos(t) * r, z];
    s.tri([0, 0, 0.01], p(b, 0.2, 0.01), p(a, 0.24, 0.01), 0xc9d2d6).tri([0, 0, -0.01], p(a, 0.24, -0.01), p(b, 0.2, -0.01), 0xc9d2d6);
  } }).build();

  // A stepped pit, a crusher on legs and a jib over cut blocks
  const dig = new Shape().box(0, 0, 0, 1.94, 0.05, 1.94, 0x857c6c).box(-0.42, 0.05, -0.42, 1.02, 0.16, 1.02, 0x9f9686).box(-0.42, 0.06, -0.42, 0.8, 0.16, 0.8, 0x5d564b);
  for (const [x, z] of [[0.34, -0.72], [0.86, -0.72], [0.34, -0.26], [0.86, -0.26]]) dig.box(x, 0.05, z, 0.07, 0.6, 0.07, C.steelDark);
  dig.box(0.6, 0.62, -0.49, 0.7, 0.42, 0.62, C.mustard, C.steelDark).prism(0.6, 1.04, -0.49, 0.2, 0.36, 0.2, 4, C.steel, C.coal).box(0.6, 0.34, -0.1, 0.18, 0.05, 0.66, C.coal);
  dig.box(-0.5, 0.05, 0.56, 0.24, 0.14, 0.24, C.steelDark).prism(-0.5, 0.19, 0.56, 0.05, 0.04, 1.35, 6, C.mustard).box(-0.18, 1.5, 0.56, 1.0, 0.07, 0.07, C.mustard).box(-0.74, 1.42, 0.56, 0.2, 0.18, 0.16, C.steelDark)
    .box(0.24, 0.9, 0.56, 0.015, 0.6, 0.015, C.coal).box(0.24, 0.74, 0.56, 0.24, 0.17, 0.2, 0xcfc8b8);
  for (let k = 0; k < 7; k++) dig.box(0.1 + (k % 4) * 0.24, 0.05 + (k > 3 ? 0.16 : 0), 0.78 - (k % 2) * 0.015, 0.21, 0.155, 0.21, k % 3 ? 0xbab3a3 : 0xcfc8b8);
  dig.made('gravel', () => { for (let k = 0; k < 6; k++) dig.blob(0.62 + (hash01(k) - 0.5) * 0.44, 0.05, 0.24 + (hash01(k + 9) - 0.5) * 0.2, 0.09 + hash01(k + 5) * 0.06, 0.7, k % 2 ? 0x8f877a : 0xa39c8d, k, 0); });
  m.quarry = dig.build();

  // Three canvas tents round a cooking fire, a lookout with a flag, and crates by the road
  const tents = new Shape().box(0, 0, 0, 1.94, 0.03, 1.94, 0x8a7350);
  for (const [x, z, w, tint] of [[-0.5, -0.5, 0.8, 0xe3d3ab], [0.42, -0.56, 0.66, 0xcdb583], [-0.56, 0.48, 0.62, 0xd9c69a]]) {
    const h = w * 0.72, d = w * 0.62;
    tents.quad([x - w / 2, 0.03, z + d], [x, h, z + d], [x, h, z - d], [x - w / 2, 0.03, z - d], tint).quad([x, h, z + d], [x + w / 2, 0.03, z + d], [x + w / 2, 0.03, z - d], [x, h, z - d], tint)
      .tri([x - w / 2, 0.03, z + d], [x + w / 2, 0.03, z + d], [x, h, z + d], 0xb79c6a).tri([x + w / 2, 0.03, z - d], [x - w / 2, 0.03, z - d], [x, h, z - d], 0xb79c6a)
      .tri([x - w * 0.14, 0.035, z + d + 0.006], [x + w * 0.14, 0.035, z + d + 0.006], [x, h * 0.72, z + d + 0.006], 0x2a211a);
  }
  tents.prism(0.06, 0.03, 0.2, 0.13, 0.12, 0.05, 8, 0x6f6a62).prism(0.06, 0.07, 0.2, 0.07, 0, 0.16, 5, 0xff8a2a, 0xff8a2a, -3);
  for (const [x, z] of [[0.42, 0.36], [0.82, 0.36], [0.42, 0.76], [0.82, 0.76]]) tents.box(x, 0.03, z, 0.05, 0.95, 0.05, 0x6b4629);
  tents.box(0.62, 0.95, 0.56, 0.54, 0.05, 0.54, 0x8f6540).box(0.62, 1.0, 0.8, 0.54, 0.16, 0.03, 0x7a5434).box(0.62, 1.0, 0.32, 0.54, 0.16, 0.03, 0x7a5434).box(0.37, 1.0, 0.56, 0.03, 0.16, 0.5, 0x7a5434).box(0.87, 1.0, 0.56, 0.03, 0.16, 0.5, 0x7a5434)
    .prism(0.62, 1.35, 0.56, 0.44, 0, 0.26, 4, 0xcdb583).box(0.42, 1.0, 0.36, 0.03, 0.36, 0.03, 0x6b4629).box(0.82, 1.0, 0.76, 0.03, 0.36, 0.03, 0x6b4629).prism(0.62, 1.6, 0.56, 0.015, 0.012, 0.5, 4, C.steelDark)
    .quad([0.62, 1.86, 0.56], [0.95, 1.88, 0.56], [0.95, 2.05, 0.56], [0.62, 2.08, 0.56], C.mustard).quad([0.95, 1.88, 0.56], [0.62, 1.86, 0.56], [0.62, 2.08, 0.56], [0.95, 2.05, 0.56], C.mustard)
    .box(0, 0.03, 0.76, 0.2, 0.18, 0.2, 0x7a5434).box(0.02, 0.21, 0.76, 0.16, 0.14, 0.16, 0x8f6540).prism(-0.18, 0.03, 0.8, 0.08, 0.08, 0.2, 8, 0x5d6b74);
  m.camp = tents.build();

  // A headframe with its winding wheel, an engine shed, and rust-red ore in a cart and a heap
  const shaft = new Shape().box(0, 0, 0, 1.94, 0.05, 1.94, 0x6f6154).box(-0.4, 0.05, -0.36, 0.8, 0.14, 0.8, 0x857c6c).box(-0.4, 0.06, -0.36, 0.56, 0.14, 0.56, 0x15110f);
  for (const [x, z] of [[-0.7, -0.66], [-0.1, -0.66], [-0.7, -0.06], [-0.1, -0.06]]) {
    // Legs lean in towards the wheel.
    for (let q = 0; q < 5; q++) shaft.box(x + (-0.4 - x) * q * 0.13, 0.05 + q * 0.28, z + (-0.36 - z) * q * 0.13, 0.08, 0.3, 0.08, 0x7a5434);
  }
  shaft.box(-0.4, 0.62, -0.36, 0.52, 0.05, 0.52, 0x5d3d24).box(-0.4, 1.42, -0.36, 0.42, 0.06, 0.42, 0x5d3d24).box(-0.4, 0.2, -0.36, 0.015, 1.3, 0.015, C.coal)
    .made('metal', (s) => { for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.283; s.box(-0.4, 1.68 + Math.cos(a) * 0.2, -0.36 + Math.sin(a) * 0.2, 0.06, 0.08, 0.1, C.steelDark); } })
    .box(-0.4, 1.7, -0.36, 0.05, 0.04, 0.4, C.steel).box(-0.4, 1.52, -0.36, 0.05, 0.42, 0.05, C.steel)
    .box(0.55, 0.05, -0.5, 0.7, 0.5, 0.72, 0x9a5a3c, 0x6f6a62).roof(0.55, 0.55, -0.5, 0.8, 0.24, 0.82, 0x4d565b, 0x9a5a3c).box(0.55, 0.05, -0.13, 0.26, 0.34, 0.02, C.coal).prism(0.8, 0.6, -0.72, 0.06, 0.05, 0.5, 7, C.steelDark, C.coal)
    .box(-0.05, 0.05, 0.5, 1.7, 0.02, 0.03, C.steel).box(-0.05, 0.05, 0.72, 1.7, 0.02, 0.03, C.steel);
  for (let k = 0; k < 7; k++) shaft.box(-0.8 + k * 0.25, 0.045, 0.61, 0.07, 0.015, 0.34, 0x5d3d24);
  for (const x of [-0.45, 0.02]) shaft.box(x, 0.1, 0.61, 0.32, 0.17, 0.24, C.steelDark).made('gravel', (s) => { for (let k = 0; k < 4; k++) s.blob(x - 0.09 + (k % 2) * 0.17, 0.27, 0.56 + (k > 1 ? 0.1 : 0), 0.085, 0.8, k % 2 ? 0xa8512c : 0x8a4527, k, 0); });
  shaft.made('gravel', () => { for (let k = 0; k < 9; k++) shaft.blob(0.62 + (hash01(k + 3) - 0.5) * 0.46, 0.05 + (k > 5 ? 0.13 : 0), 0.4 + (hash01(k + 14) - 0.5) * 0.5, 0.1 + hash01(k + 8) * 0.08, 0.75, pick([0xa8512c, 0x8a4527, 0x7b8a94], k * 3), k + 5, 0); });
  m.mine = shaft.build();

  // A red barn, a silo, bales and a rail fence
  const barn = new Shape().box(0, 0, 0, 1.94, 0.04, 1.94, 0x8c7a52).box(-0.3, 0.04, -0.36, 1.1, 0.56, 0.9, 0xa63a2c, 0x7d3024).roof(-0.3, 0.6, -0.36, 1.22, 0.48, 1.02, 0x5c5a57, 0xa63a2c)
    .box(-0.3, 0.04, 0.1, 0.42, 0.42, 0.02, C.white).box(-0.3, 0.06, 0.112, 0.36, 0.37, 0.012, 0x8a2f24).box(-0.3, 0.04, 0.12, 0.03, 0.42, 0.01, C.white).box(-0.3, 0.66, 0.1, 0.18, 0.18, 0.02, C.white).box(-0.3, 0.69, 0.112, 0.11, 0.11, 0.01, C.coal)
    .made('metal', (s) => s.prism(0.6, 0.04, -0.5, 0.25, 0.25, 1.1, 12, 0xcfd4d2).prism(0.6, 1.14, -0.5, 0.26, 0.05, 0.2, 12, 0x9fa9ab))
    .box(0.36, 0.04, 0.62, 0.34, 0.2, 0.2, 0xd9b04a).box(0.72, 0.04, 0.62, 0.3, 0.2, 0.2, 0xcfa440).box(0.52, 0.24, 0.62, 0.32, 0.18, 0.19, 0xe0bb58)
    .box(-0.6, 0.12, 0.62, 0.26, 0.17, 0.3, 0x3f7f3a).box(-0.6, 0.29, 0.54, 0.2, 0.15, 0.14, 0x1d2a30).box(-0.6, 0.04, 0.5, 0.36, 0.2, 0.2, 0x15181a).box(-0.6, 0.04, 0.76, 0.3, 0.12, 0.12, 0x15181a).prism(-0.52, 0.29, 0.72, 0.018, 0.018, 0.14, 5, C.coal);
  for (let k = 0; k < 9; k++) barn.box(-0.94 + k * 0.235, 0.04, 0.94, 0.035, 0.2, 0.035, 0xe9e2d2);
  barn.box(0, 0.17, 0.94, 1.9, 0.025, 0.02, 0xe9e2d2).box(0, 0.09, 0.94, 1.9, 0.025, 0.02, 0xe9e2d2);
  m.farm = barn.build();

  // A saw-toothed casting hall with a furnace glowing in its mouth, twin stacks, and finished shells on the apron
  const cast = new Shape().box(0, 0, 0, 1.94, 0.05, 1.94, 0x5e5a54).box(-0.12, 0.05, -0.38, 1.6, 0.62, 1.06, 0x8a4a38, 0x4d565b);
  for (let k = 0; k < 4; k++) {
    const x = -0.72 + k * 0.4;
    cast.quad([x - 0.2, 0.67, 0.15], [x + 0.2, 0.67, 0.15], [x + 0.2, 0.67, -0.91], [x - 0.2, 0.67, -0.91], C.steelDark)
      .quad([x - 0.2, 0.67, 0.15], [x + 0.18, 0.92, 0.15], [x + 0.18, 0.92, -0.91], [x - 0.2, 0.67, -0.91], 0x5d6b74).quad([x + 0.18, 0.92, 0.15], [x + 0.2, 0.67, 0.15], [x + 0.2, 0.67, -0.91], [x + 0.18, 0.92, -0.91], 0xffb45a, 0xffb45a)
      .tri([x - 0.2, 0.67, 0.15], [x + 0.2, 0.67, 0.15], [x + 0.18, 0.92, 0.15], 0x8a4a38).tri([x + 0.2, 0.67, -0.91], [x - 0.2, 0.67, -0.91], [x + 0.18, 0.92, -0.91], 0x8a4a38);
  }
  cast.box(-0.42, 0.05, 0.16, 0.44, 0.44, 0.04, C.coal).box(-0.42, 0.07, 0.185, 0.32, 0.32, 0.012, 0xff7a1e, 0xff7a1e, -3).box(0.3, 0.05, 0.16, 0.36, 0.4, 0.03, C.steelDark)
    .prism(0.78, 0.05, -0.7, 0.13, 0.09, 1.7, 10, 0x9a5a45, C.coal).prism(0.78, 0.05, -0.32, 0.13, 0.09, 1.45, 10, 0x9a5a45, C.coal).prism(0.78, 1.62, -0.7, 0.105, 0.1, 0.06, 10, C.white).prism(0.78, 1.38, -0.32, 0.105, 0.1, 0.06, 10, C.white)
    .prism(-0.42, 0.05, 0.52, 0.12, 0.16, 0.22, 9, C.steelDark, 0xff8a2a).prism(-0.42, 0.265, 0.52, 0.13, 0.13, 0.012, 9, 0xff9a30, 0xff9a30, -3);
  for (let k = 0; k < 10; k++) cast.prism(0.16 + (k % 5) * 0.14, 0.05, 0.5 + (k > 4 ? 0.2 : 0), 0.05, 0.05, 0.16, 7, 0xc99a3e).prism(0.16 + (k % 5) * 0.14, 0.21, 0.5 + (k > 4 ? 0.2 : 0), 0.05, 0.006, 0.1, 7, C.steelDark);
  m.foundry = cast.build();

  // Ore breaking through the turf
  const seam = new Shape();
  seam.made('rock', () => { for (let k = 0; k < 6; k++) seam.blob((hash01(k + 40) - 0.5) * 0.66, 0.01, (hash01(k + 61) - 0.5) * 0.66, 0.1 + hash01(k + 80) * 0.13, 0.75, pick([0x9c4a28, 0x74422e, 0xb8622f], k * 7 + 1), k + 30, 0); });
  seam.made('metal', () => { for (let k = 0; k < 4; k++) seam.blob((hash01(k + 45) - 0.5) * 0.5, 0.1, (hash01(k + 66) - 0.5) * 0.5, 0.05, 0.9, 0x9fb4c0, k + 50, 0); });
  m.seam = seam.build();

  // One tile of crops in rows. The tint says what is growing.
  const crop = new Shape();
  crop.made('leaf', () => { for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) {
    const x = -0.375 + r * 0.25, z = -0.42 + k * 0.167, h = 0.12 + hash01(r * 7 + k) * 0.06, a = hash01(r * 11 + k * 3) * 1.4;
    for (const t of [a, a + 1.6]) {
      const dx = Math.cos(t) * 0.09, dz = Math.sin(t) * 0.09;
      crop.tri([x - dx, 0, z - dz], [x + dx, 0, z + dz], [x + dx * 0.3, h, z + dz * 0.3], 0xf4f0d8).tri([x + dx, 0, z + dz], [x - dx, 0, z - dz], [x + dx * 0.3, h, z + dz * 0.3], 0xf4f0d8);
    }
  } });
  m.crop = crop.build();

  // A lawn with paths, a pond, benches and a few trees
  const green = new Shape().box(0, 0, 0, 0.96, 0.035, 0.96, 0x9a958c).box(-0.26, 0.035, -0.26, 0.38, 0.02, 0.38, 0x6fae4a).box(0.26, 0.035, -0.26, 0.38, 0.02, 0.38, 0x7ab552).box(-0.26, 0.035, 0.26, 0.38, 0.02, 0.38, 0x7ab552).box(0.26, 0.035, 0.26, 0.38, 0.02, 0.38, 0x6fae4a);
  green.prism(0, 0.035, 0, 0.13, 0.13, 0.07, 10, 0xcfc8b8, 0x4f9db5).prism(0, 0.1, 0, 0.03, 0.02, 0.12, 6, 0xe9e2d2, 0xbfe4ee)
    .prism(-0.28, 0.05, -0.28, 0.025, 0.018, 0.24, 5, 0x5b3d2a).crown(-0.28, 0.42, -0.28, 0.17, 1, 0x558237, 11, 16)
    .prism(0.29, 0.05, 0.27, 0.025, 0.018, 0.2, 5, 0x5b3d2a).crown(0.29, 0.37, 0.27, 0.16, 1, 0x618f3e, 12, 16)
    .prism(0.3, 0.05, -0.3, 0.02, 0.014, 0.18, 5, 0xddd8cb).crown(0.3, 0.33, -0.3, 0.12, 1.2, 0xc58a3a, 13, 12)
    .box(-0.27, 0.055, 0.12, 0.2, 0.05, 0.05, 0x7a5434).box(0.12, 0.055, 0.29, 0.05, 0.05, 0.2, 0x7a5434);
  for (let k = 0; k < 7; k++) green.blob(-0.4 + (k % 4) * 0.09, 0.07, 0.36 + (k > 3 ? 0.06 : 0), 0.03, 1, pick([0xe05a6a, 0xf0c040, 0xf4f0e6], k * 7), k, 0);
  m.park = green.build();

  // Red doors, a practice tower with a light on top, and an engine on the apron
  m.fire = new Shape().box(0, 0, 0, 1.94, 0.05, 1.94, C.stone).box(-0.2, 0.05, -0.24, 1.4, 0.72, 1.2, 0xa8452f, 0x6f6a62).box(-0.2, 0.77, -0.24, 1.46, 0.07, 1.26, 0xe9e2d2, 0x77716a)
    .box(-0.6, 0.05, 0.365, 0.4, 0.5, 0.03, 0xe9e2d2).box(-0.12, 0.05, 0.365, 0.4, 0.5, 0.03, 0xe9e2d2).box(0.34, 0.05, 0.365, 0.22, 0.42, 0.03, C.coal)
    .box(-0.6, 0.3, 0.385, 0.34, 0.03, 0.02, 0xc23b27).box(-0.12, 0.3, 0.385, 0.34, 0.03, 0.02, 0xc23b27).windows(-0.2, 0.84, -0.4, 0.8, 0.7, 4, 1, 0.26, 0.12).box(-0.2, 1.1, -0.4, 0.86, 0.05, 0.76, C.steelDark)
    .box(0.7, 0.05, -0.5, 0.42, 1.7, 0.42, 0xa8452f, 0x6f6a62).box(0.7, 1.4, -0.28, 0.2, 0.22, 0.02, C.coal).box(0.7, 1.75, -0.5, 0.5, 0.06, 0.5, 0xe9e2d2, 0x77716a).prism(0.7, 1.81, -0.5, 0.07, 0.06, 0.11, 8, 0xff3a22, 0xff3a22, -3)
    .box(-0.6, 0.12, 0.68, 0.24, 0.2, 0.46, 0xd2362a).box(-0.6, 0.2, 0.86, 0.22, 0.12, 0.12, 0x1d2a30).box(-0.6, 0.33, 0.62, 0.07, 0.035, 0.44, 0xcfd6d8).box(-0.6, 0.06, 0.8, 0.27, 0.09, 0.09, 0x15181a).box(-0.6, 0.06, 0.55, 0.27, 0.09, 0.09, 0x15181a).box(-0.6, 0.32, 0.82, 0.12, 0.03, 0.04, 0x4aa8ff, 0x4aa8ff, -3).build();

  // White wings either side of a glass front, with a lit cross and a landing pad
  m.clinic = new Shape().box(0, 0, 0, 1.94, 0.05, 1.94, C.stone).box(-0.1, 0.05, -0.36, 1.6, 0.5, 0.96, 0xf1efe8, 0xb9b4a8).windows(-0.1, 0.12, -0.36, 1.6, 0.96, 6, 1, 0.3, 0.14)
    .box(0.2, 0.55, -0.4, 0.96, 0.6, 0.8, 0xf1efe8, 0xb9b4a8).windows(0.2, 0.64, -0.4, 0.96, 0.8, 4, 1, 0.3, 0.16).box(0.2, 1.15, -0.4, 1.02, 0.05, 0.86, C.teal, 0x9fb7b5)
    .box(-0.42, 0.55, 0.06, 0.09, 0.3, 0.05, 0xff4a4a, 0xff4a4a, -2.4).box(-0.42, 0.655, 0.065, 0.3, 0.09, 0.05, 0xff4a4a, 0xff4a4a, -2.4)
    .box(-0.42, 0.05, 0.2, 0.5, 0.36, 0.18, 0x2c4a55).box(-0.42, 0.41, 0.22, 0.6, 0.04, 0.3, C.teal)
    .prism(0.5, 0.05, 0.56, 0.34, 0.34, 0.05, 14, 0x55636c, 0x5d6b74).box(0.42, 0.105, 0.56, 0.05, 0.006, 0.3, C.white).box(0.58, 0.105, 0.56, 0.05, 0.006, 0.3, C.white).box(0.5, 0.105, 0.56, 0.14, 0.006, 0.05, C.white)
    .box(-0.45, 0.1, 0.72, 0.2, 0.18, 0.36, C.white).box(-0.45, 0.17, 0.72, 0.205, 0.04, 0.3, 0xd2362a).box(-0.45, 0.06, 0.6, 0.23, 0.08, 0.08, 0x15181a).box(-0.45, 0.06, 0.84, 0.23, 0.08, 0.08, 0x15181a).build();

  // Two brick wings around a bell tower, with a painted yard
  m.school = new Shape().box(0, 0, 0, 1.94, 0.05, 1.94, 0x9b968a).box(0, 0.05, -0.42, 1.76, 0.62, 0.7, 0xb8705a, 0x8d887d).windows(0, 0.16, -0.42, 1.76, 0.7, 8, 1, 0.36, 0.13).roof(0, 0.67, -0.42, 1.86, 0.32, 0.8, 0x45606b, 0xb8705a)
    .box(0, 0.05, -0.02, 0.44, 0.9, 0.3, 0xe8d9bd, 0x8d887d).box(0, 0.05, 0.135, 0.2, 0.34, 0.02, 0x6b4426).prism(0, 0.95, -0.04, 0.2, 0.2, 0.3, 4, 0xe8d9bd).prism(0, 1.25, -0.04, 0.27, 0, 0.36, 4, 0x45606b).box(0, 0.62, 0.135, 0.14, 0.14, 0.02, 0xfff3cf, 0xfff3cf, -1.2)
    .box(0.52, 0.052, 0.52, 0.72, 0.008, 0.6, 0x5a8f6a).box(0.52, 0.062, 0.52, 0.02, 0.004, 0.6, C.white).box(-0.5, 0.052, 0.55, 0.7, 0.008, 0.5, 0x7ab552)
    .prism(-0.72, 0.06, 0.62, 0.025, 0.018, 0.22, 5, 0x5b3d2a).crown(-0.72, 0.42, 0.62, 0.17, 1, 0x618f3e, 21, 14).prism(-0.36, 0.05, 0.36, 0.012, 0.01, 1.05, 5, C.white).box(-0.27, 0.98, 0.36, 0.18, 0.11, 0.012, C.mustard).build();

  // Rows of stalls under striped awnings in front of an old hall
  const fair = new Shape().box(0, 0, 0, 1.94, 0.05, 1.94, 0xa59c8a).box(0, 0.05, -0.62, 1.7, 0.5, 0.52, 0xe8c9a0, 0x8d887d).roof(0, 0.55, -0.62, 1.8, 0.28, 0.6, C.clay, 0xe8c9a0);
  for (let k = 0; k < 5; k++) fair.box(-0.64 + k * 0.32, 0.05, -0.355, 0.2, 0.34, 0.02, 0x4a3427);
  for (let k = 0; k < 6; k++) {
    const x = -0.62 + (k % 3) * 0.62, z = k < 3 ? 0.06 : 0.62, tint = pick([0xd2452f, 0x2f8f8a, 0xe0ab3c, 0x8b5fb0], k * 5 + 2);
    fair.box(x, 0.05, z, 0.42, 0.16, 0.22, 0x8f6540);
    for (const [a, b] of [[-0.2, 0.13], [0.2, 0.13], [-0.2, -0.13], [0.2, -0.13]]) fair.box(x + a, 0.05, z + b, 0.02, 0.36, 0.02, 0x5d3d24);
    for (let q = 0; q < 5; q++) fair.quad([x - 0.23 + q * 0.092, 0.38, z + 0.19], [x - 0.138 + q * 0.092, 0.38, z + 0.19], [x - 0.138 + q * 0.092, 0.48, z - 0.17], [x - 0.23 + q * 0.092, 0.48, z - 0.17], q % 2 ? C.white : tint);
    for (let q = 0; q < 4; q++) fair.blob(x - 0.14 + q * 0.09, 0.23, z + 0.02, 0.035, 0.9, pick([0xd2452f, 0xe89a3a, 0x6fae4a, 0xf0d060], k * 4 + q), q, 0);
  }
  m.market = fair.build();

  // Twin sheds with timber and stone out on the apron
  const sheds = new Shape().box(0, 0, 0, 1.94, 0.06, 1.94, C.stoneDark);
  for (const x of [-0.46, 0.46]) sheds.box(x, 0.06, -0.24, 0.86, 0.62, 1.3, 0x9a5a45).roof(x, 0.68, -0.24, 0.92, 0.3, 1.38, C.steelDark, 0x9a5a45).box(x, 0.06, 0.415, 0.46, 0.44, 0.03, C.coal).box(x, 0.6, 0.42, 0.3, 0.1, 0.02, C.mustard);
  for (let k = 0; k < 3; k++) log(sheds, -0.74 + k * 0.17, 0.14, 0.68, 0.075, 0.4, k);
  for (let k = 0; k < 5; k++) sheds.box(0.3 + (k % 3) * 0.22, 0.06 + (k > 2 ? 0.14 : 0), 0.7, 0.19, 0.135, 0.22, k % 2 ? 0xcfc8b8 : 0xbab3a3);
  m.warehouse = sheds.build();

  const legs = (s: Shape, r: number, h: number) => {
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; s.prism(Math.sin(a) * r, 0, Math.cos(a) * r, 0.1, 0.07, h, 5, 0x5f6b70); }
    return s;
  };
  // A lookout on tall timber legs, a rack of cells with charge lights, and a long hut with a yard and a flag
  m.watch = legs(new Shape().prism(0, 0, 0, 0.46, 0.42, 0.1, 6, C.stoneDark, C.stone), 0.3, 1.9).box(0, 0.8, 0, 0.5, 0.04, 0.5, 0x7d5a34).box(0, 1.9, 0, 0.78, 0.06, 0.78, 0x7d5a34)
    .box(0, 1.96, 0.36, 0.78, 0.2, 0.04, 0x9a7448).box(0, 1.96, -0.36, 0.78, 0.2, 0.04, 0x9a7448).box(0.36, 1.96, 0, 0.04, 0.2, 0.7, 0x9a7448).box(-0.36, 1.96, 0, 0.04, 0.2, 0.7, 0x9a7448)
    .prism(0, 1.96, 0, 0.05, 0.05, 0.62, 6, C.steelDark).prism(0, 2.5, 0, 0.62, 0, 0.36, 4, C.teal).box(0, 2.18, 0.2, 0.2, 0.16, 0.24, C.steelDark).box(0, 2.19, 0.325, 0.16, 0.13, 0.02, 0xdff2ff, 0xdff2ff, -4).build();
  const cells = new Shape().box(0, 0, 0, 1.94, 0.06, 1.94, C.stoneDark).box(0, 0.06, -0.78, 1.7, 0.5, 0.26, C.steelDark, C.steel);
  for (let k = 0; k < 6; k++) {
    const x = -0.56 + (k % 3) * 0.56, z = -0.26 + (k > 2 ? 0.72 : 0);
    cells.prism(x, 0.06, z, 0.24, 0.24, 0.72, 10, 0x3d5a63, C.steelDark).prism(x, 0.3, z, 0.25, 0.25, 0.05, 10, C.mustard).prism(x, 0.78, z, 0.1, 0.1, 0.07, 8, 0xc97a35)
      .box(x, 0.46, z + 0.235, 0.12, 0.2, 0.03, C.spark, C.spark, -2.4);
  }
  m.battery = cells.box(-0.28, 0.83, -0.26, 0.5, 0.03, 0.05, 0xc97a35).box(0.28, 0.83, -0.26, 0.5, 0.03, 0.05, 0xc97a35).box(-0.28, 0.83, 0.46, 0.5, 0.03, 0.05, 0xc97a35).box(0.28, 0.83, 0.46, 0.5, 0.03, 0.05, 0xc97a35).build();
  m.barracks = new Shape().box(0, 0, 0, 1.94, 0.05, 1.94, 0xa08c68).box(0, 0.05, -0.45, 1.74, 0.56, 0.8, 0x6f7f56, 0x5c6a48).roof(0, 0.61, -0.45, 1.84, 0.34, 0.94, 0x4a5a3c, 0x6f7f56)
    .windows(0, 0.16, -0.45, 1.74, 0.8, 6, 1, 0.3, 0.13).box(0, 0.05, -0.03, 0.3, 0.4, 0.05, 0x4a3427)
    .prism(0.76, 0.05, 0.62, 0.03, 0.02, 1.5, 6, C.steel).box(0.55, 1.28, 0.62, 0.4, 0.24, 0.02, 0xc8452f)
    .box(-0.62, 0.05, 0.42, 0.44, 0.22, 0.3, 0x7a5434).box(-0.6, 0.27, 0.42, 0.3, 0.14, 0.22, 0x8f6540).box(-0.55, 0.05, 0.82, 0.7, 0.18, 0.14, 0xa5936a).box(0.1, 0.05, 0.82, 0.4, 0.18, 0.14, 0x94835c).build();
  // One of the militia: boots, coat, face, helmet and rifle
  m.trooper = new Shape().box(-0.05, 0, 0, 0.06, 0.16, 0.08, 0x2f3b44).box(0.05, 0, 0, 0.06, 0.16, 0.08, 0x2f3b44).prism(0, 0.15, 0, 0.1, 0.075, 0.2, 6, 0xffffff).box(0, 0.24, -0.085, 0.13, 0.12, 0.06, 0x7a5434)
    .prism(0, 0.35, 0, 0.05, 0.05, 0.07, 6, 0xd9a986).prism(0, 0.4, 0, 0.085, 0.04, 0.06, 8, 0xe0ab3c).box(0.07, 0.25, 0.12, 0.028, 0.035, 0.36, C.coal).build();
  // What a refit adds: heads for guns and mortars, and crowns for coils
  const flak = new Shape().box(0, 1.28, -0.06, 0.44, 0.24, 0.42, 0xa8482f, 0x7c3522).box(0, 1.52, -0.14, 0.22, 0.08, 0.22, 0x7c3522);
  for (const x of [-0.15, -0.05, 0.05, 0.15]) flak.box(x, x * x > 0.01 ? 1.36 : 1.44, 0.36, 0.045, 0.045, 0.5, C.coal).box(x, x * x > 0.01 ? 1.35 : 1.43, 0.58, 0.065, 0.065, 0.08, C.steel);
  m.flakhead = flak.build();
  m.longhead = new Shape().box(0, 1.28, -0.1, 0.32, 0.22, 0.5, 0x39434c, 0x2b343b).box(0, 1.36, 0.6, 0.075, 0.075, 1.0, C.coal).box(0, 1.35, 1.1, 0.12, 0.1, 0.14, C.steel).box(0, 1.35, 0.3, 0.13, 0.11, 0.3, C.steelDark)
    .box(0, 1.52, 0.02, 0.07, 0.07, 0.34, C.coal).box(0, 1.525, 0.2, 0.06, 0.06, 0.02, 0xff5a3c, 0xff5a3c, -4).build();
  const crown = (c: number) => { const s = new Shape(); for (let k = 0; k < 4; k++) { const a = k * 1.571; s.prism(Math.sin(a) * 0.3, 1.5, Math.cos(a) * 0.3, 0.035, 0.02, 0.36, 5, C.steel).prism(Math.sin(a) * 0.3, 1.84, Math.cos(a) * 0.3, 0.07, 0.03, 0.08, 6, c, c, -2.4); } return s.prism(0, 1.46, 0, 0.36, 0.36, 0.05, 10, 0x2f383c).build(); };
  m.stormcrown = crown(0x9a8cff);
  m.stuncrown = crown(0x7dffcf);
  m.firehead = mortarBarrel(0xb3402a, 1.05);
  m.greathead = mortarBarrel(0x2b343b, 1.45);

  m.band = new Shape().prism(0, 0.3, 0, 0.45, 0.43, 0.12, 8, C.mustard).build();
  m.turbine = new Shape().prism(0, 0, 0, 0.22, 0.2, 0.08, 8, C.stone).prism(0, 0.08, 0, 0.07, 0.04, 2.1, 6, C.white)
    .box(0, 2.12, 0.02, 0.12, 0.13, 0.3, C.white).build();
  const blades = new Shape();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), w = 0.055;
    const p = (r: number, o: number) => [s * r + c * o, c * r - s * o, 0];
    blades.quad(p(0.05, -w), p(0.05, w), p(0.95, 0.02), p(0.95, -0.02), C.white)
      .quad(p(0.05, w), p(0.05, -w), p(0.95, -0.02), p(0.95, 0.02), C.white);
  }
  m.blades = blades.build();
  m.coal = new Shape().box(0, 0, 0, 2.9, 0.08, 2.9, C.stoneDark).box(-0.5, 0.08, 0.3, 1.6, 1.1, 1.9, C.steel, C.steelDark)
    .windows(-0.5, 0.5, 0.3, 1.6, 1.9, 5, 1, 0.3, 0.18).box(0.75, 0.08, 0.7, 0.8, 0.6, 1.0, 0xb98a4e, C.steelDark)
    .prism(0.8, 0.08, -0.7, 0.55, 0.4, 1.5, 10, C.white, C.coal).prism(-0.9, 0.08, -1.05, 0.16, 0.11, 2.6, 8, C.brick, C.coal)
    .prism(-0.3, 0.08, -1.05, 0.16, 0.11, 2.6, 8, C.brick, C.coal).build();

  // The first walls are sharpened trunks, lashed to two rails
  const fence = new Shape(), bark = [0x7a5233, 0x86603c, 0x6b4629, 0x80583a];
  for (let k = 0; k < 6; k++) {
    const x = -0.417 + k * 0.1667, tall = 0.72 + hash01(k * 7) * 0.12;
    fence.prism(x, 0, 0, 0.088, 0.08, tall, 6, bark[k % 4]).prism(x, tall, 0, 0.08, 0, 0.17, 6, 0xc79a62);
  }
  for (const y of [0.26, 0.58]) fence.box(0, y, -0.1, 1, 0.07, 0.05, 0x5d3d24).box(0, y, 0.1, 1, 0.07, 0.05, 0x5d3d24);
  m.timber = fence.build();
  m.timberpost = new Shape().prism(0, 0, 0, 0.2, 0.17, 1.02, 7, 0x6b4629, 0xb98a55).prism(0, 0.9, 0, 0.2, 0.2, 0.06, 7, C.coal)
    .prism(0, 1.02, 0, 0.1, 0.13, 0.08, 7, 0x3a3532).prism(0, 1.08, 0, 0.09, 0, 0.2, 6, 0xff8a2a, 0xff8a2a, -2.5).build();
  m.timbergate = new Shape().prism(-0.42, 0, 0, 0.13, 0.11, 1.25, 7, 0x6b4629, 0xb98a55).prism(0.42, 0, 0, 0.13, 0.11, 1.25, 7, 0x6b4629, 0xb98a55)
    .box(0, 1.02, 0, 1.06, 0.12, 0.14, 0x5d3d24).box(0, 0.04, 0, 0.62, 0.74, 0.07, 0x86603c).box(0, 0.22, 0, 0.64, 0.06, 0.1, 0x5d3d24).box(0, 0.58, 0, 0.64, 0.06, 0.1, 0x5d3d24)
    .box(-0.42, 0.8, 0.15, 0.06, 0.1, 0.05, 0xff9a3a, 0xff9a3a, -2).box(0.42, 0.8, 0.15, 0.06, 0.1, 0.05, 0xff9a3a, 0xff9a3a, -2)
    .box(-0.42, 0.8, -0.15, 0.06, 0.1, 0.05, 0xff9a3a, 0xff9a3a, -2).box(0.42, 0.8, -0.15, 0.06, 0.1, 0.05, 0xff9a3a, 0xff9a3a, -2).build();

  // Stone walls sit on a battered base, with battlements either side of a walkway
  const wall = new Shape();
  wall.quad([-0.5, 0, 0.34], [0.5, 0, 0.34], [0.5, 0.3, 0.25], [-0.5, 0.3, 0.25], 0x6f6a62).quad([0.5, 0, -0.34], [-0.5, 0, -0.34], [-0.5, 0.3, -0.25], [0.5, 0.3, -0.25], 0x6f6a62)
    .box(0, 0.3, 0, 1, 0.5, 0.5, 0xa39c8d, 0x77716a).box(0, 0.74, 0, 1.0, 0.06, 0.58, 0x8b8579, 0x77716a);
  for (const z of [0.24, -0.24]) for (const x of [-0.375, -0.125, 0.125, 0.375]) wall.box(x, 0.8, z, 0.15, 0.17, 0.1, 0xada697);
  for (let k = 0; k < 9; k++) {
    // A few proud stones break up the flat face
    const x = hash01(k * 3) * 0.86 - 0.43, y = 0.34 + hash01(k * 5) * 0.32, side = k % 2 ? 0.252 : -0.252;
    wall.box(x, y, side, 0.13, 0.07, 0.02, k % 3 ? 0x918a7c : 0xbab3a3);
  }
  m.wall = wall.build();
  m.wallpost = new Shape().box(0, 0, 0, 0.78, 0.3, 0.78, 0x6f6a62).box(0, 0.3, 0, 0.68, 0.72, 0.68, 0xa39c8d, 0x77716a).box(0, 1.0, 0, 0.8, 0.08, 0.8, 0x8b8579, 0x77716a)
    .box(0.31, 1.08, 0.31, 0.16, 0.16, 0.16, 0xada697).box(-0.31, 1.08, 0.31, 0.16, 0.16, 0.16, 0xada697).box(0.31, 1.08, -0.31, 0.16, 0.16, 0.16, 0xada697).box(-0.31, 1.08, -0.31, 0.16, 0.16, 0.16, 0xada697)
    .prism(0, 1.08, 0, 0.13, 0.17, 0.14, 7, 0x3a3532).prism(0, 1.2, 0, 0.12, 0, 0.24, 6, 0xff8a2a, 0xff8a2a, -2.5).build();
  m.gate = new Shape().box(-0.42, 0, 0, 0.3, 1.35, 0.72, 0xa39c8d, 0x77716a).box(0.42, 0, 0, 0.3, 1.35, 0.72, 0xa39c8d, 0x77716a)
    .box(0, 0.86, 0, 0.62, 0.3, 0.56, 0x8b8579).box(-0.42, 1.35, 0.2, 0.14, 0.16, 0.14, 0xada697).box(0.42, 1.35, 0.2, 0.14, 0.16, 0.14, 0xada697)
    .box(-0.42, 1.35, -0.2, 0.14, 0.16, 0.14, 0xada697).box(0.42, 1.35, -0.2, 0.14, 0.16, 0.14, 0xada697).box(0, 0.04, 0, 0.6, 0.8, 0.08, 0x6b4426)
    .box(0, 0.24, 0, 0.62, 0.05, 0.11, C.coal).box(0, 0.6, 0, 0.62, 0.05, 0.11, C.coal)
    .box(-0.42, 0.8, 0.38, 0.06, 0.1, 0.05, 0xff9a3a, 0xff9a3a, -2).box(0.42, 0.8, 0.38, 0.06, 0.1, 0.05, 0xff9a3a, 0xff9a3a, -2)
    .box(-0.42, 0.8, -0.38, 0.06, 0.1, 0.05, 0xff9a3a, 0xff9a3a, -2).box(0.42, 0.8, -0.38, 0.06, 0.1, 0.05, 0xff9a3a, 0xff9a3a, -2).build();

  m.gun = legs(new Shape().prism(0, 0, 0, 0.5, 0.46, 0.14, 8, 0x6f6a62, 0x8b8579).prism(0, 0.14, 0, 0.33, 0.27, 0.95, 8, 0xa39c8d), 0.36, 0.95)
    .prism(0, 0.5, 0, 0.32, 0.32, 0.05, 8, C.steelDark).prism(0, 1.05, 0, 0.36, 0.48, 0.1, 8, C.steelDark).prism(0, 1.15, 0, 0.48, 0.48, 0.1, 8, 0x59656a, C.steel)
    .prism(0, 1.25, 0, 0.2, 0.2, 0.04, 8, C.coal).build();
  m.gunhead = new Shape().box(0, 1.28, -0.06, 0.36, 0.22, 0.44, C.teal, 0x23706b).box(0, 1.5, -0.1, 0.2, 0.08, 0.26, 0x23706b).box(0.23, 1.3, -0.08, 0.1, 0.18, 0.26, C.mustard).box(-0.23, 1.3, -0.08, 0.1, 0.18, 0.26, C.steelDark)
    .box(-0.09, 1.36, 0.42, 0.055, 0.055, 0.56, C.coal).box(0.09, 1.36, 0.42, 0.055, 0.055, 0.56, C.coal).box(-0.09, 1.345, 0.68, 0.085, 0.085, 0.1, C.steelDark).box(0.09, 1.345, 0.68, 0.085, 0.085, 0.1, C.steelDark)
    .prism(0.2, 1.42, 0.2, 0.05, 0.05, 0.1, 8, C.mustard).box(0, 1.33, 0.2, 0.3, 0.12, 0.1, 0x59656a).box(0.25, 1.5, -0.12, 0.05, 0.05, 0.2, C.coal).prism(-0.14, 1.5, -0.2, 0.012, 0.006, 0.4, 4, C.coal)
    .box(-0.09, 1.35, 0.35, 0.08, 0.08, 0.05, C.steel).box(0.09, 1.35, 0.35, 0.08, 0.08, 0.05, C.steel).box(-0.09, 1.35, 0.48, 0.08, 0.08, 0.05, C.steel).box(0.09, 1.35, 0.48, 0.08, 0.08, 0.05, C.steel)
    .box(0, 1.6, 0.02, 0.1, 0.08, 0.1, C.coal).box(0, 1.605, 0.075, 0.08, 0.06, 0.02, 0xdff2ff, 0xdff2ff, -4).build();
  const arc = new Shape().prism(0, 0, 0, 0.5, 0.42, 0.18, 6, 0x6f6a62, 0x8b8579).prism(0, 0.18, 0, 0.36, 0.2, 0.3, 6, C.steelDark).prism(0, 0.45, 0, 0.11, 0.08, 1.15, 8, 0x2f383c);
  for (let k = 0; k < 6; k++) arc.prism(0, 0.55 + k * 0.15, 0, 0.27 - k * 0.022, 0.27 - k * 0.022, 0.05, 10, 0xc97a35, 0xe0a052);
  for (let k = 0; k < 3; k++) { const a = k * 2.094; arc.prism(Math.sin(a) * 0.34, 0.15, Math.cos(a) * 0.34, 0.045, 0.03, 0.75, 5, C.steel).prism(Math.sin(a) * 0.34, 0.9, Math.cos(a) * 0.34, 0.055, 0.02, 0.1, 6, C.spark, C.spark, -1.5); }
  m.arc = arc.prism(0, 1.5, 0, 0.09, 0.2, 0.12, 10, C.spark, C.spark, -2).prism(0, 1.62, 0, 0.2, 0.2, 0.08, 10, C.spark, C.spark, -2).prism(0, 1.7, 0, 0.2, 0.07, 0.12, 10, C.spark, C.spark, -2).build();
  const pit = new Shape().prism(0, 0, 0, 0.5, 0.47, 0.16, 10, 0x6f6a62, 0x57524c);
  for (let k = 0; k < 10; k++) { const a = (k / 10) * 6.283; pit.blob(Math.sin(a) * 0.42, 0.22, Math.cos(a) * 0.42, 0.13, 0.62, k % 2 ? 0xa5936a : 0x94835c, k, 0); if (k % 2) pit.blob(Math.sin(a) * 0.42, 0.35, Math.cos(a) * 0.42, 0.12, 0.6, 0x9c8a62, k + 20, 0); }
  m.mortar = pit.build();
  m.mortarhead = mortarBarrel();
  m.lamp = new Shape().prism(0, 0, 0, 0.022, 0.014, 0.62, 5, 0x2f383c).box(0.07, 0.6, 0, 0.17, 0.02, 0.03, 0x2f383c).box(0.13, 0.575, 0, 0.07, 0.025, 0.045, 0xffd08a, 0x2f383c, -3).build();

  // The hive: ribbed spines curling around a burning core
  const nest = new Shape().prism(0, 0, 0, 1.3, 0.8, 0.7, 9, 0x2a1026).prism(0, 0.7, 0, 0.8, 0.5, 0.9, 9, 0x3a1434).prism(0, 1.6, 0, 0.5, 0.0, 0.7, 9, 0xff2f86, 0xff2f86, -2.4)
    .prism(0, 0.62, 0, 0.9, 0.8, 0.12, 9, 0xff2f86, 0xff2f86, -1.6).prism(0, 1.15, 0, 0.72, 0.64, 0.08, 9, 0xff2f86, 0xff2f86, -1.6);
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * 6.283, tall = 1.5 + hash01(k) * 1.6;
    let x = Math.sin(a) * 1.15, z = Math.cos(a) * 1.15, y = 0, r = 0.2;
    for (let q = 0; q < 5; q++) {
      const nr = r * 0.72, lean = q < 2 ? 0.06 : -0.24;
      nest.prism(x, y, z, r, nr, tall / 5 + 0.04, 5, q % 2 ? 0x4a1c40 : 0x35122e);
      if (q === 2) nest.prism(x, y, z, r * 1.08, r, 0.07, 5, 0xff2f86, 0xff2f86, -1.4);
      x += Math.sin(a) * lean; z += Math.cos(a) * lean; y += tall / 5; r = nr;
    }
  }
  m.nest = nest.build();
  m.spire = new Shape().prism(0, 0, 0, 0.26, 0.15, 0.6, 5, 0x35122e).prism(0.03, 0.6, 0, 0.15, 0, 1.0, 5, 0x54203f).prism(0.02, 0.56, 0, 0.165, 0.15, 0.07, 5, 0xff2f86, 0xff2f86, -1.4)
    .prism(0.28, 0, 0.12, 0.15, 0, 0.8, 5, 0x4a1c40).blob(-0.24, 0.08, 0.1, 0.15, 0.8, 0x54203f, 3, 0).build();

  // Trees, each with a plain cousin for the far view
  const pine = new Shape().prism(0, 0, 0, 0.06, 0.03, 0.9, 5, 0x5b3d2a);
  [0x2b5430, 0x2f5a33, 0x376537, 0x3f723f, 0x4a8048].forEach((c, k) => pine.boughs(0.2 + k * 0.21, 0.43 - k * 0.075, 0.3 - k * 0.01, 9 - k, c, k * 17 + 3));
  m.pine = pine.build();
  m.oak = new Shape().prism(0, 0, 0, 0.07, 0.045, 0.42, 6, 0x5b3d2a).prism(0.05, 0.3, 0.02, 0.035, 0.02, 0.25, 4, 0x5b3d2a)
    .crown(0, 0.66, 0, 0.3, 0.85, 0x558237, 1, 26).crown(0.21, 0.5, 0.1, 0.19, 0.85, 0x4b7531, 2, 13).crown(-0.18, 0.54, -0.13, 0.2, 0.85, 0x618f3e, 3, 13).build();
  m.birch = new Shape().prism(0, 0, 0, 0.035, 0.022, 0.7, 5, 0xddd8cb).crown(0, 0.86, 0, 0.2, 1.4, 0x8ea33c, 5, 20).crown(0.1, 0.6, 0.05, 0.14, 1.1, 0x7d9636, 6, 10).build();
  m.pineFar = new Shape().prism(0, 0.1, 0, 0.36, 0, 1.15, 4, 0x3a6a3b).build();
  // Crown and trunk without the caps nobody can see.
  const oak = new Shape(), ring = (k: number, r: number, y: number, n: number) => [Math.sin((k / n) * 6.28318) * r, y, Math.cos((k / n) * 6.28318) * r];
  for (let k = 0; k < 5; k++)
    oak.quad(ring(k, 0.24, 0.25, 5), ring(k + 1, 0.24, 0.25, 5), ring(k + 1, 0.32, 0.5, 5), ring(k, 0.32, 0.5, 5), 0x4b7531).tri(ring(k, 0.32, 0.5, 5), ring(k + 1, 0.32, 0.5, 5), [0, 0.9, 0], 0x5a8739);
  for (let k = 0; k < 3; k++) oak.quad(ring(k, 0.05, 0, 3), ring(k + 1, 0.05, 0, 3), ring(k + 1, 0.04, 0.3, 3), ring(k, 0.04, 0.3, 3), 0x5b3d2a);
  m.oakFar = oak.build();

  m.ruin = ruin().build();
  m.rubble = rubble().build();
  // Someone out for a walk: shoes to hat in a dozen faces
  m.walker = new Shape().prism(0, 0, 0, 0.022, 0.036, 0.07, 4, 0x2f3b44).prism(0, 0.07, 0, 0.042, 0.025, 0.078, 5, 0xfffffe).prism(0, 0.146, 0, 0.026, 0.02, 0.042, 5, 0xd9a986, 0x4a3427).build();
  m.car = new Shape().box(0, 0.035, 0, 0.14, 0.065, 0.3, 0xffffff).box(0, 0.1, -0.02, 0.12, 0.055, 0.16, 0x1d2a30)
    .box(0, 0.15, -0.02, 0.11, 0.012, 0.13, 0xffffff).box(0.045, 0.055, 0.152, 0.03, 0.025, 0.01, 0xfff0c8, 0xfff0c8, -5).box(-0.045, 0.055, 0.152, 0.03, 0.025, 0.01, 0xfff0c8, 0xfff0c8, -5)
    .box(0.045, 0.06, -0.152, 0.03, 0.02, 0.01, 0xff2418, 0xff2418, -3).box(-0.045, 0.06, -0.152, 0.03, 0.02, 0.01, 0xff2418, 0xff2418, -3)
    .box(0, 0.015, 0.09, 0.15, 0.045, 0.05, 0x15181a).box(0, 0.015, -0.09, 0.15, 0.045, 0.05, 0x15181a)
    // The dark underneath, standing in for a shadow that could not keep up
    .quad([-0.1, -0.012, 0.18], [0.1, -0.012, 0.18], [0.1, -0.012, -0.18], [-0.1, -0.012, -0.18], 0x0b0c0e).build();
  return m;
}

/** A trunk lying along z, eight-sided, with pale cut ends. */
function log(s: Shape, x: number, y: number, z: number, r: number, long: number, n: number) {
  const at = (k: number, e: number) => [x + Math.sin((k / 8) * 6.2832) * r, y + Math.cos((k / 8) * 6.2832) * r, z + (e * long) / 2], bark = n % 2 ? 0x6b4629 : 0x7d5636;
  for (let k = 0; k < 8; k++) s.quad(at(k + 1, 1), at(k, 1), at(k, -1), at(k + 1, -1), bark).tri([x, y, z + long / 2], at(k + 1, 1), at(k, 1), 0xd9b07a).tri([x, y, z - long / 2], at(k, -1), at(k + 1, -1), 0xd9b07a);
}

function mortarBarrel(paint = COLORS.steelDark, big = 1): THREE.BufferGeometry {
  const s = new Shape().prism(0, 0, 0, 0.17 * big, 0.14 * big, 0.75 * big, 8, paint, COLORS.coal).prism(0, 0.6 * big, 0, 0.16 * big, 0.16 * big, 0.06, 8, COLORS.steel);
  const g = s.build();
  g.rotateX(0.6);
  g.translate(0, 0.28, -0.12);
  return g;
}

export const SINGLE_MODELS: Partial<Record<Kind, string[]>> = {
  hall: ['hall'], camp: ['camp'], outpost: ['outpost'], turbine: ['turbine'], coal: ['coal'], depot: ['depot'], gate: ['gate'],
  mine: ['mine'], farm: ['farm'], foundry: ['foundry'], sawmill: ['sawmill'], quarry: ['quarry'], warehouse: ['warehouse'], park: ['park'], fire: ['fire'], clinic: ['clinic'], school: ['school'], market: ['market'],
  watch: ['watch'], battery: ['battery'], barracks: ['barracks'],
  gun: ['gun'], arc: ['arc'], mortar: ['mortar'],
};
