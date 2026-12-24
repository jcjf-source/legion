import * as THREE from 'three';
import { hash01 } from '../sim/rng';
import { SURFACE } from './surfaces';

const tmp = new THREE.Color();

/** Frees everything a branch of the scene holds on the graphics card, apart from textures. */
export function release(branch: THREE.Object3D) {
  branch.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    for (const m of [o.material].flat()) m.dispose();
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });
}

type Surface = keyof typeof SURFACE;
/** What each paint colour is usually painted on. Anything not listed is plaster. */
const MADE_OF: Partial<Record<Surface, number[]>> = {
  metal: [0x7d8b93, 0x55636c, 0x3b3a3c, 0x5f6b70, 0x59656a, 0x2f383c, 0x4b5458, 0x3a4348, 0x2f8f8a, 0x23706b, 0xe0ab3c, 0xc97a35, 0xe0a052, 0x3b4a52, 0xf7f5ee, 0xeeeeee, 0x15181a, 0x3a3532, 0xffffff],
  brick: [0xb8705a, 0xc9704c, 0xb35a45, 0xc98f6d, 0xb56a4c, 0x93614c, 0x9a5f49, 0x9a5a45, 0xc58a66, 0xd9a878],
  concrete: [0x55595a, 0x6d6a64, 0xcfc8b8, 0xe9e4d8, 0x9fb0b5, 0x6d7f88, 0xd8c5a2, 0xa39a86, 0xd8d4c8, 0x8d887d, 0xb7b1a3, 0x9b968a, 0xa8a090, 0x837d72],
  tarmac: [0x4a4d52, 0xe9e2cc],
  gravel: [0x67645e, 0x6b675f, 0x77736b, 0x5d5a55, 0x57524c],
  stone: [0x6f6a62, 0xa39c8d, 0x77716a, 0x8b8579, 0xada697, 0x918a7c, 0xbab3a3],
  curtain: [0x2f6f7c, 0x34506e, 0x5a7f83, 0x7a6a58, 0x28434d],
  wood: [0x5b3a28, 0x6b4426, 0x7a5434, 0x8f6540, 0x5b3d2a, 0xddd8cb],
  leaf: [0x3f6e34, 0x2f5a33, 0x38683a, 0x427642, 0x4e844a, 0x3a6a3b, 0x4b7531, 0x5a8739],
  shell: [0x2a1026, 0x3a1434, 0x4a1c40, 0x35122e, 0x54203f],
};
const madeOf = new Map(Object.entries(MADE_OF).flatMap(([k, list]) => list.map((c) => [c, SURFACE[k as Surface]] as const)));

/** Collects flat-shaded, vertex-coloured triangles. Every model in the game is built from these few shapes. */
export class Shape {
  pos: number[] = [];
  col: number[] = [];
  glow: number[] = [];
  /** Runs of triangles to list last, so they can be left out of shadows or skipped from afar: 1 glass, 2 trim. */
  private part: number[] = [];
  private layer = 0;
  private surf: number[] = [];
  private using: number | null = null;
  /** Triangles shaded as part of a soft round mass instead of as flat faces. */
  private round: (number[] | null)[] = [];
  private heart: number[] | null = null;

  /** Everything added inside `draw` is made of one material, whatever its colour. */
  made(of: Surface, draw: (s: this) => void) {
    const was = this.using;
    this.using = SURFACE[of];
    draw(this);
    this.using = was;
    return this;
  }

  tri(a: number[], b: number[], c: number[], color: number, glow = 0) {
    this.pos.push(...a, ...b, ...c);
    tmp.set(color);
    this.part.push(this.layer);
    this.round.push(this.heart);
    this.surf.push(this.using ?? madeOf.get(color) ?? 0);
    for (let i = 0; i < 3; i++) {
      this.col.push(tmp.r, tmp.g, tmp.b);
      this.glow.push(glow);
    }
    return this;
  }

  quad(a: number[], b: number[], c: number[], d: number[], color: number, glow = 0) {
    return this.tri(a, b, c, color, glow).tri(a, c, d, color, glow);
  }

  /** Box centred on x,z and standing on y. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, top = color, glow = 0) {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y + h;
    this.quad([x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], color, glow);
    this.quad([x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], color, glow);
    this.quad([x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1], color, glow);
    this.quad([x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], color, glow);
    return this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top, glow);
  }

  /**
   * A block whose windows are drawn by the shader, so hundreds of them cost no more than the plain walls.
   * `kind` is 1 for windows set in masonry, 2 for a curtain of glass, 3 for ribbons that run right round.
   */
  facade(x: number, y: number, z: number, w: number, h: number, d: number, color: number, top: number, kind: 1 | 2 | 3) {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y + h;
    this.made('facade', () => this.quad([x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], color, kind).quad([x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], color, kind)
      .quad([x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1], color, kind).quad([x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], color, kind));
    return this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top);
  }

  /** The same, round or tapered. */
  drum(x: number, y: number, z: number, r0: number, r1: number, h: number, n: number, color: number, kind: 1 | 2 | 3) {
    return this.made('facade', () => {
      for (let i = 0; i < n; i++) {
        const p = (k: number, r: number, yy: number) => { const a = (k / n) * 6.28318; return [x + Math.sin(a) * r, yy, z + Math.cos(a) * r]; };
        this.quad(p(i, r0, y), p(i + 1, r0, y), p(i + 1, r1, y + h), p(i, r1, y + h), color, kind);
      }
    });
  }

  /** Everything added inside `draw` is turned about the middle by this angle. */
  turned(angle: number, draw: (s: this) => void) {
    const from = this.pos.length, c = Math.cos(angle), n = Math.sin(angle);
    draw(this);
    for (let i = from; i < this.pos.length; i += 3) {
      const x = this.pos[i], z = this.pos[i + 2];
      this.pos[i] = x * c + z * n;
      this.pos[i + 2] = z * c - x * n;
    }
    return this;
  }

  /** Pitched roof with its ridge along x. */
  roof(x: number, y: number, z: number, w: number, h: number, d: number, color: number, gable: number) {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, t = y + h;
    this.made('tile', () => this.quad([x0, y, z1], [x1, y, z1], [x1, t, z], [x0, t, z], color).quad([x1, y, z0], [x0, y, z0], [x0, t, z], [x1, t, z], color));
    return this.tri([x1, y, z1], [x1, y, z0], [x1, t, z], gable).tri([x0, y, z0], [x0, y, z1], [x0, t, z], gable);
  }

  /** Pitched roof with its ridge along z, gable to the front. */
  roof2(x: number, y: number, z: number, w: number, h: number, d: number, color: number, gable: number) {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, t = y + h;
    this.made('tile', () => this.quad([x1, y, z1], [x1, y, z0], [x, t, z0], [x, t, z1], color).quad([x0, y, z0], [x0, y, z1], [x, t, z1], [x, t, z0], color));
    return this.tri([x0, y, z1], [x1, y, z1], [x, t, z1], gable).tri([x1, y, z0], [x0, y, z0], [x, t, z0], gable);
  }

  /** Town hall column. */
  column(x: number, z: number) {
    return this.prism(x, 0.2, z, 0.075, 0.06, 0.86, 8, 0xf4efe2).box(x, 0.18, z, 0.18, 0.05, 0.18, 0xe5dfd0).box(x, 1.02, z, 0.18, 0.05, 0.18, 0xe5dfd0);
  }

  /** Tapered prism with n sides: columns, cones, tanks, trees. */
  prism(x: number, y: number, z: number, r0: number, r1: number, h: number, n: number, color: number, top = color, glow = 0) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
      const p = (r: number, t: number, yy: number) => [x + Math.sin(t) * r, yy, z + Math.cos(t) * r];
      if (r0 > 0) this.tri(p(r0, a, y), p(r0, b, y), p(r1, b, y + h), color, glow);
      if (r1 > 0) {
        this.tri(p(r0, a, y), p(r1, b, y + h), p(r1, a, y + h), color, glow);
        this.tri(p(r1, a, y + h), p(r1, b, y + h), [x, y + h, z], top, glow);
      }
    }
    return this;
  }

  /** Windows on all four faces of a box. Each gets its own brightness, so at night some rooms are dark. */
  windows(x: number, y: number, z: number, w: number, d: number, cols: number, rows: number, stepY: number, size = 0.1, tall = 1.25) {
    const glass = 0x25404e, frame = 0xd9d2c2, e = 0.005;
    const face = (cx: number, y0: number, cz: number, ax: number, az: number, nx: number, nz: number, n: number) => {
      const r = hash01(n * 31 + this.pos.length), on = r < 0.3 ? 0.04 : 0.35 + r * 0.75, h = size * tall, s = size / 2;
      const q = (k: number, up: number, o: number) => [cx + ax * k + nx * o, y0 + up, cz + az * k + nz * o];
      this.layer = 2;
      if (size > 0.1) this.quad(q(-s - 0.014, -0.02, e), q(s + 0.014, -0.02, e), q(s + 0.014, h + 0.014, e), q(-s - 0.014, h + 0.014, e), frame);
      this.layer = 1;
      this.quad(q(-s, 0, e * 2), q(s, 0, e * 2), q(s, h, e * 2), q(-s, h, e * 2), glass, on);
      this.layer = 0;
    };
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const u = (c + 0.5) / cols - 0.5, y0 = y + r * stepY, n = r * 17 + c * 5;
        face(x + u * w, y0, z + d / 2, 1, 0, 0, 1, n);
        face(x + u * w, y0, z - d / 2, -1, 0, 0, -1, n + 1);
        face(x + w / 2, y0, z + u * d, 0, -1, 1, 0, n + 2);
        face(x - w / 2, y0, z + u * d, 0, 1, -1, 0, n + 3);
      }
    return this;
  }

  /** Lumpy ball, for treetops and bushes. Darker underneath. */
  blob(x: number, y: number, z: number, r: number, squash: number, color: number, seed: number, detail = 1) {
    const p = new THREE.IcosahedronGeometry(1, detail).getAttribute('position');
    const at = (i: number) => {
      const a = p.getX(i), b = p.getY(i), c = p.getZ(i);
      const k = r * (0.84 + 0.32 * hash01(Math.round(a * 50) * 7 + Math.round(b * 50) * 131 + Math.round(c * 50) * 1709 + seed));
      return [x + a * k, y + b * k * squash, z + c * k];
    };
    const c = new THREE.Color(), of = this.using ?? madeOf.get(color) ?? SURFACE.leaf, was = this.using;
    this.using = of;
    for (let i = 0; i < p.count; i += 3) {
      const h = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
      c.set(color).multiplyScalar(0.72 + 0.36 * (h * 0.5 + 0.5) + 0.1 * hash01(i + seed));
      this.tri(at(i), at(i + 1), at(i + 2), c.getHex());
    }
    this.using = was;
    return this;
  }

  /** Everything added inside `draw` is lit as if it were a ball around this point, which is how a crown of leaves looks. */
  soft(x: number, y: number, z: number, draw: (s: this) => void) {
    this.heart = [x, y, z];
    draw(this);
    this.heart = null;
    return this;
  }

  /** A crown of leaves: a dark core with sprays of leaves standing out all over it. */
  crown(x: number, y: number, z: number, r: number, squash: number, color: number, seed: number, sprays: number) {
    const c = new THREE.Color(), h = (k: number) => hash01(seed * 991 + k);
    return this.made('leaf', () => this.soft(x, y - r * 0.25, z, () => {
      this.blob(x, y, z, r * 0.8, squash, c.set(color).multiplyScalar(0.62).getHex(), seed, 0);
      for (let i = 0; i < sprays; i++) {
        // Spread evenly over a ball, leaving out the very bottom.
        const up = 1 - ((i + 0.5) / sprays) * 1.65, a = i * 2.39996 + h(i) * 0.8, w = Math.sqrt(1 - Math.min(1, up * up));
        const n = [Math.sin(a) * w, up, Math.cos(a) * w], turn = h(i + 50) * 6.28, big = r * (0.42 + h(i + 90) * 0.3), out = r * (0.72 + h(i + 130) * 0.2);
        const t = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)), b = new THREE.Vector3(...(n as [number, number, number])).cross(t);
        const p = (ang: number, len: number, lift: number) => {
          const u = Math.cos(ang) * len, v = Math.sin(ang) * len, k = out + lift;
          return [x + n[0] * k + t.x * u + b.x * v, y + (n[1] * k + t.y * u + b.y * v) * squash, z + n[2] * k + t.z * u + b.z * v];
        };
        const col = c.set(color).multiplyScalar(0.7 + 0.42 * (up * 0.5 + 0.5) + 0.22 * h(i + 170)).getHex();
        for (let k = 0; k < 2; k++) {
          const q = turn + k * 2.2, tri = [p(q, big, r * 0.1), p(q + 2.3, big * 0.8, -r * 0.12), p(q - 2.3, big * 0.8, -r * 0.04)];
          this.tri(tri[0], tri[1], tri[2], col).tri(tri[0], tri[2], tri[1], col);
        }
      }
    }));
  }

  /** One storey of a conifer: drooping boughs around the trunk. */
  boughs(y: number, r: number, h: number, n: number, color: number, seed: number) {
    const c = new THREE.Color();
    return this.made('leaf', () => this.soft(0, y - r * 0.4, 0, () => {
      for (let i = 0; i < n; i++) {
        const a = ((i + hash01(seed + i) * 0.6) / n) * 6.283, len = r * (0.8 + hash01(seed * 3 + i) * 0.4), wide = (3.4 / n) * 1.25;
        const at = (ang: number, d: number, yy: number) => [Math.sin(ang) * d, yy, Math.cos(ang) * d];
        const top = [0, y + h, 0], tip = at(a, len, y - r * 0.12), l = at(a - wide, len * 0.62, y + h * 0.12), q = at(a + wide, len * 0.62, y + h * 0.12);
        const col = c.set(color).multiplyScalar(0.8 + hash01(seed * 7 + i) * 0.4).getHex(), low = c.multiplyScalar(0.55).getHex();
        this.tri(top, l, tip, col).tri(top, tip, q, col).tri(l, top, tip, low).tri(tip, top, q, low);
      }
    }));
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), pos: number[] = [], col: number[] = [], glow: number[] = [], surf: number[] = [], ends = [0, 0, 0], hearts: (number[] | null)[] = [];
    for (let layer = 0; layer < 3; layer++) {
      for (let t = 0; t < this.part.length; t++) {
        if (this.part[t] !== layer) continue;
        hearts.push(this.round[t]);
        for (let k = t * 9; k < t * 9 + 9; k++) { pos.push(this.pos[k]); col.push(this.col[k]); }
        for (let k = t * 3; k < t * 3 + 3; k++) { glow.push(this.glow[k]); surf.push(this.surf[t]); }
      }
      ends[layer] = pos.length / 3;
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('glow', new THREE.Float32BufferAttribute(glow, 1));
    g.setAttribute('surf', new THREE.Float32BufferAttribute(surf, 1));
    // How many vertices to draw for shadows, from afar, and close up.
    g.userData.ends = ends;
    g.computeVertexNormals();
    const nor = g.getAttribute('normal').array as Float32Array;
    hearts.forEach((c, t) => {
      if (!c) return;
      for (let k = t * 9; k < t * 9 + 9; k += 3) {
        const dx = pos[k] - c[0], dy = pos[k + 1] - c[1], dz = pos[k + 2] - c[2], l = Math.hypot(dx, dy, dz) || 1;
        nor[k] = dx / l; nor[k + 1] = dy / l; nor[k + 2] = dz / l;
      }
    });
    return g;
  }
}
