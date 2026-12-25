import * as THREE from 'three';
import { HIVE_SECTOR, N, SECTOR, SECTORS, SECTOR_DEFS, Soil, T, TILES, Z, idx, inside, isOuter, sectorCentre } from '../sim/config';
import { hash01 } from '../sim/rng';
import type { Sim, SimEvent, Struct } from '../sim/sim';
import { dress } from './env';
import type { LightField } from './lightfield';
import { COLORS as C, LOOKS, SINGLE_MODELS, makeModels } from './models';
import { Shape, release } from './geometry';
import { SURFACE, SURFACE_TABLE } from './surfaces';

/** What turns on top of a tower: as built, then its two refits. */
const GUN_HEADS = ['gunhead', 'flakhead', 'longhead'], MORTAR_HEADS = ['mortarhead', 'firehead', 'greathead'];

const TABLE = `const float KINDS[${SURFACE_TABLE.length * 5}] = float[](${SURFACE_TABLE.flat().map((v) => v.toFixed(3)).join(', ')});`;

/** Painted, bricked, tiled or steel surfaces, windows that light up at night in buildings with power, and signs that shine in colour. */
export function litMaterial() {
  return dress(new THREE.MeshStandardMaterial({ vertexColors: true }), {
    key: 'lit',
    vertHead: `attribute float glow, lit, surf; varying float vGlow; flat varying vec4 vSurf; flat varying vec4 vMade; ${TABLE}`,
    // `lit` carries two things: tens are eighths of the building's health gone, the rest is whether it has power.
    vert: 'float hurt = floor(lit * 0.1 + 0.001); vGlow = glow * (lit - hurt * 10.0); int kind = int(surf + 0.5) * 5; vSurf = vec4(KINDS[kind], KINDS[kind + 1], KINDS[kind + 2], KINDS[kind + 3]); vMade = vec4(KINDS[kind + 4], hurt * 0.125, glow, fract(sin(dot(floor(instanceMatrix[3].xz), vec2(12.9898, 78.233))) * 4375.85));',
    fragHead: 'varying float vGlow; flat varying vec4 vSurf; flat varying vec4 vMade;',
    frag: /* glsl */ `
      rough = vSurf.w;
      metal = vMade.x;
      float hurt = vMade.y, along = dot(vW.xz, vec2(face.z, -face.x));
      if (metal > 1.5) {
        // A whole wall of windows worked out here. Each cell is a room with a light of its own.
        vec2 at = vec2(along - dot(floor(vW.xz) + 0.5, vec2(face.z, -face.x)), vW.y) * (vMade.z < 1.5 ? vec2(9.0, 5.0) : vMade.z < 2.5 ? vec2(8.0, 3.6) : vec2(5.0, 4.6)) + vec2(0.5, 0.0);
        vec2 wide = vMade.z < 1.5 ? vec2(0.27, 0.33) : vMade.z < 2.5 ? vec2(0.45, 0.4) : vec2(0.485, 0.27);
        vec2 w = fwidth(at) * 0.75 + 0.001, off = abs(fract(at) - 0.5), in2 = 1.0 - smoothstep(wide - w, wide + w, off);
        // Windows too small to draw blend into their average, so distant towers never sparkle.
        float blur = smoothstep(0.25, 0.7, max(w.x, w.y)), pane = mix(in2.x * in2.y, wide.x * wide.y * 4.0, blur);
        vec2 cell = floor(at);
        float own = fract(sin(dot(cell + floor(vW.xz) * 3.0 + face.xz * 5.0, vec2(12.9898, 78.233))) * 4375.85), whole = step(hurt * 0.9, fract(own * 17.3));
        float home = mix(smoothstep(0.48, 0.56, own) * (0.35 + own), 0.5, blur) * min(vGlow, vMade.z) / vMade.z * whole;
        vec3 look = reflect(normalize(vW - cameraPosition), face);
        look.y += 0.55;
        // Tinted glass: the sky slides over the whole wall in broad streaks, and only a blind here and there breaks it.
        vec3 dye = mix(vec3(0.45, 0.62, 0.72), diffuseColor.rgb / (max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) + 0.05), step(1.5, vMade.z) * step(vMade.z, 2.5));
        float sweep = 0.16 + 0.75 * smoothstep(0.35, 0.72, texture2D(uNoise, vec2(along * 0.12 + vW.y * 0.09, vW.y * 0.05 - along * 0.05) + floor(vW.xz) * 0.37).b);
        vec3 glass = skyAt(normalize(look), 0.05) * dye * sweep * (0.8 + 0.3 * fract(own * 7.1) + 0.5 * step(0.9, fract(own * 3.7)) * (1.0 - blur)) * (1.0 - uNight * 0.75) * mix(0.25, 1.0, whole);
        totalEmissiveRadiance += pane * (glass + mix(vec3(1.0, 0.56, 0.2), vec3(0.75, 0.85, 1.0), step(0.86, own) * (1.0 - blur)) * home * uNight * 1.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.06, 0.08), pane);
        rough = mix(vSurf.w, 0.12, pane);
        metal = 0.0;
      } else if (vGlow > 0.0) {
        // Glass mirrors the sky by day and shows a lit room at night.
        rough = 0.07;
        float held = step(hurt * 0.8, fract(vGlow * 57.3));
        bent += (texture2D(uNoise, vW.xz * 0.35 + vW.y * 0.3).rgb - 0.5) * 0.05;
        diffuseColor.rgb *= 0.5;
        #ifdef FINE
          // A room sits behind the pane: curtains to the sides, a ceiling lamp, darker towards the floor.
          vec2 pane = fract(vec2(dot(vW.xz, vec2(face.z, -face.x)) * 7.0, vW.y * 7.0));
          float room = (0.55 + 0.6 * pane.y) * (0.75 + 0.4 * smoothstep(0.15, 0.4, abs(pane.x - 0.5)));
        #else
          float room = 1.0;
        #endif
        totalEmissiveRadiance += vec3(1.0, 0.56, 0.2) * vGlow * uNight * 2.1 * room * held;
        vec3 look = reflect(normalize(vW - cameraPosition), normalize(bent));
        // Seen from above, real panes mostly mirror the street. Tipping them up a little shows more sky.
        look.y += 0.7;
        // No two panes sit quite flat, and blinds are drawn in some, so each window has its own look.
        float own = fract(vGlow * 91.7), streak = texture2D(uNoise, vec2(dot(vW.xz, vec2(face.z, -face.x)) + vW.y * 0.7, own) * 0.9).g;
        float shine = (0.16 + 0.5 * own * own) * (0.35 + 1.3 * smoothstep(0.35, 0.7, streak));
        totalEmissiveRadiance += skyAt(normalize(look), 0.05) * shine * (1.0 - uNight * 0.8) * (0.3 + 0.7 * held);
      } else if (vMade.z >= 0.0) {
        float flatTop = smoothstep(0.97, 0.99, face.y);
        vec4 grime = texture2D(uNoise, vec2(dot(vW.xz, vec2(face.z, -face.x)) * 0.4, vW.y * 0.09) + 0.3 * floor(vW.xz));
        float worn = mix(0.8 + 0.4 * grime.g, 0.74 + 0.52 * texture2D(uNoise, vW.xz * 0.7).b, flatTop);
        #ifdef FINE
          vec2 t = skin(vSurf.x, vSurf.y, vSurf.z, vW, face, bent);
          worn *= t.x;
          // Rust and dirt take the shine off metal.
          float rust = metal * smoothstep(0.5, 0.75, grime.r + t.y * 0.25);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.09, 0.04), rust * 0.35);
          metal *= 1.0 - rust * 0.8;
          rough = clamp(rough + (t.y - 0.15) * 0.4 + rust * 0.4 + (grime.g - 0.5) * 0.15, 0.08, 1.0);
        #endif
        diffuseColor.rgb *= mix(1.0, worn, 1.0 - uFlat);
        diffuseColor.rgb *= 1.0 + flatTop * 0.18;
        // Flat roofs are what the player sees most, so each is laid in its own stuff: tar, felt, tin, tile or pale stone.
        if (flatTop > 0.0 && vSurf.x == ${SURFACE_TABLE[SURFACE.gravel][0].toFixed(1)}) {
          float pick = vMade.w * 6.0;
          vec3 roof = pick < 1.0 ? vec3(0.5, 0.56, 0.66) : pick < 2.0 ? vec3(2.0, 1.05, 0.72) : pick < 3.0 ? vec3(3.0, 2.85, 2.55) : pick < 4.0 ? vec3(1.05, 1.6, 1.15) : pick < 5.0 ? vec3(1.6, 1.9, 2.3) : vec3(1.1);
          diffuseColor.rgb *= mix(vec3(1.0), roof, flatTop);
        }
        mirror = uWet * flatTop * 0.3;
      }
      else totalEmissiveRadiance += diffuseColor.rgb * -vGlow * (0.25 + uNight * 1.9);
      if (hurt > 0.0) {
        // Soot licks upwards from where it burned, plaster cracks, and the worst of it still glows.
        vec4 burn = texture2D(uNoise, vec2(along * 0.33, vW.y * 0.14) + vW.xz * 0.21);
        float black = smoothstep(1.0 - hurt * 1.25, 1.35 - hurt * 1.25, burn.r * 0.75 + burn.b * 0.4) * 0.9;
        float crack = (1.0 - smoothstep(0.0, 0.022, abs(texture2D(uNoise, vec2(along + vW.x * 0.3, vW.y) * 0.42).g - 0.5))) * smoothstep(0.1, 0.35, hurt);
        diffuseColor.rgb *= (1.0 - black) * (1.0 - crack * 0.75) + 0.035 * black;
        rough = mix(rough, 0.95, black);
        metal *= 1.0 - black;
        totalEmissiveRadiance *= 1.0 - black * 0.85;
        totalEmissiveRadiance += vec3(1.0, 0.2, 0.03) * crack * black * smoothstep(0.55, 0.9, hurt) * (0.12 + 1.1 * uNight);
      }`,
  });
}

/** Trees lean with the wind, more towards the top, and let some sun through their leaves. */
function leafMaterial() {
  return dress(new THREE.MeshStandardMaterial({ vertexColors: true }), {
    key: 'leaf',
    vertHead: 'uniform sampler2D uNoise; uniform float uTime; varying float vUp;',
    fragHead: '#define SOFT\nvarying float vUp; uniform float uAfar;',
    vert: /* glsl */ `
      vUp = transformed.y;
      #ifdef USE_INSTANCING
        vec2 root = instanceMatrix[3].xz;
        float gust = texture2D(uNoise, root * 0.02 + uTime * vec2(0.05, 0.02)).b - 0.35;
        transformed.xz += (vec2(0.8, 0.4) * gust * 0.16 + sin(uTime * 2.1 + root.x * 3.0) * 0.012) * transformed.y * transformed.y;
      #endif`,
    frag: /* glsl */ `
      rough = 0.7;
      #ifdef FINE
        vec2 t = skin(11.0, 1.9, 1.5, vW, face, bent);
        diffuseColor.rgb *= mix(t.x * 1.25, 1.0, uFlat);
      #endif
      diffuseColor.rgb *= 0.6 + 0.4 * smoothstep(0.0, 0.8, vUp);
      // A wood seen from high up is one soft canopy, not a scatter of black specks.
      bent = normalize(mix(bent, vec3(0.0, 1.0, 0.0), uAfar * 0.85));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.2, 0.06), uAfar * 0.6);
      vec3 sight = normalize(vW - cameraPosition);
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 1.1, 0.4) * uSunCol * pow(max(dot(sight, uSunDir), 0.0), 2.0) * 0.55 * cloudShade(vW.xz);`,
  });
}

/** One instanced mesh that grows as needed. It keeps a full list, and hands the graphics card only what the camera can see. */
class Batch {
  mesh!: THREE.InstancedMesh;
  private lit!: THREE.InstancedBufferAttribute;
  private cap = 0;
  n = 0;
  constructor(private parent: THREE.Object3D, private geo: THREE.BufferGeometry, private mat: THREE.Material, private shadow = true) {
    this.reserve(16);
  }
  private reserve(cap: number) {
    const old = this.mesh;
    const geo = this.geo.clone();
    this.lit = new THREE.InstancedBufferAttribute(new Float32Array(cap).fill(1), 1);
    geo.setAttribute('lit', this.lit);
    this.mesh = new THREE.InstancedMesh(geo, this.mat, cap);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.castShadow = this.mesh.receiveShadow = this.shadow;
    this.mesh.frustumCulled = false;
    const ends = this.geo.userData.ends as number[];
    this.mesh.onBeforeShadow = () => geo.setDrawRange(0, ends[0]);
    this.mesh.onAfterShadow = () => geo.setDrawRange(0, ends[Batch.trim ? 2 : 1]);
    this.mesh.onBeforeRender = () => geo.setDrawRange(0, ends[Batch.trim ? 2 : 1]);
    if (old) {
      this.parent.remove(old);
      old.geometry.dispose();
      old.dispose();
    }
    this.parent.add(this.mesh);
    this.cap = cap;
  }
  /** Window frames and the like, worth drawing only up close. */
  static trim = true;
  private all = new Float32Array(16 * 20);
  begin() { this.n = 0; }
  add(m: THREE.Matrix4, tint: THREE.Color, lit: number) {
    if (this.n * 20 >= this.all.length) { const old = this.all; this.all = new Float32Array(old.length * 2); this.all.set(old); }
    this.all.set(m.elements, this.n * 20);
    tint.toArray(this.all, this.n * 20 + 16);
    this.all[this.n * 20 + 19] = lit;
    this.n++;
  }
  /** Stretches one entry upwards, which is all a rising building does. */
  raise(i: number, tall: number) { this.all[i * 20 + 5] = tall; }
  /** Changes how lit, how damaged and what colour one entry is. */
  mark(i: number, tint: THREE.Color, lit: number) {
    tint.toArray(this.all, i * 20 + 16);
    this.all[i * 20 + 19] = lit;
  }
  /** Copies the visible part of the list across. */
  end(seen: (x: number, z: number) => boolean) {
    if (this.n > this.cap) this.reserve(Math.max(this.n, this.cap * 2));
    const { all } = this, at = this.mesh.instanceMatrix.array, col = this.mesh.instanceColor!.array;
    let k = 0;
    for (let i = 0; i < this.n; i++) {
      const o = i * 20;
      if (!seen(all[o + 12], all[o + 14])) continue;
      for (let j = 0; j < 16; j++) at[k * 16 + j] = all[o + j];
      for (let j = 0; j < 3; j++) col[k * 3 + j] = all[o + 16 + j];
      this.lit.array[k++] = all[o + 19];
    }
    this.mesh.count = k;
    this.mesh.visible = k > 0;
    if (!k) return;
    for (const a of [this.mesh.instanceMatrix, this.mesh.instanceColor!, this.lit]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, k * a.itemSize);
      a.needsUpdate = true;
    }
  }
}

const mat4 = new THREE.Matrix4(), quat = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
/** Seconds a new building takes to rise out of the ground. */
const RISE = 0.6;
/** A level rectangle, facing up. */
const flat = (s: Shape, x0: number, z0: number, x1: number, z1: number, y: number, c: number) =>
  s.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], c);
function place(x: number, y: number, z: number, yaw = 0, s = 1, sy = s) {
  return mat4.compose(pos.set(x, y, z), quat.setFromAxisAngle(UP, yaw), scl.set(s, sy, s));
}

/** A square block of map: which trees could grow there, by species, and the ones drawn now. */
interface Wood { spots: number[][]; meshes: (THREE.InstancedMesh | null)[]; mid: number[]; half: number; full: number[]; stale: boolean }
/** Blocks of trees are this wide where the city starts, and a whole sector further out. */
const BLOCK = SECTOR / 2;

const TREES = [['pine', 'pineFar'], ['oak', 'oakFar'], ['birch', 'oakFar']];

export class Buildings {
  group = new THREE.Group();
  /** Scenery that stays full height at every zoom. */
  scenery = new THREE.Group();
  private batches: Record<string, Batch> = {};
  private roads: THREE.Mesh;
  private lots: THREE.Mesh;
  private zones: THREE.Mesh;
  private woods: Wood[] = [];
  private models = makeModels();
  private white = new THREE.Color(1, 1, 1);
  private tint = new THREE.Color();
  private roadWas = new Uint8Array(TILES);
  private lotWas = new Uint8Array(TILES);
  /** When each building was first drawn, so new ones can rise out of the ground. */
  private born = new Map<number, number>();
  private first = true;
  /** Entries still on their way up, with their full height. */
  private rising: { b: Batch; at: number; full: number; born: number }[] = [];
  private bornNow = -10;

  constructor(private sim: Sim, private lights: LightField, private sees: (x: number, z: number, margin: number, y?: number) => boolean) {
    const mat = litMaterial();
    for (const [name, geo] of Object.entries(this.models)) {
      if (/^(pine|oak|birch|car|ruin|rubble|walker)/.test(name)) continue;
      this.batches[name] = new Batch(name === 'nest' || name === 'spire' ? this.scenery : this.group, geo, mat);
    }
    this.roads = new THREE.Mesh(new THREE.BufferGeometry(), dress(new THREE.MeshStandardMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), {
      key: 'road',
      vertHead: 'attribute float surf; varying float vKind;', vert: 'vKind = surf;', fragHead: 'varying float vKind;',
      // Worn tarmac, laid paving and mown lawns
      frag: /* glsl */ `
        float worn = texture2D(uNoise, vW.xz * 0.09).g, oil = texture2D(uNoise, vW.xz * 0.21).r;
        bool lawn = diffuseColor.g > diffuseColor.r * 1.15 && diffuseColor.g > diffuseColor.b * 1.5;
        diffuseColor.rgb *= 0.7 + 0.45 * worn;
        rough = lawn ? 0.95 : 0.8 - 0.35 * smoothstep(0.55, 0.75, oil);
        #ifdef FINE
          vec2 t = skin(lawn ? 7.0 : vKind, lawn ? 1.4 : vKind == 2.0 ? 2.0 : 1.6, lawn ? 0.9 : 0.6, vW, face, bent);
          diffuseColor.rgb *= mix(t.x, 1.0, uFlat);
        #endif
        if (!lawn) mirror = uWet * (0.35 + 0.65 * smoothstep(0.42, 0.6, texture2D(uNoise, vW.xz * 0.13).b));
        rough = mix(rough, 0.1, mirror);`,
    }));
    this.roads.receiveShadow = true;
    // Lawns and yards change with every building, streets hardly ever, so they are kept apart.
    this.lots = new THREE.Mesh(new Shape().build(), this.roads.material);
    this.lots.receiveShadow = true;
    this.roads.renderOrder = this.lots.renderOrder = 1;
    this.zones = new THREE.Mesh(new THREE.BufferGeometry(), dress(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.42, depthWrite: false }), { key: 'zone' }));
    this.group.add(this.roads, this.lots, this.zones);
    this.seedWoods();
  }

  dispose() {
    release(this.group);
    release(this.scenery);
    this.treeMat.dispose();
    for (const g of this.shapes) g?.dispose();
  }

  /** A model that something else draws. */
  model(name: 'car' | 'ruin' | 'rubble' | 'walker' | 'trooper') { return this.models[name]; }

  refresh(now: number) {
    const { sim } = this;
    for (const b of Object.values(this.batches)) b.begin();
    this.rising.length = 0;
    this.parts.clear();
    this.marks.clear();
    for (const s of sim.structs) {
      if (!s) continue;
      if (!this.born.has(s.id)) this.born.set(s.id, this.first ? -10 : now);
      this.bornNow = this.born.get(s.id)!;
      if (now - this.bornNow >= RISE) this.bornNow = -10;
      this.addStruct(s);
    }
    this.bornNow = -10;
    this.first = false;
    for (const id of this.born.keys()) if (!this.parts.has(id)) this.born.delete(id);
    this.lift(now);
    for (const n of sim.nests()) {
      const [x, z] = sectorCentre(n);
      this.batches.nest.add(place(x, 0, z, n, n === HIVE_SECTOR ? 2.4 : 1.6), this.white, 1);
      for (let k = 0; k < 44; k++) {
        const a = hash01(k + n * 100) * 6.28, r = 5 + hash01(k * 3 + n * 50) * 13;
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        const i = idx(px | 0, pz | 0);
        if (sim.terrain[i] > T.Forest || sim.at[i] || sim.road[i]) continue;
        this.batches.spire.add(place(px, 0, pz, a * 5, 0.6 + hash01(k * 7) * 1.7), this.white, 1);
      }
    }
    for (let i = 0; i < TILES; i++) {
      if (sim.soil[i] !== Soil.Ore || hash01(i * 5) > 0.55 || sim.terrain[i] !== T.Grass || sim.at[i] || sim.road[i] || sim.zone[i]) continue;
      this.batches.seam.add(place((i % N) + 0.5, 0, Math.floor(i / N) + 0.5, hash01(i) * 6.28, 0.7 + hash01(i * 7) * 0.6), this.white, 1);
    }
    for (const i of sim.fields) {
      // Neighbouring strips grow different things.
      const x = i % N, z = Math.floor(i / N);
      this.batches.crop.add(place(x + 0.5, 0.02, z + 0.5, 0), this.tint.set([0x86a83a, 0xd9b648, 0x5f9440][Math.floor(x / 2 + (z >> 2)) % 3]), 1);
    }
    this.lightUp();
    this.showSeen();
    this.drawGround();
    this.plantTrees();
  }

  /** Sets the height of everything still rising, and gives back the batches it touched. */
  private lift(now: number): Set<Batch> {
    const touched = new Set<Batch>();
    this.rising = this.rising.filter((r) => {
      const age = (now - r.born) / RISE;
      r.b.raise(r.at, r.full * (age < 1 ? 0.15 + 0.85 * (1 - Math.pow(1 - Math.max(0, age), 3)) : 1));
      touched.add(r.b);
      return age < 1;
    });
    return touched;
  }

  /** Moves on the buildings that are still rising, and nothing else. */
  grow(now: number) { for (const b of this.lift(now)) b.end(this.seen); }

  /** Adds a part of a building, and remembers it if the building is new. */
  private put(b: Batch, m: THREE.Matrix4, tint: THREE.Color, lit: number) {
    if (this.bornNow > -10) this.rising.push({ b, at: b.n, full: m.elements[5], born: this.bornNow });
    const list = this.parts.get(this.now);
    if (list) list.push({ b, at: b.n, lit }); else this.parts.set(this.now, [{ b, at: b.n, lit }]);
    b.add(m, tint, lit + this.hurt * 10);
  }

  /** Where each building's parts sit in the batches, so damage can be shown without redoing the town. */
  private parts = new Map<number, { b: Batch; at: number; lit: number }[]>();
  private marks = new Map<number, number>();
  private now = 0;
  private hurt = 0;
  private wounds = (s: Struct) => (s.hp >= s.max ? 0 : Math.min(8, Math.ceil((1 - s.hp / s.max) * 8)));

  /** Repaints the buildings whose health has changed noticeably since they were last drawn. */
  weather() {
    const touched = new Set<Batch>();
    for (const s of this.sim.structs) {
      if (!s) continue;
      const w = this.wounds(s);
      if (w === this.marks.get(s.id)) continue;
      this.marks.set(s.id, w);
      this.shade(s);
      for (const p of this.parts.get(s.id) ?? []) { p.b.mark(p.at, this.tint, p.lit + w * 10); touched.add(p.b); }
    }
    for (const b of touched) b.end(this.seen);
  }

  /** Works out a building's colour: dim without power, dull when hurt, and no two alike. */
  private shade(s: Struct) {
    const zoned = s.kind === 'home' || s.kind === 'shop' || s.kind === 'work', d = (s.power > 0 || s.kind === 'wall' || s.kind === 'gate' ? 1 : 0.62) * (0.75 + 0.25 * Math.min(1, s.hp / s.max));
    this.tint.setScalar(d);
    if (!zoned) return;
    // A street of the same design still differs in shade and warmth from door to door.
    const a = hash01(s.x * 37 + s.z * 91), b = hash01(s.x * 59 + s.z * 23) - 0.5;
    this.tint.setRGB(d * (0.86 + a * 0.24 + b * 0.16), d * (0.88 + a * 0.22), d * (0.88 + a * 0.22 - b * 0.22));
  }

  /** Street lamps, plus the glow that every other light source throws on the ground at night. */
  private lightUp() {
    const { sim, lights } = this;
    lights.beginStill();
    for (let z = 0; z < N; z++)
      for (let x = 0; x < N; x++) {
        const i = idx(x, z);
        if (!sim.road[i] || (x * 7 + z * 3) % 4 || sim.at[i]) continue;
        const ew = (x > 0 && sim.road[i - 1]) || (x < N - 1 && sim.road[i + 1]), side = (x + z) % 8 < 4 ? 1 : -1;
        const px = ew ? x + 0.5 : x + 0.5 + side * 0.44, pz = ew ? z + 0.5 + side * 0.44 : z + 0.5;
        this.batches.lamp.add(place(px, 0.015, pz, ew ? (side * Math.PI) / 2 : side > 0 ? Math.PI : 0), this.white, 1);
        lights.addStill(x + 0.5, z + 0.5, 2.1, [1, 0.62, 0.27], 1.5);
      }
    for (const s of sim.structs) {
      if (!s) continue;
      const x = s.x + s.size / 2, z = s.z + s.size / 2;
      if (s.kind === 'wall') { if ((s.x + s.z) % 6 === 0) lights.addStill(x, z, 2.6, [1, 0.42, 0.12], 1.7); }
      else if (s.kind === 'gate') lights.addStill(x, z, 2.8, [1, 0.45, 0.15], 1.6);
      else if (s.power <= 0) continue;
      else if (s.kind === 'home' || s.kind === 'work') lights.addStill(x, z, 1.1 + s.level * 0.3, [1, 0.55, 0.22], 0.35);
      else if (s.kind === 'shop') {
        const c = [[0.2, 0.9, 0.8], [1, 0.35, 0.45], [1, 0.65, 0.2], [0.4, 0.6, 1], [0.7, 0.45, 1]][Math.floor(hash01(s.x * 131 + s.z * 17) * LOOKS)];
        lights.addStill(x, z, 1.4 + s.level * 0.5, c, 0.55);
      } else if (s.kind === 'arc') lights.addStill(x, z, 2.4, [0.3, 0.75, 1], 1.2);
      else if (s.kind === 'hall') lights.addStill(x, z + 0.8, 4, [1, 0.68, 0.35], 1.3);
      else if (s.size > 1) lights.addStill(x, z, 3, [1, 0.6, 0.3], 0.8);
    }
    for (const n of sim.nests()) {
      const [x, z] = sectorCentre(n);
      lights.addStill(x, z, 9, [1, 0.12, 0.42], 2.2);
      lights.addStill(x, z, 20, [0.6, 0.05, 0.3], 0.5);
    }
    lights.endStill();
  }

  // Generous, so tall neighbours just out of view still drop their shadows into it.
  private seen = (x: number, z: number) => this.sees(x, z, 7, 1.5);
  /** Call after the camera has moved. */
  look(trim: boolean) {
    Batch.trim = trim;
    this.showSeen();
  }
  private showSeen() { for (const b of Object.values(this.batches)) b.end(this.seen); }

  /** True while new buildings are still rising and the batches need another pass. */
  get unsettled() { return this.rising.length > 0; }

  private addStruct(s: Struct) {
    const x = s.x + s.size / 2, z = s.z + s.size / 2;
    this.now = s.id;
    this.hurt = this.wounds(s);
    this.marks.set(s.id, this.hurt);
    this.shade(s);
    const lit = s.power > 0 ? 1 : 0, r = hash01(s.x * 131 + s.z * 17);
    if (s.kind === 'home' || s.kind === 'shop' || s.kind === 'work') {
      // Same plans, but no two streets share a skyline.
      const tall = this.stretch(s);
      this.put(this.batches[`${s.kind}${s.level}${Math.floor(r * LOOKS)}`], place(x, 0.01, z, this.facing(s), 1, tall), this.tint, lit);
      return;
    }
    if (s.kind === 'wall') { this.addWall(s, x, z); return; }
    if (s.kind === 'gate') {
      const along = this.sim.road[idx(Math.min(N - 1, s.x + 1), s.z)] || this.sim.road[idx(Math.max(0, s.x - 1), s.z)];
      this.put(this.batches[s.level > 1 ? 'gate' : 'timbergate'], place(x, 0.02, z, along ? Math.PI / 2 : 0), this.tint, 1);
      return;
    }
    // Improved towers wear a gold band per extra level.
    if (s.kind === 'gun' || s.kind === 'arc' || s.kind === 'mortar')
      for (let n = 1; n < s.level; n++) this.put(this.batches.band, place(x, (n - 1) * 0.2 - (s.kind === 'mortar' ? 0.2 : 0), z, 0, s.kind === 'mortar' ? 1.25 : 1, 1), this.tint, 0);
    if (s.kind === 'arc' && s.form) this.put(this.batches[s.form === 1 ? 'stormcrown' : 'stuncrown'], place(x, 0.01, z), this.tint, lit);
    for (const name of SINGLE_MODELS[s.kind] ?? []) this.put(this.batches[name], place(x, 0.01, z), this.tint, lit);
  }

  /** How far a design is stretched upwards. Landmarks already differ, and look wrong pulled about. */
  private stretch(s: Struct) {
    const r = hash01(s.x * 71 + s.z * 193);
    return s.level > 3 ? (s.kind === 'work' ? 0.85 : 0.76) + r * 0.2 : s.level > 1 ? 0.8 + r * 0.5 : 1;
  }

  private addWall(s: Struct, x: number, z: number) {
    const link = (dx: number, dz: number) => {
      const k = this.sim.structAt(s.x + dx, s.z + dz)?.kind;
      return k === 'wall' || k === 'gate';
    };
    const ew = link(1, 0) || link(-1, 0), ns = link(0, 1) || link(0, -1);
    const corner = (ew && ns) || (!ew && !ns) || (s.x + s.z) % 6 === 0;
    const wall = this.batches[s.level > 1 ? 'wall' : 'timber'], post = this.batches[s.level > 1 ? 'wallpost' : 'timberpost'];
    if (ew || !ns) this.put(wall, place(x, 0, z), this.tint, 0);
    if (ns) this.put(wall, place(x, 0, z, Math.PI / 2), this.tint, 0);
    if (corner) this.put(post, place(x, 0, z), this.tint, (s.x + s.z) % 6 === 0 ? 1 : 0.05);
  }

  /** Turn the front door to the nearest road. */
  private facing(s: Struct): number {
    const r = this.sim.roadNear(s.x, s.z);
    if (r < 0) return 0;
    const dx = (r % N) - s.x, dz = Math.floor(r / N) - s.z;
    return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? Math.PI / 2 : -Math.PI / 2) : dz > 0 ? 0 : Math.PI;
  }

  private drawGround() {
    const { sim } = this;
    let streets = false, plots = false;
    for (let i = 0; i < TILES; i++) {
      const road = sim.road[i], lot = road ? 0 : sim.zone[i] * 2 + (sim.at[i] ? 1 : 0);
      if (road !== this.roadWas[i]) { this.roadWas[i] = road; streets = true; }
      if (lot !== this.lotWas[i]) { plots ||= lot > 1 || this.lotWas[i] > 1; this.lotWas[i] = lot; }
    }
    if (streets) this.drawStreets();
    if (!plots) return;
    const lots = new Shape(), zone = new Shape();
    for (let i = 0; i < TILES; i++) {
      if (this.lotWas[i] < 2) continue;
      const x = i % N, z = (i - x) / N, k = sim.zone[i];
      // Empty plots show their zone. Built ones get a lawn, paving or a yard.
      if (!sim.at[i]) flat(zone, x + 0.06, z + 0.06, x + 0.94, z + 0.94, 0.012, k === Z.Home ? C.home : k === Z.Shop ? C.shop : C.work);
      else flat(lots, x, z, x + 1, z + 1, 0.012, k === Z.Home ? (hash01(i) < 0.5 ? 0x6d8c42 : 0x7a9449) : k === Z.Shop ? 0xa8a090 : 0x837d72);
    }
    this.lots.geometry.dispose();
    this.lots.geometry = lots.build();
    this.lots.visible = lots.pos.length > 0;
    this.zones.geometry.dispose();
    this.zones.geometry = zone.build();
    this.zones.visible = zone.pos.length > 0;
  }

  private drawStreets() {
    const { sim } = this;
    const road = new Shape();
    const has = (x: number, z: number) => inside(x, z) && sim.road[idx(x, z)] > 0;
    for (let z = 0; z < N; z++)
      for (let x = 0; x < N; x++) {
        const i = idx(x, z);
        if (!sim.road[i]) continue;
        const t = sim.terrain[i], wet = t === T.Water || t === T.Ford, y = wet ? 0.05 : 0.015;
        if (wet) road.box(x + 0.5, -0.4, z + 0.5, 1, 0.44, 0.9, C.stoneDark);
        flat(road, x, z, x + 1, z + 1, y, C.kerb);
        const w = has(x - 1, z), e = has(x + 1, z), n = has(x, z - 1), s = has(x, z + 1), big = sim.road[i] === 2, k = big ? 0.05 : 0.13;
        flat(road, x + (w ? 0 : k), z + k, x + 1 - (e ? 0 : k), z + 1 - k, y + 0.006, C.road);
        if (n || s) flat(road, x + k, z + (n ? 0 : k), x + 1 - k, z + 1 - (s ? 0 : k), y + 0.007, C.road);
        const crossing = +w + +e + +n + +s > 2;
        // Zebra stripes where a street meets a junction
        const busy = (a: number, b: number) => has(a, b) && +has(a - 1, b) + +has(a + 1, b) + +has(a, b - 1) + +has(a, b + 1) > 2;
        if (!crossing && !wet) for (let q = 0; q < 5; q++) {
          const o = 0.2 + q * 0.13;
          if (busy(x + 1, z)) flat(road, x + 0.84, z + o, x + 0.98, z + o + 0.07, y + 0.0165, C.dash);
          if (busy(x - 1, z)) flat(road, x + 0.02, z + o, x + 0.16, z + o + 0.07, y + 0.0165, C.dash);
          if (busy(x, z + 1)) flat(road, x + o, z + 0.84, x + o + 0.07, z + 0.98, y + 0.0165, C.dash);
          if (busy(x, z - 1)) flat(road, x + o, z + 0.02, x + o + 0.07, z + 0.16, y + 0.0165, C.dash);
        }
        if (big) {
          if (!crossing && (w || e) && !n && !s) flat(road, x, z + 0.46, x + 1, z + 0.54, y + 0.016, C.grassDark);
          if (!crossing && (n || s) && !w && !e) flat(road, x + 0.46, z, x + 0.54, z + 1, y + 0.016, C.grassDark);
          const lane = (a: number) => {
            if (!crossing && (w || e) && !n && !s) flat(road, x + 0.3, z + a - 0.012, x + 0.7, z + a + 0.012, y + 0.015, C.dash);
            if (!crossing && (n || s) && !w && !e) flat(road, x + a - 0.012, z + 0.3, x + a + 0.012, z + 0.7, y + 0.015, C.dash);
          };
          lane(0.26);
          lane(0.74);
          continue;
        }
        if (!crossing && (w || e) && !n && !s) flat(road, x + 0.28, z + 0.475, x + 0.72, z + 0.525, y + 0.014, C.dash);
        if (!crossing && (n || s) && !w && !e) flat(road, x + 0.475, z + 0.28, x + 0.525, z + 0.72, y + 0.014, C.dash);
      }
    this.roads.geometry.dispose();
    this.roads.geometry = road.build();
    this.roads.visible = road.pos.length > 0;
  }

  private treeMat = leafMaterial();
  /** 1 where trees may stand now. */
  private open = new Uint8Array(TILES);
  private nearNest = new Uint8Array(TILES);
  private nestKey = '';

  /** Decides once and for all where trees would stand on an empty map. */
  private seedWoods() {
    const { sim } = this;
    const blocks = SECTOR_DEFS.flatMap((_, s) => {
      const x = (s % SECTORS) * SECTOR, z = Math.floor(s / SECTORS) * SECTOR;
      return isOuter(s) ? [[x, z, SECTOR]] : [[x, z, BLOCK], [x + BLOCK, z, BLOCK], [x, z + BLOCK, BLOCK], [x + BLOCK, z + BLOCK, BLOCK]];
    });
    for (const [x0, z0, size] of blocks) {
      const spots: number[][] = [[], [], []];
      for (let z = z0; z < z0 + size; z++)
        for (let x = x0; x < x0 + size; x++) {
          const i = idx(x, z), t = sim.terrain[i];
          if (t !== T.Forest && (t !== T.Grass || hash01(i + 99) >= 0.03)) continue;
          const pick = hash01(i * 3), kind = pick < 0.5 ? 0 : pick < 0.88 ? 1 : 2;
          spots[kind].push(i);
          // Woods are thicker than one tree a tile.
          if (t === T.Forest && hash01(i * 13) < 0.45) spots[kind].push(i + TILES);
        }
      // In no particular order, so that leaving out the last of them thins a wood evenly.
      for (const list of spots) list.sort((a, b) => hash01(a * 7) - hash01(b * 7));
      this.woods.push({ spots, meshes: [null, null, null], mid: [x0 + size / 2, z0 + size / 2], half: size / 2, full: [0, 0, 0], stale: false });
    }
  }

  /** Clears trees for whatever has been built, and lets them back where it is gone. Only blocks that changed are redone. */
  private plantTrees() {
    const { sim, open, nearNest } = this;
    const nests = sim.nests().map(sectorCentre);
    if (nests.join() !== this.nestKey) {
      this.nestKey = nests.join();
      for (let i = 0; i < TILES; i++) nearNest[i] = +nests.some(([nx, nz]) => Math.hypot(nx - (i % N), nz - Math.floor(i / N)) < 16);
    }
    for (const w of this.woods) {
      for (const list of w.spots)
        for (const code of list) {
          const i = code % TILES, now = +!(sim.road[i] || sim.at[i] || sim.zone[i] || nearNest[i]);
          // Nothing grows back in the middle of a battle.
          if (now === open[i] || (now && sim.attacking && w.meshes.some(Boolean))) continue;
          open[i] = now;
          w.stale = true;
        }
      if (w.stale) this.plantBlock(w);
      w.stale = false;
    }
  }

  private plantBlock(w: Wood) {
    w.spots.forEach((list, k) => {
      let m = w.meshes[k], n = 0;
      if (!list.length) return;
      if (!m) {
        // One batch per block and species, so off-screen woods cost nothing.
        const geo = this.treeShape(k), full = geo.userData.full as number;
        m = w.meshes[k] = new THREE.InstancedMesh(geo, this.treeMat, list.length);
        // The plain shape is enough for shadows, and for woods in the distance.
        m.onBeforeShadow = () => geo.setDrawRange(full, Infinity);
        m.onBeforeRender = () => {
          const off = Math.hypot(Math.max(0, Math.abs(w.mid[0] - this.eyeX) - w.half), Math.max(0, Math.abs(w.mid[1] - this.eyeZ) - w.half));
          // Far off, woods thin out little by little.
          m!.count = Math.ceil(w.full[k] * this.thick * Math.min(1, Math.max(0.4, 1.3 - off / 80)));
          if (off < this.detail) geo.setDrawRange(0, full); else geo.setDrawRange(full, Infinity);
        };
        m.castShadow = m.receiveShadow = true;
        this.scenery.add(m);
      }
      for (const code of list) {
        const i = code % TILES;
        if (!this.open[i]) continue;
        const a = hash01(code * 5), b = hash01(code * 11), s = 0.8 + hash01(code * 17) * 0.85;
        m.setMatrixAt(n, place((i % N) + 0.1 + a * 0.8, 0, Math.floor(i / N) + 0.1 + b * 0.8, a * 6, s));
        const v = 0.75 + b * 0.45, warm = hash01(code * 23);
        // Now and then one has turned for autumn.
        if (k && warm < 0.07) this.tint.setRGB(2.1, 1.0, 0.45);
        else this.tint.setRGB(v * (0.9 + warm * 0.3), v, v * (0.8 + warm * 0.2));
        m.setColorAt(n++, this.tint);
      }
      w.full[k] = n;
      m.count = n;
      m.visible = n > 0;
      if (!n) return;
      m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = true;
      m.computeBoundingSphere();
    });
  }
  private detail = 0;
  /** The share of trees drawn. */
  private thick = 1;
  private eyeX = 0;
  private eyeZ = 0;
  private shapes: THREE.BufferGeometry[] = [];

  /** The detailed tree and its plain version, one after the other in the same buffers. */
  private treeShape(k: number): THREE.BufferGeometry {
    if (this.shapes[k]) return this.shapes[k];
    const near = this.models[TREES[k][0]], far = this.models[TREES[k][1]], geo = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color']) {
      const a = near.getAttribute(name).array, b = far.getAttribute(name).array, both = new Float32Array(a.length + b.length);
      both.set(a);
      both.set(b, a.length);
      geo.setAttribute(name, new THREE.BufferAttribute(both, 3));
    }
    geo.userData.full = near.getAttribute('position').count;
    return (this.shapes[k] = geo);
  }

  /** How tall a building stands, for working out where it is on screen. */
  tall(s: Struct): number {
    const zoned = s.kind === 'home' || s.kind === 'shop' || s.kind === 'work';
    const top = (name: string) => {
      const g = this.models[name];
      if (!g) return 0;
      if (!g.boundingBox) g.computeBoundingBox();
      return g.boundingBox!.max.y;
    };
    if (zoned) return top(`${s.kind}${s.level}${Math.floor(hash01(s.x * 131 + s.z * 17) * LOOKS)}`) * this.stretch(s);
    const parts = [...(SINGLE_MODELS[s.kind] ?? [s.kind]), ...(s.kind === 'gun' ? ['gunhead'] : s.kind === 'mortar' ? ['mortarhead'] : [])];
    return Math.max(0.3, ...parts.map(top));
  }

  /** Woods within `detail` tiles of the view's centre are drawn in full, the rest as plain shapes. `thick` is the share of all trees to draw. */
  setFar(x: number, z: number, detail: number, thick: number) {
    this.thick = thick;
    // The ground itself shows where the ore lies, so the sector map does without the stones.
    this.batches.seam.mesh.visible = thick > 0.55;
    this.eyeX = x;
    this.eyeZ = z;
    this.detail = detail;
  }

  /** When each tower last fired, by tile, so its barrel can jump back. */
  private fired = new Map<number, number>();
  recoil(events: SimEvent[], time: number) {
    for (const e of events) if (e.k === 'shot' || e.k === 'shell') this.fired.set(idx(e.x | 0, e.z | 0), time);
  }

  /** Parts that move every frame: blades and gun heads. */
  animate(time: number, show: boolean) {
    const blades = this.batches.blades, saw = this.batches.saw, guns = GUN_HEADS.map((h) => this.batches[h]), mortars = MORTAR_HEADS.map((h) => this.batches[h]);
    for (const b of [blades, saw, ...guns, ...mortars]) b.begin();
    if (show)
      for (const s of this.sim.structs) {
        if (!s) continue;
        const x = s.x + 0.5, z = s.z + 0.5, d = s.power > 0 ? 1 : 0.55;
        this.tint.setRGB(d, d, d);
        const kick = Math.max(0, 1 - (time - (this.fired.get(idx(s.x, s.z)) ?? -9)) * (s.kind === 'gun' ? 9 : 2.5)) ** 2;
        if (s.kind === 'turbine') {
          mat4.makeRotationZ(-time * 1.8 + s.id).setPosition(x, 2.19, z + 0.2);
          blades.add(mat4, this.white, 0);
        } else if (s.kind === 'sawmill') {
          mat4.makeRotationZ(s.power > 0 ? -time * 9 : 0).setPosition(x + 1.16, 0.36, z + 1.06);
          saw.add(mat4, this.white, 0);
        } else if (s.kind === 'gun') guns[s.form].add(place(x - Math.sin(s.aim) * kick * 0.14, 0.01, z - Math.cos(s.aim) * kick * 0.14, s.aim), this.tint, (s.power > 0 ? 1 : 0) + this.wounds(s) * 10);
        else if (s.kind === 'mortar') mortars[s.form].add(place(x - Math.sin(s.aim) * kick * 0.1, 0.01 - kick * 0.2, z - Math.cos(s.aim) * kick * 0.1, s.aim), this.tint, this.wounds(s) * 10);
      }
    for (const b of [blades, saw, ...guns, ...mortars]) b.end(this.seen);
  }
}
