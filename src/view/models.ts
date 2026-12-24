import type * as THREE from 'three';
import type { Kind } from '../sim/config';
import { Shape } from './geometry';

export const COLORS = {
  grass: 0x8fb25a, grassDark: 0x7fa550, forest: 0x648f4a, sand: 0xd6c48f, rock: 0x9a958c, rockHigh: 0xc9c5bb,
  waterDeep: 0x3f87a3, water: 0x4f9db5, ford: 0x8fbfae, blight: 0x4a2a45,
  road: 0x565b60, kerb: 0xb9b3a4, dash: 0xe9e2cc,
  plaster: 0xf3e9d6, clay: 0xc8623f, clayDark: 0xa94c33, brick: 0xb8705a, stone: 0xb7b1a3, stoneDark: 0x8d887d,
  steel: 0x7d8b93, steelDark: 0x55636c, teal: 0x2f8f8a, mustard: 0xe0ab3c, white: 0xf7f5ee, coal: 0x3b3a3c,
  home: 0x6cbf5f, shop: 0x4d9fd6, work: 0xe3b23c, hive: 0x7a1f4d, spark: 0x8fe9ff,
};
const C = COLORS;

type Models = Record<string, THREE.BufferGeometry>;

/** Zoned buildings have three levels with two looks each, so streets do not repeat too obviously. */
export function makeModels(): Models {
  const m: Models = {};

  m.home1a = new Shape().box(0, 0, 0, 0.62, 0.34, 0.5, C.plaster).windows(0, 0.12, 0, 0.62, 0.5, 2, 1, 0.2, 0.11)
    .roof(0, 0.34, 0, 0.74, 0.27, 0.62, C.clay, C.plaster).box(0.18, 0.44, -0.12, 0.09, 0.24, 0.09, C.brick)
    .box(0, 0, 0.27, 0.12, 0.22, 0.03, C.clayDark).build();
  m.home1b = new Shape().box(-0.08, 0, 0, 0.5, 0.38, 0.56, 0xe6d3ae).windows(-0.08, 0.14, 0, 0.5, 0.56, 2, 1, 0.2, 0.11)
    .roof(-0.08, 0.38, 0, 0.6, 0.26, 0.68, 0x8f5a48, 0xe6d3ae).box(0.28, 0, 0.1, 0.24, 0.22, 0.34, C.plaster, C.clayDark).build();
  m.home2a = new Shape().box(0, 0, 0, 0.78, 0.92, 0.62, 0xd98f6b).windows(0, 0.14, 0, 0.78, 0.62, 3, 3, 0.27, 0.11)
    .roof(0, 0.92, 0, 0.86, 0.22, 0.7, C.clayDark, 0xd98f6b).build();
  m.home2b = new Shape().box(0, 0, 0, 0.7, 1.05, 0.7, C.plaster, C.stone).windows(0, 0.14, 0, 0.7, 0.7, 3, 3, 0.3, 0.11)
    .box(0, 1.05, 0, 0.78, 0.06, 0.78, C.clay).box(0.15, 1.11, 0.12, 0.2, 0.14, 0.2, C.stoneDark).build();
  m.home3a = new Shape().box(0, 0, 0, 0.8, 0.35, 0.8, C.stone).box(0, 0.35, 0, 0.66, 1.75, 0.66, C.white, C.stone)
    .windows(0, 0.48, 0, 0.66, 0.66, 3, 6, 0.27, 0.12).box(0, 2.1, 0, 0.4, 0.16, 0.4, C.clay).build();
  m.home3b = new Shape().box(-0.12, 0, 0, 0.5, 2.3, 0.72, 0xe2a47e, C.stone).windows(-0.12, 0.2, 0, 0.5, 0.72, 2, 7, 0.29, 0.12)
    .box(0.24, 0, 0, 0.26, 1.6, 0.62, C.plaster, C.clay).build();

  m.shop1a = new Shape().box(0, 0, 0, 0.78, 0.4, 0.62, C.plaster, C.stone).box(0, 0.24, 0.36, 0.78, 0.04, 0.16, C.teal)
    .windows(0, 0.06, 0, 0.78, 0.62, 3, 1, 0.2, 0.15).box(0, 0.4, 0.2, 0.5, 0.12, 0.05, C.teal).build();
  m.shop1b = new Shape().box(0, 0, 0, 0.74, 0.44, 0.66, 0xead9b8, C.stoneDark).box(0, 0.26, 0.38, 0.74, 0.04, 0.16, C.mustard)
    .windows(0, 0.07, 0, 0.74, 0.66, 3, 1, 0.2, 0.15).build();
  m.shop2a = new Shape().box(0, 0, 0, 0.82, 0.95, 0.76, 0x5fa7a5, C.stone).windows(0, 0.1, 0, 0.82, 0.76, 4, 3, 0.29, 0.14)
    .box(0, 0.95, 0.3, 0.6, 0.18, 0.05, C.white).build();
  m.shop2b = new Shape().box(0, 0, 0, 0.8, 0.5, 0.8, C.white, C.stone).box(-0.08, 0.5, -0.05, 0.56, 0.62, 0.56, C.teal, C.stone)
    .windows(0, 0.1, 0, 0.8, 0.8, 4, 1, 0.3, 0.16).windows(-0.08, 0.6, -0.05, 0.56, 0.56, 3, 2, 0.24, 0.12).build();
  m.shop3a = new Shape().box(0, 0, 0, 0.84, 0.4, 0.84, C.white, C.stone).box(0, 0.4, 0, 0.62, 2.5, 0.62, 0x3f8b94, C.teal)
    .windows(0, 0.5, 0, 0.62, 0.62, 3, 9, 0.265, 0.15).prism(0, 2.9, 0, 0.05, 0.01, 0.6, 4, C.steel).build();
  m.shop3b = new Shape().box(0, 0, 0, 0.8, 1.5, 0.8, 0x6fb3b0, C.stone).windows(0, 0.12, 0, 0.8, 0.8, 4, 5, 0.27, 0.14)
    .box(0.05, 1.5, 0.05, 0.5, 1.0, 0.5, C.white, C.teal).windows(0.05, 1.6, 0.05, 0.5, 0.5, 3, 3, 0.29, 0.12).build();

  const saw = (s: Shape, x: number, y: number, w: number, d: number) => {
    const z0 = -d / 2, z1 = d / 2, x0 = x - w / 2, x1 = x + w / 2;
    s.quad([x0, y, z1], [x1, y, z1], [x1, y + 0.2, z1], [x0, y, z1], C.steelDark)
      .quad([x1, y, z0], [x0, y, z0], [x0, y, z0], [x1, y + 0.2, z0], C.steelDark)
      .quad([x0, y, z1], [x1, y + 0.2, z1], [x1, y + 0.2, z0], [x0, y, z0], C.steel)
      .quad([x1, y, z1], [x1, y, z0], [x1, y + 0.2, z0], [x1, y + 0.2, z1], 0x9fc0c9, 1);
  };
  const w1 = new Shape().box(0, 0, 0, 0.84, 0.36, 0.7, 0xc7a565);
  saw(w1, -0.21, 0.36, 0.42, 0.7); saw(w1, 0.21, 0.36, 0.42, 0.7);
  m.work1a = w1.build();
  m.work1b = new Shape().box(-0.1, 0, 0, 0.56, 0.42, 0.74, C.steel, C.steelDark).prism(0.3, 0, 0.15, 0.13, 0.13, 0.5, 8, C.white)
    .prism(0.3, 0, -0.18, 0.13, 0.13, 0.4, 8, C.white).build();
  const w2 = new Shape().box(0, 0, 0, 0.88, 0.55, 0.8, 0xb98a4e);
  saw(w2, -0.22, 0.55, 0.44, 0.8); saw(w2, 0.22, 0.55, 0.44, 0.8);
  m.work2a = w2.prism(0.3, 0.5, -0.25, 0.08, 0.06, 0.8, 6, C.brick, C.coal).build();
  m.work2b = new Shape().box(0, 0, 0.1, 0.86, 0.6, 0.6, C.steel, C.steelDark).windows(0, 0.2, 0.1, 0.86, 0.6, 4, 1, 0.2, 0.12)
    .prism(-0.22, 0, -0.3, 0.09, 0.07, 1.25, 6, C.brick, C.coal).prism(0.1, 0, -0.3, 0.09, 0.07, 1.1, 6, C.brick, C.coal).build();
  m.work3a = new Shape().box(0, 0, 0, 0.92, 0.85, 0.9, 0x9d7a48, C.steelDark).windows(0, 0.2, 0, 0.92, 0.9, 4, 2, 0.3, 0.14)
    .prism(-0.25, 0.85, -0.2, 0.1, 0.08, 0.95, 6, C.brick, C.coal).prism(0.2, 0.85, 0.15, 0.2, 0.2, 0.35, 8, C.white).build();
  m.work3b = new Shape().box(-0.15, 0, 0, 0.6, 1.3, 0.86, C.steel, C.steelDark).windows(-0.15, 0.25, 0, 0.6, 0.86, 3, 3, 0.33, 0.13)
    .prism(0.3, 0, 0.2, 0.16, 0.16, 1.0, 8, C.mustard).prism(0.3, 0, -0.22, 0.11, 0.08, 1.8, 6, C.brick, C.coal).build();

  m.hall = new Shape().box(0, 0, 0, 2.8, 0.16, 2.8, C.stone).box(0, 0.16, 0, 2.2, 1.0, 1.5, C.plaster)
    .windows(0, 0.42, 0, 2.2, 1.5, 6, 1, 0.3, 0.24).roof(0, 1.16, 0, 2.36, 0.5, 1.7, C.teal, C.plaster)
    .box(0, 0.16, 0.95, 1.0, 0.9, 0.5, C.white).box(0, 1.16, 0, 0.62, 1.5, 0.62, C.plaster)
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

  m.wall = new Shape().box(0, 0, 0, 1.0, 0.72, 0.5, C.stone, C.stoneDark).box(-0.3, 0.72, 0.17, 0.24, 0.16, 0.14, C.stone)
    .box(0.2, 0.72, 0.17, 0.24, 0.16, 0.14, C.stone).box(-0.3, 0.72, -0.17, 0.24, 0.16, 0.14, C.stone)
    .box(0.2, 0.72, -0.17, 0.24, 0.16, 0.14, C.stone).build();
  m.wallpost = new Shape().box(0, 0, 0, 0.66, 0.92, 0.66, C.stoneDark, C.stone).build();
  m.gate = new Shape().box(-0.42, 0, 0, 0.24, 1.15, 0.62, C.stoneDark, C.stone).box(0.42, 0, 0, 0.24, 1.15, 0.62, C.stoneDark, C.stone)
    .box(0, 0.86, 0, 0.62, 0.24, 0.5, C.stone).box(0, 0.04, 0, 0.6, 0.6, 0.08, 0x7a5434).build();

  m.gun = new Shape().prism(0, 0, 0, 0.42, 0.34, 1.05, 8, C.stone).prism(0, 1.05, 0, 0.44, 0.44, 0.12, 8, C.steelDark, C.steel).build();
  m.gunhead = new Shape().box(0, 1.17, -0.02, 0.34, 0.22, 0.42, C.teal).box(-0.08, 1.24, 0.4, 0.06, 0.07, 0.5, C.coal)
    .box(0.08, 1.24, 0.4, 0.06, 0.07, 0.5, C.coal).build();
  m.arc = new Shape().prism(0, 0, 0, 0.42, 0.3, 0.45, 6, C.stoneDark).prism(0, 0.45, 0, 0.12, 0.09, 1.0, 6, C.steelDark)
    .prism(0, 0.7, 0, 0.26, 0.26, 0.06, 8, C.mustard).prism(0, 0.95, 0, 0.22, 0.22, 0.06, 8, C.mustard)
    .prism(0, 1.2, 0, 0.18, 0.18, 0.06, 8, C.mustard).prism(0, 1.42, 0, 0.1, 0.19, 0.14, 8, C.spark, C.spark, 0.35)
    .prism(0, 1.56, 0, 0.19, 0.06, 0.14, 8, C.spark, C.spark, 0.35).build();
  m.mortar = new Shape().box(0, 0, 0, 0.9, 0.3, 0.9, C.stone, C.stoneDark).box(0, 0.3, 0.36, 0.9, 0.16, 0.14, 0xa5936a)
    .box(0, 0.3, -0.36, 0.9, 0.16, 0.14, 0xa5936a).build();
  m.mortarhead = mortarBarrel();

  m.nest = new Shape().prism(0, 0, 0, 1.0, 0.45, 1.5, 6, 0x3a1c36).prism(0, 1.5, 0, 0.45, 0, 1.9, 6, 0x5b2548)
    .prism(0, 0.5, 0, 0.98, 0.8, 0.14, 6, 0xd0407c, 0xd0407c, 1).prism(0.95, 0, 0.3, 0.4, 0, 1.5, 5, 0x4a2142)
    .prism(-0.8, 0, 0.6, 0.36, 0, 1.9, 5, 0x4a2142).prism(-0.2, 0, -1.0, 0.45, 0, 1.3, 5, 0x3a1c36).build();
  m.spire = new Shape().prism(0, 0, 0, 0.3, 0, 1.5, 5, 0x4a2142).prism(0.3, 0, 0.12, 0.18, 0, 0.8, 5, 0x5b2548).build();

  m.pine = new Shape().prism(0, 0, 0, 0.07, 0.05, 0.25, 4, 0x6b4a33).prism(0, 0.2, 0, 0.36, 0.1, 0.5, 5, 0x4f7d45)
    .prism(0, 0.55, 0, 0.26, 0, 0.55, 5, 0x5c8d4d).build();
  m.oak = new Shape().prism(0, 0, 0, 0.07, 0.06, 0.3, 4, 0x6b4a33).prism(0, 0.26, 0, 0.2, 0.36, 0.26, 6, 0x6d9a45)
    .prism(0, 0.52, 0, 0.36, 0.12, 0.3, 6, 0x7dab4e).build();

  m.car = new Shape().box(0, 0.04, 0, 0.13, 0.08, 0.27, 0xffffff).box(0, 0.12, -0.02, 0.11, 0.06, 0.14, 0x3a4a52).build();
  return m;
}

function mortarBarrel(): THREE.BufferGeometry {
  const s = new Shape().prism(0, 0, 0, 0.17, 0.14, 0.75, 8, COLORS.steelDark, COLORS.coal);
  const g = s.build();
  g.rotateX(0.6);
  g.translate(0, 0.28, -0.12);
  return g;
}

export const SINGLE_MODELS: Partial<Record<Kind, string[]>> = {
  hall: ['hall'], outpost: ['outpost'], turbine: ['turbine'], coal: ['coal'], depot: ['depot'], gate: ['gate'],
  gun: ['gun'], arc: ['arc'], mortar: ['mortar'],
};
