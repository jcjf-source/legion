import * as THREE from 'three';

const tmp = new THREE.Color();

/** Collects flat-shaded, vertex-coloured triangles. Every model in the game is built from these few shapes. */
export class Shape {
  pos: number[] = [];
  col: number[] = [];
  glow: number[] = [];

  tri(a: number[], b: number[], c: number[], color: number, glow = 0) {
    this.pos.push(...a, ...b, ...c);
    tmp.set(color);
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

  /** Row of windows on the two long faces of a box. */
  windows(x: number, y: number, z: number, w: number, d: number, cols: number, rows: number, stepY: number, size = 0.1) {
    const glass = 0x7fa6b5, e = 0.006;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const u = (c + 0.5) / cols - 0.5, y0 = y + r * stepY, y1 = y0 + size * 1.25;
        const cx = x + u * w, cz = z + u * d, s = size / 2;
        const f = z + d / 2 + e, b = z - d / 2 - e, g = x + w / 2 + e, l = x - w / 2 - e;
        this.quad([cx - s, y0, f], [cx + s, y0, f], [cx + s, y1, f], [cx - s, y1, f], glass, 1);
        this.quad([cx + s, y0, b], [cx - s, y0, b], [cx - s, y1, b], [cx + s, y1, b], glass, 1);
        this.quad([g, y0, cz + s], [g, y0, cz - s], [g, y1, cz - s], [g, y1, cz + s], glass, 1);
        this.quad([l, y0, cz - s], [l, y0, cz + s], [l, y1, cz + s], [l, y1, cz - s], glass, 1);
      }
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('glow', new THREE.Float32BufferAttribute(this.glow, 1));
    g.computeVertexNormals();
    return g;
  }
}
