import * as THREE from 'three';
import { type Kind, N, SECTOR_DEFS, T, sectorCentre } from '../sim/config';
import { isSite, type Plan, type Sim, type Struct } from '../sim/sim';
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

/** Fingers rather than a mouse: these chips pay far more for smooth edges and haze than for plain pixels. */
const TOUCH = window.matchMedia?.('(pointer: coarse)').matches ?? false;
if (TOUCH) TIERS.high = { ...TIERS.high, samples: 2, air: 8 };

/** What Auto moves through, best first. Fewer pixels come before fewer effects, because that shows least. */
const RUNGS: { q: Quality; ratio: number }[] = [
  { q: 'high', ratio: 2 }, { q: 'high', ratio: 1.7 }, { q: 'high', ratio: 1.4 }, { q: 'medium', ratio: 1.3 }, { q: 'low', ratio: 1 },
];
/** Milliseconds a frame: slower than SLOW steps down, quicker than EASY for long enough steps up. */
const SLOW = 24, EASY = 18.5;
/** Seconds: how long an average runs, and how long things must go well before trying a better look. */
const WINDOW = 2, PATIENCE = 30;

const FLARE_LIFE = 6;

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
  private woundAge = 0;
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
  private rung = 0;
  private spent = 0;
  private frames = 0;
  private uneven = 0;
  private quiet = 3;
  private good = 0;
  private wait = PATIENCE;
  private triedUp = -1;
  private rose = -1;
  private locked = true;
  /** Set while frames are being held back on purpose, so Auto does not mistake that for a slow device. */
  resting = false;
  private sinceBuild = 99;
  /** Whether this frame rebuilt the town, and whether the last one did. Its cost shows in the next frame's time. */
  private built = false;
  private heavy = false;
  private flare: THREE.Mesh;
  private flareAt = { x: 0, z: 0, left: 0, age: 0, uLeft: { value: 0 }, uAge: { value: 0 } };
  private stats: Record<string, unknown> = {};

  constructor(private canvas: HTMLCanvasElement, private sim: Sim) {
    this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: false, depth: false, stencil: false });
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

    this.flare = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: { uLeft: this.flareAt.uLeft, uAge: this.flareAt.uAge }, transparent: true, depthWrite: false, depthTest: false, premultipliedAlpha: true,
      vertexShader: 'varying vec2 vQ; void main() { vQ = position.xz * 1.25; gl_Position = projectionMatrix * modelViewMatrix * vec4(position * 1.25, 1.0); }',
      fragmentShader: `uniform float uLeft, uAge; varying vec2 vQ;
        void main() {
          float d = length(vQ), beat = 0.72 + 0.28 * sin(uAge * 7.0), on = min(1.0, uAge * 5.0) * min(1.0, uLeft * 1.5);
          // It lands wide and closes in on the spot.
          float r = 1.0 + 0.22 * exp(-uAge * 7.0), px = fwidth(d), wide = max(0.028, px * 1.3), off = abs(d - r);
          // A pale line no fire has the colour of, cased in black so it holds against flames and snow alike.
          float line = 1.0 - smoothstep(wide, wide + px, off), casing = 1.0 - smoothstep(wide * 2.0, wide * 3.2 + px, off);
          float turn = atan(vQ.y, vQ.x) + uAge * 0.35, a = (fract(turn / 1.5708) - 0.5) * 1.5708;
          // Four arrowheads point in at the spot from outside the line.
          vec2 p = vec2(d * sin(a), d * cos(a) - r);
          float tip = max(abs(p.x) * 0.9 - (p.y - 0.03), p.y - 0.2), head = 1.0 - smoothstep(-px, px, tip), shell = 1.0 - smoothstep(0.02, 0.05 + px, tip);
          float glow = exp(-off * 9.0) * 0.3 * beat + 0.05 * smoothstep(1.0, 0.2, d);
          float wave = fract(uAge * 0.8), ripple = (1.0 - smoothstep(px, px * 2.5 + 0.02, abs(d - r * (1.0 - wave * 0.55)))) * (1.0 - wave) * 0.55;
          float solid = max(max(line, head), ripple) * on, dark = max(casing, shell) * 0.6 * on;
          gl_FragColor = vec4(vec3(1.9, 1.75, 0.75) * solid * (0.85 + 0.15 * beat) + vec3(1.6, 1.0, 0.2) * glow * on, max(solid, dark));
        }`,
    }));
    this.flare.renderOrder = 6;
    this.flare.visible = false;

    this.scene.add(this.weather.group, this.content, this.route, this.ghost, this.ring, this.flare);
    this.recallQuality();
    applyStyle(STYLES[this.style]);
    this.sun.shadow.mapSize.setScalar(TIERS[this.quality].shadow);
    setFine(TIERS[this.quality].fine);
    this.setSim(sim);
    this.resize();
  }

  /** Points the view at a different town, dropping everything drawn for the old one. */
  setSim(sim: Sim) {
    for (const part of [this.ground, this.buildings, this.horde, this.effects, this.grass]) part?.dispose();
    this.content.clear();
    this.hideFocus();
    this.settle();
    this.sim = sim;
    this.ground = new Ground(sim);
    this.buildings = new Buildings(sim, this.lights, this.rig.sees);
    this.horde = new HordeView(sim);
    this.effects = new Effects(sim, this.buildings, this.lights, this.rig.sees);
    this.grass = new Grass(this.ground.free, 9000);
    this.content.add(this.ground.group, this.buildings.group, this.buildings.scenery, this.horde.group, this.grass.mesh, this.effects.group);
    this.seen = -1;
    this.sinceBuild = 99;
  }

  showOverlayNow() { this.overlayAge = 99; }

  resize() {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1, tier = TIERS[this.quality];
    this.renderer.setPixelRatio(Math.min(this.auto ? RUNGS[this.rung].ratio : tier.ratio, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    const px = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.post.resize(px.x, px.y, tier.samples, this.renderer.getPixelRatio());
    this.rig.resize(w, h);
  }

  setQuality(q: Quality) {
    this.stand(this.auto ? RUNGS.findIndex((r) => r.q === q) : 0, q);
  }

  /** Moves to a graphics level, and to a step of the Auto ladder. */
  private stand(rung: number, q: Quality) {
    this.settle();
    if (q === this.quality) {
      if (rung === this.rung) return;
      this.rung = rung;
      this.resize();
      this.keepQuality();
      return;
    }
    this.rung = rung;
    this.quality = q;
    setFine(TIERS[q].fine);
    this.sun.shadow.mapSize.setScalar(TIERS[q].shadow);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.resize();
    this.keepQuality();
  }

  /** What the player picked in the menu. `auto` starts high, steps down if frames run slow, and back up when there is room. */
  chooseQuality(q: Quality | 'auto') {
    this.auto = q === 'auto';
    this.wait = PATIENCE;
    this.triedUp = this.rose = -1;
    this.locked = true;
    this.setQuality(q === 'auto' ? 'high' : q);
    // The same level can still mean a different resolution under Auto.
    this.resize();
    this.keepQuality();
  }

  chooseStyle(s: StyleId) {
    this.style = s;
    applyStyle(STYLES[s]);
    try { localStorage.setItem(STYLE, s); } catch { /* Fine, it lasts until the page closes. */ }
  }

  private keepQuality() {
    try { localStorage.setItem(GRAPHICS, `${this.auto ? 'auto' : 'fixed'} ${this.quality}${this.auto && RUNGS[this.rung].ratio < TIERS[this.quality].ratio ? ` ${RUNGS[this.rung].ratio}` : ''}`); } catch { /* It just asks the device again next time. */ }
  }

  private recallQuality() {
    try {
      const s = localStorage.getItem(STYLE);
      if (s && s in STYLES) this.style = s as StyleId;
      const [how, q, ratio] = (localStorage.getItem(GRAPHICS) ?? '').split(' ');
      if (!(q in TIERS)) return;
      this.auto = how === 'auto';
      this.quality = q as Quality;
      this.rung = Math.max(RUNGS.findIndex((r) => r.q === q), RUNGS.findIndex((r) => r.q === q && r.ratio === Number(ratio)));
      // A device can have had a bad day, so ask again soon, once, each time the game starts.
      if (this.auto && this.rung > 0) this.wait = 8;
    } catch { /* Storage is off, so start at the top. */ }
  }

  /** Shows what a drag would build: good tiles in white, blocked ones in red. */
  showPlan(p: Plan | null, range = 0, land: number[] = []) {
    this.ghost.visible = p !== null;
    this.ring.visible = false;
    if (!p) return;
    const s = new Shape();
    for (const t of p.tiles) {
      const c = !t.ok ? 0xe0344a : p.tool === 'clear' ? 0xff8a3c : 0xffffff;
      s.quad([t.x + 0.05, 0.06, t.z + 0.95], [t.x + 0.95, 0.06, t.z + 0.95], [t.x + 0.95, 0.06, t.z + 0.05], [t.x + 0.05, 0.06, t.z + 0.05], c);
    }
    // The ground a sawmill or quarry would work, or the homes a service would reach.
    for (const i of land) {
      const x = i % N, z = Math.floor(i / N), y = this.sim.terrain[i] === T.Mountain ? 1.6 : 0.07;
      s.quad([x + 0.12, y, z + 0.88], [x + 0.88, y, z + 0.88], [x + 0.88, y, z + 0.12], [x + 0.12, y, z + 0.12], isSite(p.tool as Kind) ? 0xffc83d : 0x49c98a);
    }
    this.ghost.geometry.dispose();
    this.ghost.geometry = s.build();
    const half = Math.sqrt(p.tiles.length) / 2;
    if (range && p.tiles.length) this.showRange(p.tiles[0].x + half, p.tiles[0].z + half, range);
  }
  showRange(x: number, z: number, r: number) {
    this.ring.visible = r > 0;
    this.ring.position.set(x, 0.07, z);
    this.ring.scale.setScalar(Math.max(0.01, r));
  }

  /**
   * A flare ring on the ground, to mark where the player has called for fire. `left` is how many seconds it
   * still has to burn. It counts down by itself in game time, and may be called again every frame.
   */
  /** Brightness of the current lightning flash. */
  get lightning() { return this.weather.flash; }
  focusRing(x: number, z: number, r = 2.5, left = FLARE_LIFE) {
    const f = this.flareAt;
    if (left <= 0) { this.hideFocus(); return; }
    if (f.left <= 0 || f.x !== x || f.z !== z || left > f.left + 0.5) f.age = 0;
    f.x = x; f.z = z; f.left = left;
    this.flare.position.set(x, 0.09, z);
    this.flare.scale.setScalar(r);
  }
  hideFocus() { this.flareAt.left = 0; this.flare.visible = false; }

  private burnFlare(dt: number, game: number) {
    const f = this.flareAt;
    this.flare.visible = f.left > 0;
    if (f.left <= 0) return;
    f.age += dt;
    f.uAge.value = f.age;
    f.uLeft.value = f.left;
    const r = this.flare.scale.x, k = Math.min(1, f.age * 5, f.left * 1.5) * (0.85 + 0.25 * Math.sin(f.age * 7));
    this.lights.add(f.x, f.z, r * 2.2, [1, 0.6, 0.2], 0.9 * k);
    f.left -= game;
  }

  /**
   * The building drawn nearest a point on the canvas, judged by its whole body from the ground to its top,
   * so tall ones can be tapped anywhere. Of several under the finger, the one in front wins.
   */
  pickStruct(px: number, py: number): Struct | null {
    const { rig, sim } = this, cam = rig.cam.position, SLOP = 24, tilt = Math.cos(rig.yaw), lean = Math.sin(rig.yaw);
    let best: Struct | null = null, bestOff = SLOP, bestFar = Infinity;
    for (const s of sim.structs) {
      if (!s) continue;
      const x = s.x + s.size / 2, z = s.z + s.size / 2, half = s.size * 0.4;
      if (!rig.sees(x, z, 6, 1.5)) continue;
      const a = rig.project(x, 0, z), b = rig.project(x, this.buildings.tall(s), z), side = rig.project(x + tilt * half, 0, z - lean * half);
      if (!a.front) continue;
      const dx = b.x - a.x, dy = b.y - a.y, k = Math.min(1, Math.max(0, ((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy || 1)));
      const off = Math.max(0, Math.hypot(px - a.x - dx * k, py - a.y - dy * k) - Math.hypot(side.x - a.x, side.y - a.y));
      const far = Math.hypot(x - cam.x, cam.y, z - cam.z);
      if (off < bestOff - 0.5 || (off <= bestOff + 0.5 && far < bestFar)) { best = s; bestOff = off; bestFar = far; }
    }
    return best;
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
    const panned = rig.moved;
    if (panned) this.buildings.look(span < 32 && this.quality !== 'low');
    // Buildings fall by the dozen in a siege, so a few losses are redrawn together.
    this.sinceBuild += dt;
    if (this.seen !== sim.version && (!sim.attacking || this.sinceBuild > 0.25)) {
      this.sinceBuild = 0;
      this.built = true;
      this.seen = sim.version;
      this.ground.refresh();
      this.buildings.refresh(this.time);
      this.overlayAge = this.routeAge = 99;
      shadows = true;
    } else if (this.buildings.unsettled) {
      this.buildings.grow(this.time);
      shadows = true;
    }
    rig.moved = false;

    this.buildings.recoil(sim.events, this.time);
    this.buildings.animate(this.time, span < 120);
    // Damage shows a moment after it is done, a few times a second at most.
    this.woundAge += dt;
    if (this.woundAge > 0.35) { this.woundAge = 0; this.buildings.weather(); }
    this.buildings.setFar(rig.x, rig.z, this.quality === 'low' ? 0 : span > 62 ? 0 : 8 + span * 0.5, 1 - 0.5 * mix);

    this.ground.coarsen(span > 200);

    const u = this.ground.uniforms;
    // The map colours are a tint, so the real city and its lights stay visible underneath.
    u.uSector.value = mix * 0.62;
    u.uLines.value = smooth(40, 80, span) * 0.75;
    u.uLine.value = 0.12 + span * 0.0032;
    u.uTime.value = this.time;
    u.uPicked.value = this.picked;
    env.uAfar.value = smooth(75, 130, span);
    const far = smooth(70, 105, span);
    u.uMassOn.value = far;
    this.massAge += dt;
    if (far > 0 && this.massAge > 0.12) { this.massAge = 0; this.ground.updateMass(); }
    this.overlayAge += dt;
    if (this.overlayAge > 1) { this.overlayAge = 0; this.ground.setOverlay(this.overlay); }
    this.ground.trimSheet();

    // Creatures grow a little with distance so the front line stays readable at district zoom.
    const h = this.horde.uniforms;
    h.uWalk.value += game;
    this.horde.update(alpha, Math.max(game, 0.0001), 1.05 + smooth(20, 95, span) * 1.9, far < 0.99, this.quality === 'low' ? -1 : 1 - smooth(26, 34, span), rig.cam.position, rig.walls);

    this.effects.play(sim.events, span < 60, eye);
    this.effects.update(game, span < 75, eye, TIERS[this.quality].grass, this.still, alpha);
    this.grass.update(rig.x, rig.z, 1 - smooth(26, 44, span), style.grass ? TIERS[this.quality].grass : 0, panned, rig.sees);
    this.burnFlare(dt, game);

    this.weather.draw(rig.x, rig.z, span, rig.dist, TIERS[this.quality].rain, TIERS[this.quality].mist);

    this.routeAge += dt;
    this.routeMat.uniforms.uTime.value = this.time;
    const ra = this.routeMat.uniforms.uAlpha;
    ra.value += ((showRoute ? 0.45 + 0.4 * smooth(25, 90, span) : 0) - ra.value) * Math.min(1, dt * 5);
    this.route.visible = ra.value > 0.02;
    if (this.route.visible && this.routeAge > 1.5) { this.routeAge = 0; this.drawRoute(); }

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

  /** Forgets recent timings. Loading, resizing and coming back to the tab all make frames long for no lasting reason. */
  settle(seconds = 1) {
    this.quiet = Math.max(this.quiet, seconds);
    this.spent = this.frames = this.uneven = 0;
  }

  /** Steps the graphics down when a device cannot keep up, and back up when it has long had time to spare. */
  private adapt(dt: number) {
    const heavy = this.heavy;
    this.heavy = this.built;
    this.built = false;
    if (!this.auto || this.resting || heavy) return;
    if (this.quiet > 0) { this.quiet -= dt; return; }
    this.spent += dt;
    this.frames++;
    if (Math.abs(dt - 0.0334) > 0.002) this.uneven++;
    if (this.rose >= 0) this.rose += dt;
    if (this.spent < WINDOW) return;
    const ms = (this.spent / this.frames) * 1000;
    // Exactly 30 a second, frame after frame, however little there is to draw, means the phone is holding the rate down.
    const steady = this.uneven < this.frames * 0.1;
    this.spent = this.frames = this.uneven = 0;
    this.good = ms < EASY ? this.good + WINDOW : 0;
    if (ms > SLOW) {
      // Battery saver does that, and the lowest level would then cost looks and gain nothing.
      if (!steady) this.locked = false;
      if (this.quality === 'medium' && this.locked) return;
      // If the last step up did not hold, wait longer before the next.
      if (this.rose >= 0 && this.rose < 60 && this.triedUp === this.rung) this.wait = Math.min(600, Math.max(PATIENCE, this.wait) * 2);
      this.rose = -1;
      this.climb(1);
    } else {
      this.locked = false;
      if (this.good >= this.wait && this.climb(-1)) {
        this.triedUp = this.rung;
        this.rose = 0;
        this.wait = Math.max(this.wait, PATIENCE);
      }
    }
  }

  /** Moves along the ladder, past steps that look the same on this screen. */
  private climb(way: 1 | -1): boolean {
    const dpr = window.devicePixelRatio || 1, now = RUNGS[this.rung];
    this.good = 0;
    for (let i = this.rung + way; i >= 0 && i < RUNGS.length; i += way) {
      const r = RUNGS[i];
      if (r.q === now.q && Math.min(r.ratio, dpr) === Math.min(now.ratio, dpr)) continue;
      this.stand(i, r.q);
      return true;
    }
    return false;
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
