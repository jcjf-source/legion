import * as THREE from 'three';
import { N, SECTOR_DEFS, sectorCentre } from '../sim/config';
import type { Plan, Sim } from '../sim/sim';
import { Buildings } from './buildings';
import { Rig, smooth } from './camera';
import { Effects } from './effects';
import { env, setFine } from './env';
import { Shape } from './geometry';
import { Ground, type Overlay } from './ground';
import { Grass } from './grass';
import { HordeView } from './horde';
import { LightField } from './lightfield';
import { Post } from './post';
import { Sky } from './sky';
import { Weather } from './weather';
import { STYLES, applyStyle, type StyleId } from './style';

export type Quality = 'high' | 'medium' | 'low';
const GRAPHICS = 'legion-graphics', STYLE = 'legion-style';
interface Tier { ratio: number; samples: number; grass: number; shadow: number; nook: number; mirror: boolean; rain: number; mist: number; air: number; fine: boolean }
const TIERS: Record<Quality, Tier> = {
  high: { ratio: 2, samples: 4, grass: 1, shadow: 2048, nook: 0.85, mirror: true, rain: 1, mist: 0, air: 14, fine: true },
  medium: { ratio: 1.3, samples: 2, grass: 0.5, shadow: 1024, nook: 0.85, mirror: true, rain: 0.7, mist: 0, air: 8, fine: true },
  low: { ratio: 1, samples: 0, grass: 0, shadow: 1024, nook: 0, mirror: false, rain: 0.4, mist: 0, air: 0, fine: false },
};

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
  private sky = new Sky();
  private weather = new Weather();
  private post = new Post();
  private lights = new LightField();
  private grass!: Grass;
  private time = 0;
  overlay: Overlay = 'none';
  picked = -1;
  quality: Quality = 'high';
  style: StyleId = 'cinematic';
  /** Steps down by itself on slow devices until the player picks a setting. */
  auto = true;
  private slowFrames = 0;
  private stats: Record<string, unknown> = {};

  constructor(private canvas: HTMLCanvasElement, private sim: Sim) {
    this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
    this.renderer.info.autoReset = false;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.scene.background = env.uFogCol.value;
    this.scene.fog = new THREE.Fog(0xffffff, 100, 400);
    this.scene.fog.color = env.uFogCol.value;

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
        void main(){ float d = fract(vA * 0.4 - uTime * 0.7); if (d > 0.55) discard; gl_FragColor = vec4(1.6, 0.06, 0.22, uAlpha);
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

    this.scene.add(this.weather.group, this.content, this.route, this.ghost, this.ring);
    this.recallQuality();
    applyStyle(STYLES[this.style]);
    this.sun.shadow.mapSize.setScalar(TIERS[this.quality].shadow);
    setFine(TIERS[this.quality].fine);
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
    this.buildings = new Buildings(sim, this.lights);
    this.horde = new HordeView(sim);
    this.effects = new Effects(sim, this.buildings.carGeometry(), this.lights);
    this.grass = new Grass(this.ground.free, 9000);
    this.content.add(this.ground.group, this.buildings.group, this.buildings.scenery, this.horde.shadow, this.horde.mesh, this.grass.mesh, this.effects.group);
    this.seen = -1;
  }

  showOverlayNow() { this.overlayAge = 99; }

  resize() {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1, tier = TIERS[this.quality];
    this.renderer.setPixelRatio(Math.min(tier.ratio, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    const px = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.post.resize(px.x, px.y, tier.samples, this.renderer.getPixelRatio());
    this.rig.resize(w, h);
  }

  setQuality(q: Quality) {
    if (q === this.quality) return;
    this.quality = q;
    setFine(TIERS[q].fine);
    this.sun.shadow.mapSize.setScalar(TIERS[q].shadow);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.slowFrames = 0;
    this.resize();
    this.keepQuality();
  }

  /** What the player picked in the menu. `auto` starts high and steps down only if frames run slow. */
  chooseQuality(q: Quality | 'auto') {
    this.auto = q === 'auto';
    this.setQuality(q === 'auto' ? 'high' : q);
    this.keepQuality();
  }

  chooseStyle(s: StyleId) {
    this.style = s;
    applyStyle(STYLES[s]);
    try { localStorage.setItem(STYLE, s); } catch { /* Fine, it lasts until the page closes. */ }
  }

  private keepQuality() {
    try { localStorage.setItem(GRAPHICS, `${this.auto ? 'auto' : 'fixed'} ${this.quality}`); } catch { /* It just asks the device again next time. */ }
  }

  private recallQuality() {
    try {
      const s = localStorage.getItem(STYLE);
      if (s && s in STYLES) this.style = s as StyleId;
      const [how, q] = (localStorage.getItem(GRAPHICS) ?? '').split(' ');
      if (!(q in TIERS)) return;
      this.auto = how === 'auto';
      this.quality = q as Quality;
    } catch { /* Storage is off, so start at the top. */ }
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
    const mix = rig.sectorMix, span = rig.span, style = STYLES[this.style];

    env.uTime.value += dt;
    const turned = this.sky.update(sim, dt, this.sun, this.fill, style);
    this.weather.update(sim, dt, this.still);
    this.weather.tint(this.sun, this.fill);
    const clear = style.clear * this.weather.clear;
    const fog = this.scene.fog as THREE.Fog;
    fog.near = env.uFogNear.value = rig.dist * (1.15 * clear + mix * 2.5);
    fog.far = env.uFogFar.value = rig.dist * (3.1 * clear + mix * 5);
    const eye = { x: rig.x, z: rig.z, span };

    let shadows = rig.moved || turned;
    if (rig.moved) this.buildings.look(rig.cam, span < 32 && this.quality !== 'low');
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

    this.buildings.animate(this.time, span < 120);
    this.buildings.setFar(rig.x, rig.z, this.quality === 'low' ? 0 : span > 62 ? 0 : 8 + span * 0.5);

    const u = this.ground.uniforms;
    // The map colours are a tint, so the real city and its lights stay visible underneath.
    u.uSector.value = mix * 0.62;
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
    h.uWalk.value += game;
    this.horde.setFar(span > 30 || this.quality === 'low');
    this.horde.update(alpha, Math.max(game, 0.0001), 1.05 + smooth(20, 95, span) * 1.9, far < 0.99, eye);

    this.effects.play(sim.events, span < 60, eye);
    this.effects.update(game, span < 75, eye);
    this.grass.update(rig.x, rig.z, 1 - smooth(26, 44, span), style.grass ? TIERS[this.quality].grass : 0);

    this.weather.draw(rig.x, rig.z, span, rig.dist, TIERS[this.quality].rain, TIERS[this.quality].mist);

    this.routeAge += dt;
    if (this.routeAge > 1.5) { this.routeAge = 0; this.drawRoute(); }
    this.routeMat.uniforms.uTime.value = this.time;
    const ra = this.routeMat.uniforms.uAlpha;
    ra.value += ((showRoute ? 0.45 + 0.4 * smooth(25, 90, span) : 0) - ra.value) * Math.min(1, dt * 5);
    this.route.visible = ra.value > 0.02;

    const reach = Math.min(96, span * 1.15 + 6);
    this.sun.shadow.intensity = 1 - smooth(110, 140, span);
    if (shadows && span < 140) {
      const c = this.sun.shadow.camera;
      c.left = c.bottom = -reach; c.right = c.top = reach;
      c.near = 1; c.far = 260;
      c.updateProjectionMatrix();
      // Snap to whole shadow texels, or edges shimmer while panning.
      const step = ((reach * 2) / TIERS[this.quality].shadow) * 4;
      const tx = Math.round(rig.x / step) * step, tz = Math.round(rig.z / step) * step;
      this.sun.target.position.set(tx, 0, tz);
      this.sun.position.set(tx, 0, tz).addScaledVector(env.uSunDir.value, 110);
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.lights.render(this.renderer);

    const jolt = this.still ? 0 : this.effects.shake * rig.dist * 0.006;
    if (jolt > 0.0005) {
      rig.cam.position.x += (Math.random() - 0.5) * jolt;
      rig.cam.position.y += (Math.random() - 0.5) * jolt;
      rig.cam.updateMatrixWorld();
    }
    this.renderer.info.reset();
    this.stats = this.post.render(this.renderer, this.scene, rig.cam, {
      exposure: this.sky.exposure * (1 + (style.night - 1) * env.uNight.value), lift: this.sky.lift,
      air: TIERS[this.quality].air ? this.weather.air * style.air * (1 - smooth(55, 100, span)) : 0, steps: TIERS[this.quality].air, sun: this.sun,
      style, mirror: TIERS[this.quality].mirror && span < 75, reach: 0.35 + rig.dist * 0.012, ink: 1 - 0.75 * smooth(45, 100, span), nook: TIERS[this.quality].nook * (1 - smooth(70, 105, span)),
      focus: this.quality === 'low' ? 0 : 0.85 * (1 - smooth(70, 105, span)), glow: 0.34 + env.uNight.value * 0.2,
    });
    this.adapt(dt);
  }
  /** Respect people who have asked their device for less movement. */
  private still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  /** Drops a graphics level when a device clearly cannot keep up. */
  private adapt(dt: number) {
    this.slowFrames = Math.max(0, this.slowFrames + (dt > 0.034 ? 1 : -1));
    if (!this.auto || this.slowFrames < 100) return;
    this.slowFrames = 0;
    if (this.quality !== 'low') this.setQuality(this.quality === 'high' ? 'medium' : 'low');
  }

  get drawInfo() { return { ...this.stats, quality: this.quality }; }

  sectorLabels(): { s: number; name: string; x: number; y: number }[] {
    return SECTOR_DEFS.map((d, s) => {
      // Labels sit towards the top of the sector on screen, clear of the town in the middle.
      const [x, z] = sectorCentre(s), up = 15;
      const p = this.rig.project(x - Math.sin(this.rig.yaw) * up, 0, z - Math.cos(this.rig.yaw) * up);
      return { s, name: d.name, x: p.x, y: p.y };
    });
  }
}
