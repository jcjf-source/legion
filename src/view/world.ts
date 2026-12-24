import * as THREE from 'three';
import { N, SECTOR_DEFS, sectorCentre } from '../sim/config';
import type { Plan, Sim } from '../sim/sim';
import { Buildings } from './buildings';
import { Rig, smooth } from './camera';
import { Effects } from './effects';
import { Shape } from './geometry';
import { Ground, type Overlay } from './ground';
import { HordeView } from './horde';

const DAY_SKY = new THREE.Color(0xcfe3e4), DUSK_SKY = new THREE.Color(0x8a5a72);
const DAY_SUN = new THREE.Color(0xfff1d6), DUSK_SUN = new THREE.Color(0xffb98a);
const DAY_FILL = new THREE.Color(0xdbeaf0), DUSK_FILL = new THREE.Color(0xa9a4e0);

/** Everything that is drawn. It reads the simulation and never changes it. */
export class World {
  rig = new Rig();
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private sun = new THREE.DirectionalLight(0xffffff, 2.5);
  private fill = new THREE.HemisphereLight(0xffffff, 0x8f9a6a, 1.5);
  private ground!: Ground;
  private buildings!: Buildings;
  private horde!: HordeView;
  private effects!: Effects;
  private content = new THREE.Group();
  private route: THREE.Mesh;
  private routeMat: THREE.ShaderMaterial;
  private ghost: THREE.Mesh;
  private ring: THREE.Mesh;
  private seen = -1;
  private routeAge = 99;
  private overlayAge = 99;
  private massAge = 0;
  private dusk = 0;
  private time = 0;
  overlay: Overlay = 'none';
  picked = -1;
  private slowFrames = 0;
  private ratio: number;

  constructor(private canvas: HTMLCanvasElement, private sim: Sim) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.ratio = Math.min(2, window.devicePixelRatio || 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.scene.background = DAY_SKY.clone();
    this.scene.fog = new THREE.Fog(DAY_SKY.clone(), 100, 400);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sun, this.sun.target, this.fill);

    this.routeMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false,
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 } },
      vertexShader: 'attribute float along; varying float vA; void main(){ vA = along; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uTime, uAlpha; varying float vA;
        void main(){ float d = fract(vA * 0.4 - uTime * 0.7); if (d > 0.55) discard; gl_FragColor = vec4(0.79, 0.09, 0.27, uAlpha);
        #include <colorspace_fragment>
        }`,
    });
    this.route = new THREE.Mesh(new THREE.BufferGeometry(), this.routeMat);
    this.route.renderOrder = 3;
    this.route.frustumCulled = false;

    this.ghost = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6, depthTest: false }));
    this.ghost.renderOrder = 5;
    this.ghost.frustumCulled = false;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false }));
    this.ring.renderOrder = 4;
    this.ring.visible = false;

    this.scene.add(this.content, this.route, this.ghost, this.ring);
    this.setSim(sim);
    this.resize();
  }

  /** Points the view at a different town, dropping everything drawn for the old one. */
  setSim(sim: Sim) {
    this.content.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.LineSegments || o instanceof THREE.Points)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat()) m.dispose();
    });
    this.content.clear();
    this.sim = sim;
    this.ground = new Ground(sim);
    this.buildings = new Buildings(sim);
    this.horde = new HordeView(sim);
    this.effects = new Effects(sim, this.buildings.carGeometry());
    this.content.add(this.ground.group, this.buildings.group, this.buildings.scenery, this.horde.mesh, this.effects.group);
    this.seen = -1;
  }

  showOverlayNow() { this.overlayAge = 99; }

  resize() {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.rig.resize(w, h);
  }

  /** Shows what a drag would build: good tiles in white, blocked ones in red. */
  showPlan(p: Plan | null, range = 0) {
    this.ghost.visible = p !== null;
    this.ring.visible = false;
    if (!p) return;
    const s = new Shape();
    for (const t of p.tiles) {
      const c = !t.ok ? 0xe0344a : p.tool === 'clear' ? 0xff8a3c : 0xffffff;
      s.quad([t.x + 0.05, 0.06, t.z + 0.95], [t.x + 0.95, 0.06, t.z + 0.95], [t.x + 0.95, 0.06, t.z + 0.05], [t.x + 0.05, 0.06, t.z + 0.05], c);
    }
    this.ghost.geometry.dispose();
    this.ghost.geometry = s.build();
    if (range && p.tiles.length) this.showRange(p.tiles[0].x + 0.5, p.tiles[0].z + 0.5, range);
  }
  showRange(x: number, z: number, r: number) {
    this.ring.visible = r > 0;
    this.ring.position.set(x, 0.07, z);
    this.ring.scale.setScalar(Math.max(0.01, r));
  }

  private drawRoute() {
    const pos: number[] = [], along: number[] = [];
    for (const r of this.sim.routes()) {
      if (r.length < 3) continue;
      let p = r.map((i) => [(i % N) + 0.5, Math.floor(i / N) + 0.5]);
      // Two smoothing passes turn the stepped path into a curve.
      for (let n = 0; n < 3; n++) p = p.map((q, i) => (i && i < p.length - 1 ? [(p[i - 1][0] + q[0] * 2 + p[i + 1][0]) / 4, (p[i - 1][1] + q[1] * 2 + p[i + 1][1]) / 4] : q));
      for (let i = 0; i < p.length - 1; i++) {
        const [ax, az] = p[i], [bx, bz] = p[i + 1], [cx, cz] = p[Math.min(p.length - 1, i + 2)];
        const side = (dx: number, dz: number) => { const l = Math.hypot(dx, dz) || 1; return [(-dz / l) * 0.5, (dx / l) * 0.5]; };
        const [ux, uz] = side(bx - ax, bz - az), [vx, vz] = side(cx - bx || bx - ax, cz - bz || bz - az);
        const q = [[ax + ux, az + uz, i], [ax - ux, az - uz, i], [bx - vx, bz - vz, i + 1], [bx + vx, bz + vz, i + 1]];
        for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(q[k][0], 0.1, q[k][1]); along.push(q[k][2]); }
      }
    }
    this.route.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
    this.route.geometry = g;
    this.routeMat.side = THREE.DoubleSide;
  }

  /** `game` is how much game time passed, `alpha` how far we are into the next step. */
  frame(dt: number, game: number, alpha: number, showRoute: boolean) {
    const { rig, sim } = this;
    this.time += dt;
    rig.update(dt);
    const mix = rig.sectorMix, span = rig.span;

    this.dusk += ((sim.attacking ? 1 : 0) - this.dusk) * Math.min(1, dt * 0.8);
    const d = this.dusk;
    this.sun.color.copy(DAY_SUN).lerp(DUSK_SUN, d);
    this.sun.intensity = 2.7 - d * 1.0;
    this.fill.color.copy(DAY_FILL).lerp(DUSK_FILL, d);
    this.fill.intensity = 1.55 + d * 0.25;
    (this.scene.background as THREE.Color).copy(DAY_SKY).lerp(DUSK_SKY, d);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(this.scene.background as THREE.Color);
    fog.near = rig.dist * (1.25 + mix * 2);
    fog.far = rig.dist * (3.4 + mix * 4);
    this.buildings.dusk.value = d * 1.1;

    let shadows = rig.moved;
    if (this.seen !== sim.version) {
      this.seen = sim.version;
      this.ground.refresh();
      this.buildings.refresh(this.time);
      this.overlayAge = this.routeAge = 99;
      shadows = true;
    } else if (this.buildings.unsettled) {
      this.buildings.refresh(this.time);
      shadows = true;
    }
    rig.moved = false;

    // Zooming out sinks the buildings into the sector map, where the drape takes over.
    const flat = mix > 0.98;
    this.buildings.group.visible = !flat;
    this.buildings.group.scale.y = Math.max(0.02, 1 - mix);
    this.buildings.animate(this.time, !flat);

    const u = this.ground.uniforms;
    u.uSector.value = mix;
    u.uLines.value = smooth(40, 80, span) * 0.75;
    u.uLine.value = 0.12 + span * 0.0032;
    u.uTime.value = this.time;
    u.uPicked.value = this.picked;
    const far = smooth(70, 105, span);
    u.uMassOn.value = far;
    this.massAge += dt;
    if (far > 0 && this.massAge > 0.12) { this.massAge = 0; this.ground.updateMass(); }
    this.overlayAge += dt;
    if (this.overlayAge > 1) { this.overlayAge = 0; this.ground.setOverlay(this.overlay); }

    // Creatures grow a little with distance so the front line stays readable at district zoom.
    const h = this.horde.uniforms;
    h.uTime.value += game;
    h.uSunColor.value.copy(this.sun.color).multiplyScalar(this.sun.intensity / Math.PI);
    h.uSky.value.copy(this.fill.color).multiplyScalar(this.fill.intensity / Math.PI + 0.12);
    h.uSun.value.copy(this.sunDir);
    this.horde.update(alpha, Math.max(game, 0.0001), 1.05 + smooth(20, 95, span) * 1.9, far < 0.99);

    this.effects.play(sim.events, span < 80);
    this.effects.update(game, span < 75, 0.11 + span * 0.0022);

    this.routeAge += dt;
    if (this.routeAge > 1.5) { this.routeAge = 0; this.drawRoute(); }
    this.routeMat.uniforms.uTime.value = this.time;
    const ra = this.routeMat.uniforms.uAlpha;
    ra.value += ((showRoute ? 0.45 + 0.4 * smooth(25, 90, span) : 0) - ra.value) * Math.min(1, dt * 5);
    this.route.visible = ra.value > 0.02;

    const reach = Math.min(80, span * 1.15 + 6);
    this.sun.shadow.intensity = 1 - smooth(60, 85, span);
    if (shadows && span < 85) {
      const c = this.sun.shadow.camera;
      c.left = c.bottom = -reach; c.right = c.top = reach;
      c.near = 1; c.far = 200;
      c.updateProjectionMatrix();
      // Snap to whole shadow texels, or edges shimmer while panning.
      const step = (reach * 2) / 2048 * 4;
      const tx = Math.round(rig.x / step) * step, tz = Math.round(rig.z / step) * step;
      this.sun.target.position.set(tx, 0, tz);
      this.sun.position.set(tx, 0, tz).addScaledVector(this.sunDir, 90);
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.renderer.render(this.scene, rig.cam);
    this.adapt(dt);
  }
  private sunDir = new THREE.Vector3(0.55, 0.75, 0.35).normalize();

  /** Drops resolution a step when a device clearly cannot keep up. */
  private adapt(dt: number) {
    this.slowFrames = Math.max(0, this.slowFrames + (dt > 0.03 && dt < 0.25 ? 1 : -1));
    if (this.slowFrames > 90 && this.ratio > 1) {
      this.ratio = Math.max(1, this.ratio - 0.35);
      this.slowFrames = 0;
      this.resize();
    }
  }

  get drawInfo() { return { ...this.renderer.info.render, ratio: this.ratio }; }

  sectorLabels(): { s: number; name: string; x: number; y: number }[] {
    return SECTOR_DEFS.map((d, s) => {
      // Labels sit towards the top of the sector on screen, clear of the town in the middle.
      const [x, z] = sectorCentre(s), up = 15;
      const p = this.rig.project(x - Math.sin(this.rig.yaw) * up, 0, z - Math.cos(this.rig.yaw) * up);
      return { s, name: d.name, x: p.x, y: p.y };
    });
  }
}
