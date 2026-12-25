import * as THREE from 'three';
import { N } from '../sim/config';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export type Level = 'street' | 'district' | 'sector';

/**
 * Looks down at a point on the ground. `span` is roughly how many tiles are in view, and it alone decides
 * the level of detail, so phones and wide screens switch levels at the same apparent size.
 */
export class Rig {
  cam = new THREE.PerspectiveCamera(38, 1, 0.5, 1200);
  x = N / 2; z = N / 2 + 1; span = 26; yaw = 0.5;
  private gx = this.x; private gz = this.z; private gs = this.span; private gy = this.yaw;
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private perSpan = 1;
  maxSpan = 200;
  w = 1; h = 1;
  moved = true;

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
    const tan = Math.tan((this.cam.fov * Math.PI) / 360);
    // Geometric mean of visible width and height at distance 1
    this.perSpan = 2 * tan * Math.sqrt(this.cam.aspect);
    const fit = Math.max(N * 1.06, (N * 1.06) / (this.cam.aspect * this.clearWidth)) / (2 * tan);
    this.maxSpan = fit * this.perSpan;
    this.moved = true;
  }

  /** Share of the width not covered by the buttons down the right-hand side. */
  private get clearWidth() { return this.w < 700 ? 1 - 62 / this.w : 1; }

  /** How far to look past the target so that it lands in the clear part of the screen. The sector map sets its own. */
  private get aside() { return (1 - this.clearWidth) * Math.tan((this.cam.fov * Math.PI) / 360) * this.cam.aspect * this.dist * (1 - this.sectorMix); }

  get level(): Level {
    return this.span < 34 ? 'street' : this.span < 92 ? 'district' : 'sector';
  }
  /** 0 at district zoom, 1 at sector zoom. */
  get sectorMix() { return smooth(78, 112, this.span); }

  /** The spot being looked at, or glided to. */
  get target(): [number, number] { return [this.gx, this.gz]; }

  goTo(x: number, z: number, span = this.gs, yaw = this.gy) {
    this.gx = clamp(x, 0, N);
    this.gz = clamp(z, 0, N);
    this.gs = clamp(span, 9, this.maxSpan);
    this.gy = yaw;
  }
  jump(x: number, z: number, span: number) {
    this.goTo(x, z, span);
    this.x = this.gx; this.z = this.gz; this.span = this.gs;
    this.moved = true;
  }
  /** Where the view was before the sector map opened, and where the map put it. */
  private back: { from: number[]; to: number[] } | null = null;

  setLevel(l: Level) {
    const back = this.back;
    // Only while the map is still where it opened. If the player has moved it, they have chosen a new spot.
    const still = back && [this.gx, this.gz, this.gy, this.gs].every((v, i) => Math.abs(v - back.to[i]) < [3, 3, 0.2, 8][i]);
    if (l !== 'sector') {
      if (still) [this.gx, this.gz, this.gy] = back.from;
      this.back = null;
    }
    const from = still ? back.from : [this.gx, this.gz, this.gy];
    this.goTo(this.gx, this.gz, l === 'street' ? 20 : l === 'district' ? 56 : this.maxSpan);
    if (l !== 'sector') return;
    // Square the map up to the screen, clear of the side buttons, and of the panels on the left when a phone lies on its side.
    const middle = this.h <= 520 && this.w > this.h ? (Math.min(440, this.w * 0.56) + this.w - 108) / 2 / this.w : this.clearWidth / 2;
    const shift = (0.5 - middle) * (this.maxSpan / this.perSpan) * 2 * Math.tan((this.cam.fov * Math.PI) / 360) * this.cam.aspect;
    const yaw = Math.round(this.gy / (Math.PI / 2)) * (Math.PI / 2);
    this.goTo(N / 2 + Math.cos(yaw) * shift, N / 2 - Math.sin(yaw) * shift, this.maxSpan, yaw);
    this.back = { from, to: [this.gx, this.gz, this.gy, this.gs] };
  }

  /** Moves so that the ground under screen point a ends up under screen point b. */
  drag(ax: number, ay: number, bx: number, by: number) {
    const a = this.pick(ax, ay), b = this.pick(bx, by);
    if (!a || !b) return;
    this.goTo(this.gx + a.x - b.x, this.gz + a.z - b.z);
    this.snap();
  }
  zoomAt(factor: number, sx: number, sy: number, instant = false) {
    const p = this.pick(sx, sy);
    const next = clamp(this.gs * factor, 9, this.maxSpan), k = next / this.gs;
    if (p) this.goTo(p.x + (this.gx - p.x) * k, p.z + (this.gz - p.z) * k, next);
    else this.goTo(this.gx, this.gz, next);
    if (instant) this.snap();
  }
  rotate(a: number, instant = true) {
    this.gy += a;
    if (instant) this.snap();
  }
  nudge(dx: number, dz: number) {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), k = this.span;
    this.goTo(this.gx + (dx * c + dz * s) * k, this.gz + (-dx * s + dz * c) * k);
  }
  /** True while the view is still gliding to where it was sent. */
  get moving() { return Math.abs(this.gx - this.x) + Math.abs(this.gz - this.z) + Math.abs(this.gs - this.span) + Math.abs(this.gy - this.yaw) > 0.02; }

  private snap() {
    this.x = this.gx; this.z = this.gz; this.span = this.gs; this.yaw = this.gy;
    this.place();
  }

  update(dt: number) {
    const k = 1 - Math.exp(-dt * 7);
    const before = this.x + this.z * 3 + this.span * 7 + this.yaw * 11;
    this.x += (this.gx - this.x) * k;
    this.z += (this.gz - this.z) * k;
    this.span *= Math.pow(this.gs / this.span, k);
    this.yaw += (this.gy - this.yaw) * k;
    if (Math.abs(before - (this.x + this.z * 3 + this.span * 7 + this.yaw * 11)) > 1e-4) this.moved = true;
    this.place();
  }

  place() {
    const dist = this.span / this.perSpan;
    const pitch = THREE.MathUtils.degToRad(36 + 14 * smooth(12, 60, this.span) + 36 * smooth(60, 120, this.span));
    const flat = Math.cos(pitch) * dist;
    const x = this.x + Math.cos(this.yaw) * this.aside, z = this.z - Math.sin(this.yaw) * this.aside;
    this.cam.position.set(x + Math.sin(this.yaw) * flat, Math.sin(pitch) * dist, z + Math.cos(this.yaw) * flat);
    this.cam.lookAt(x, 0, z);
    this.cam.near = Math.max(0.3, dist * 0.05);
    this.cam.far = dist * 5 + 60;
    this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.mat.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse));
    this.frustum.planes.forEach((p, i) => { this.walls[i * 4] = p.normal.x; this.walls[i * 4 + 1] = p.normal.y; this.walls[i * 4 + 2] = p.normal.z; this.walls[i * 4 + 3] = p.constant; });
  }

  /** The six sides of the view as plain numbers, for loops over thousands that cannot afford a call each. */
  walls = new Float64Array(24);
  private frustum = new THREE.Frustum();
  private mat = new THREE.Matrix4();
  /** Whether a spot is on screen, or within `margin` tiles of being so. */
  sees = (x: number, z: number, margin: number, y = 0.5) => {
    for (const p of this.frustum.planes) if (p.normal.x * x + p.normal.y * y + p.normal.z * z + p.constant < -margin) return false;
    return true;
  };

  get dist() { return this.span / this.perSpan; }

  pick(sx: number, sy: number): { x: number; z: number } | null {
    this.ndc.set((sx / this.w) * 2 - 1, -(sy / this.h) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.cam);
    const { origin: o, direction: d } = this.ray.ray;
    if (d.y > -0.02) return null;
    const t = -o.y / d.y;
    return { x: o.x + d.x * t, z: o.z + d.z * t };
  }

  project(x: number, y: number, z: number): { x: number; y: number; front: boolean } {
    const v = new THREE.Vector3(x, y, z).project(this.cam);
    return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h, front: v.z < 1 };
  }
}
