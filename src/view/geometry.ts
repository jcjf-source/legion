import * as THREE from 'three';
import { hash01 } from '../sim/rng';

const tmp = new THREE.Color();

/** Collects flat-shaded, vertex-coloured triangles. Every model in the game is built from these few shapes. */
export class Shape {
  pos: number[] = [];
  col: number[] = [];
  glow: number[] = [];
  /** Runs of triangles to list last, so they can be left out of shadows or skipped from afar: 1 glass, 2 trim. */
  private part: number[] = [];
  private layer = 0;

  tri(a: number[], b: number[], c: number[], color: number, glow = 0) {
    this.pos.push(...a, ...b, ...c);
    tmp.set(color);
    this.part.push(this.layer);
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

  /** Pitched roof with its ridge along x. */
  roof(x: number, y: number, z: number, w: number, h: number, d: number, color: number, gable: number) {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, t = y + h;
    this.quad([x0, y, z1], [x1, y, z1], [x1, t, z], [x0, t, z], color);
    this.quad([x1, y, z0], [x0, y, z0], [x0, t, z], [x1, t, z], color);
    return this.tri([x1, y, z1], [x1, y, z0], [x1, t, z], gable).tri([x0, y, z0], [x0, y, z1], [x0, t, z], gable);
  }

  /** Pitched roof with its ridge along z, gable to the front. */
  roof2(x: number, y: number, z: number, w: number, h: number, d: number, color: number, gable: number) {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, t = y + h;
    this.quad([x1, y, z1], [x1, y, z0], [x, t, z0], [x, t, z1], color);
    this.quad([x0, y, z0], [x0, y, z1], [x, t, z1], [x, t, z0], color);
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
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i += 3) {
      const h = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
      c.set(color).multiplyScalar(0.72 + 0.36 * (h * 0.5 + 0.5) + 0.1 * hash01(i + seed));
      this.tri(at(i), at(i + 1), at(i + 2), c.getHex());
    }
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), pos: number[] = [], col: number[] = [], glow: number[] = [], ends = [0, 0, 0];
    for (let layer = 0; layer < 3; layer++) {
      for (let t = 0; t < this.part.length; t++) {
        if (this.part[t] !== layer) continue;
        for (let k = t * 9; k < t * 9 + 9; k++) { pos.push(this.pos[k]); col.push(this.col[k]); }
        for (let k = t * 3; k < t * 3 + 3; k++) glow.push(this.glow[k]);
      }
      ends[layer] = pos.length / 3;
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('glow', new THREE.Float32BufferAttribute(glow, 1));
    // How many vertices to draw for shadows, from afar, and close up.
    g.userData.ends = ends;
    g.computeVertexNormals();
    return g;
  }
}
