import * as THREE from 'three';
import { N, Owner, SECTOR, SECTORS, T, TILES, Z, idx, inside, sectorCentre } from '../sim/config';
import { hash01 } from '../sim/rng';
import type { Sim } from '../sim/sim';
import { COLORS as C } from './models';

export type Overlay = 'none' | 'power' | 'traffic' | 'waste';

/** The land itself, plus a see-through sheet draped over it for sector colours, overlays and the horde's mass. */
export class Ground {
  group = new THREE.Group();
  private land: THREE.Mesh;
  private base: Float32Array; // unblighted colours
  private map = tex(N, THREE.RGBAFormat, THREE.NearestFilter);
  private over = tex(N, THREE.RGBAFormat, THREE.NearestFilter);
  private mass = tex(N, THREE.RedFormat, THREE.LinearFilter);
  private owner = tex(SECTORS, THREE.RGBAFormat, THREE.NearestFilter);
  uniforms = {
    uMap: { value: this.map }, uOver: { value: this.over }, uMass: { value: this.mass }, uOwner: { value: this.owner },
    uSector: { value: 0 }, uLines: { value: 0 }, uOverlay: { value: 0 }, uMassOn: { value: 0 }, uTime: { value: 0 },
    uPicked: { value: -1 }, uLine: { value: 0.1 },
  };
  private ownersSeen = '';

  constructor(private sim: Sim) {
    const { geo, base } = this.makeLand();
    this.base = base;
    this.land = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.land.receiveShadow = true;
    this.group.add(this.land);

    const drape = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap, uOver, uMass, uOwner;
        uniform float uSector, uLines, uOverlay, uMassOn, uTime, uPicked, uLine;
        varying vec2 vP;
        const float N = ${N}.0, S = ${SECTOR}.0;
        vec4 blend(vec4 c, vec3 rgb, float a) {
          float oa = a + c.a * (1.0 - a);
          return vec4((rgb * a + c.rgb * c.a * (1.0 - a)) / max(oa, 0.0001), oa);
        }
        void main() {
          vec2 uv = vP / N;
          vec4 c = vec4(0.0);
          vec4 own = texture2D(uOwner, uv);
          c = blend(c, own.rgb, own.a * uSector);
          vec2 cell = floor(vP / S);
          if (abs(cell.y * ${SECTORS}.0 + cell.x - uPicked) < 0.5) c = blend(c, vec3(1.0), 0.16 * max(uSector, 0.3));
          vec4 m = texture2D(uMap, uv);
          c = blend(c, m.rgb, m.a * uSector);
          vec4 o = texture2D(uOver, uv);
          c = blend(c, pow(o.rgb, vec3(2.2)), o.a * uOverlay);
          vec2 e = abs(fract(vP / S + 0.5) - 0.5) * S;
          float line = 1.0 - smoothstep(uLine * 0.5, uLine, min(e.x, e.y));
          c = blend(c, vec3(1.0, 0.98, 0.9), line * uLines);
          float d = texture2D(uMass, uv).r;
          float n = sin(vP.x * 1.7 + uTime * 2.0) * sin(vP.y * 1.9 - uTime * 1.6) * 0.05;
          float a = smoothstep(0.05, 0.16, d + n * step(0.02, d));
          vec3 hot = mix(vec3(0.27, 0.05, 0.2), vec3(0.93, 0.16, 0.42), smoothstep(0.15, 0.7, d));
          c = blend(c, hot, a * uMassOn);
          if (c.a < 0.004) discard;
          gl_FragColor = vec4(c.rgb, c.a);
          #include <colorspace_fragment>
        }`,
    }));
    drape.renderOrder = 1;
    this.group.add(drape);

    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(N, N).rotateX(-Math.PI / 2).translate(N / 2, -0.16, N / 2),
      new THREE.MeshLambertMaterial({ color: C.water, transparent: true, opacity: 0.82 }),
    );
    this.group.add(water);

    // The map sits on a slab, so its edge looks deliberate.
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(N, 5, N).translate(N / 2, -3.3, N / 2),
      new THREE.MeshLambertMaterial({ color: 0x8a7558 }),
    );
    this.group.add(slab);
    this.refresh();
  }

  private makeLand() {
    const t = this.sim.terrain, W = N + 1;
    const h = new Float32Array(W * W);
    for (let z = 0; z < W; z++)
      for (let x = 0; x < W; x++) {
        let rock = 0, wet = 0, ford = 0, n = 0;
        for (let dz = -1; dz <= 0; dz++)
          for (let dx = -1; dx <= 0; dx++) {
            if (!inside(x + dx, z + dz)) continue;
            n++;
            const k = t[idx(x + dx, z + dz)];
            if (k === T.Mountain) rock++;
            if (k === T.Water) wet++;
            if (k === T.Ford) ford++;
          }
        const r = hash01(z * W + x + 5);
        // Only corners fully inside rock rise, so every buildable tile stays flat.
        if (rock === n) h[z * W + x] = 0.9 + r * 1.5 + this.rockDepth(x, z) * 0.75;
        else if (wet && wet + ford === n) h[z * W + x] = ford ? -0.2 : -0.6;
        else if (ford === n) h[z * W + x] = -0.12;
      }
    const pos = new Float32Array(TILES * 18), col = new Float32Array(TILES * 18);
    const c = new THREE.Color(), c2 = new THREE.Color();
    let p = 0;
    for (let z = 0; z < N; z++)
      for (let x = 0; x < N; x++) {
        const k = t[idx(x, z)];
        const a = h[z * W + x], b = h[z * W + x + 1], d = h[(z + 1) * W + x], e = h[(z + 1) * W + x + 1];
        const flip = (x + z) % 2 === 0;
        const tris = flip
          ? [[x, a, z], [x, d, z + 1], [x + 1, e, z + 1], [x, a, z], [x + 1, e, z + 1], [x + 1, b, z]]
          : [[x, a, z], [x, d, z + 1], [x + 1, b, z], [x + 1, b, z], [x, d, z + 1], [x + 1, e, z + 1]];
        for (let v = 0; v < 6; v++) {
          const tri = v < 3 ? 0 : 1;
          const r = hash01(idx(x, z) * 2 + tri);
          if (k === T.Mountain) {
            const top = Math.max(...tris.slice(tri * 3, tri * 3 + 3).map((q) => q[1]));
            c.set(C.rock).lerp(c2.set(C.rockHigh), Math.min(1, top / 5) * 0.9 + r * 0.1);
          } else if (k === T.Water) c.set(C.sand).lerp(c2.set(C.waterDeep), 0.75);
          else if (k === T.Ford) c.set(C.ford).lerp(c2.set(C.sand), 0.4 + r * 0.3);
          else if (k === T.Forest) c.set(C.forest).lerp(c2.set(C.grassDark), r * 0.5);
          else {
            const broad = Math.sin(x * 0.21) * Math.sin(z * 0.17 + 1) * 0.5 + 0.5;
            c.set(C.grass).lerp(c2.set(C.grassDark), broad * 0.6 + r * 0.3);
            if (this.nearWater(x, z)) c.lerp(c2.set(C.sand), 0.65);
          }
          pos.set(tris[v], p);
          col.set([c.r, c.g, c.b], p);
          p += 3;
        }
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    return { geo, base: col.slice() };
  }

  private rockDepth(x: number, z: number): number {
    for (let r = 1; r < 5; r++)
      for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]])
        if (inside(x + dx, z + dz) && this.sim.terrain[idx(x + dx, z + dz)] !== T.Mountain) return r - 1;
    return 4;
  }

  private nearWater(x: number, z: number): boolean {
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++)
        if (inside(x + dx, z + dz) && this.sim.terrain[idx(x + dx, z + dz)] === T.Water) return true;
    return false;
  }

  /** Redraws everything that depends on what has been built or who holds what. */
  refresh() {
    const { sim } = this;
    const px = this.map.image.data as Uint8Array;
    const c = new THREE.Color();
    const put = (d: Uint8Array, i: number, hex: number, a: number) => {
      c.set(hex);
      d[i * 4] = c.r * 255; d[i * 4 + 1] = c.g * 255; d[i * 4 + 2] = c.b * 255; d[i * 4 + 3] = a * 255;
    };
    for (let i = 0; i < TILES; i++) {
      const v = sim.at[i], s = v ? sim.structs[v - 1] : null;
      if (s) {
        const hex = s.kind === 'home' ? C.home : s.kind === 'shop' ? C.shop : s.kind === 'work' ? C.work
          : s.kind === 'wall' || s.kind === 'gate' ? 0x4c4740 : s.kind === 'hall' || s.kind === 'outpost' ? 0xffffff
          : s.kind === 'depot' ? 0x8a6a3c
          : s.kind === 'coal' || s.kind === 'turbine' ? 0xf2933c : 0x173f4a;
        put(px, i, hex, 1);
      } else if (sim.road[i]) put(px, i, 0xf4ead0, 1);
      else if (sim.zone[i]) put(px, i, sim.zone[i] === Z.Home ? C.home : sim.zone[i] === Z.Shop ? C.shop : C.work, 0.45);
      else px[i * 4 + 3] = 0;
    }
    this.map.needsUpdate = true;

    const op = this.owner.image.data as Uint8Array;
    sim.owners.forEach((o, i) => {
      if (o === Owner.City) put(op, i, 0x35b0a0, 0.3);
      else if (o === Owner.Hive) put(op, i, 0xb02462, 0.42);
      else put(op, i, 0xf2ecd8, 0.2);
    });
    this.owner.needsUpdate = true;

    const key = [...sim.owners].join();
    if (key !== this.ownersSeen) {
      this.ownersSeen = key;
      this.paintBlight();
    }
  }

  private paintBlight() {
    const attr = this.land.geometry.getAttribute('color') as THREE.BufferAttribute;
    const col = attr.array as Float32Array;
    col.set(this.base);
    const b = new THREE.Color(C.blight);
    for (const s of this.sim.nests()) {
      const [cx, cz] = sectorCentre(s);
      for (let z = cz - 24; z < cz + 24; z++)
        for (let x = cx - 24; x < cx + 24; x++) {
          const i = idx(x, z);
          const d = Math.hypot(x - cx, z - cz) + (hash01(i) - 0.5) * 6 + Math.sin(x * 0.6) * 1.5 + Math.sin(z * 0.5) * 1.5;
          const k = Math.min(1, Math.max(0, (21 - d) / 7)) * 0.92;
          if (k <= 0 || this.sim.terrain[i] === T.Water) continue;
          for (let v = 0; v < 6; v++) {
            const p = i * 18 + v * 3;
            col[p] += (b.r - col[p]) * k;
            col[p + 1] += (b.g - col[p + 1]) * k;
            col[p + 2] += (b.b - col[p + 2]) * k;
          }
        }
    }
    attr.needsUpdate = true;
  }

  setOverlay(o: Overlay) {
    this.uniforms.uOverlay.value = o === 'none' ? 0 : 1;
    if (o === 'none') return;
    const { sim } = this, px = this.over.image.data as Uint8Array;
    px.fill(0);
    const set = (i: number, r: number, g: number, b: number, a: number) => px.set([r, g, b, a], i * 4);
    if (o === 'waste') {
      for (let i = 0; i < TILES; i++) if (sim.waste[i] > 0.02) set(i, 110, 45, 95, Math.min(210, 40 + sim.waste[i] * 190));
    } else if (o === 'traffic') {
      for (let i = 0; i < TILES; i++) {
        const s = sim.at[i] ? sim.structs[sim.at[i] - 1]! : null;
        if (sim.road[i]) {
          const f = sim.traffic.fullness(i, sim.road[i]);
          f < 0.5 ? set(i, 60, 175, 110, 235) : f < 1 ? set(i, 240, 190, 50, 240) : f < 1.7 ? set(i, 235, 110, 35, 245) : set(i, 200, 25, 45, 250);
        } else if (s && sim.usesAmmo(s)) s.ammo > 0.5 ? set(i, 60, 175, 110, 200) : s.ammo > 0.1 ? set(i, 240, 190, 50, 220) : set(i, 200, 25, 45, 235);
        else if (s?.kind === 'depot') set(i, 255, 255, 255, 200);
      }
    } else {
      const lit = new Set<number>();
      for (const s of sim.structs) if (s && s.net >= 0 && sim.output(s) > 0) lit.add(s.net);
      for (let i = 0; i < TILES; i++) {
        if (sim.road[i]) lit.has(sim.net[i]) ? set(i, 255, 190, 40, 235) : set(i, 70, 70, 80, 235);
        const s = sim.at[i] ? sim.structs[sim.at[i] - 1]! : null;
        if (s && s.kind !== 'wall' && s.kind !== 'gate') s.power > 0.99 ? set(i, 255, 214, 102, 190) : s.power > 0 ? set(i, 240, 140, 40, 200) : set(i, 200, 30, 40, 220);
      }
    }
    this.over.needsUpdate = true;
  }

  private blur = new Float32Array(TILES);
  /** Turns creature counts into the soft moving mass seen from far away. */
  updateMass() {
    const d = this.mass.image.data as Uint8Array, c = this.sim.crowd, b = this.blur;
    if (!this.sim.count) { d.fill(0); this.mass.needsUpdate = true; return; }
    b.fill(0);
    for (let z = 1; z < N - 1; z++)
      for (let x = 1; x < N - 1; x++) {
        const n = c[z * N + x];
        if (!n) continue;
        const i = z * N + x;
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) b[i + dz * N + dx] += n * (dx || dz ? 0.45 : 1);
      }
    for (let i = 0; i < TILES; i++) d[i] = b[i] ? Math.min(255, 48 + Math.sqrt(b[i]) * 40) : 0;
    this.mass.needsUpdate = true;
  }
}

function tex(size: number, format: THREE.PixelFormat, filter: THREE.MagnificationTextureFilter) {
  const ch = format === THREE.RGBAFormat ? 4 : 1;
  const t = new THREE.DataTexture(new Uint8Array(size * size * ch), size, size, format);
  t.magFilter = filter;
  t.minFilter = filter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
