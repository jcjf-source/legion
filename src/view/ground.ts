import * as THREE from 'three';
import { N, Owner, SECTOR, SECTORS, Soil, T, TILES, Z, idx, inside, sectorCentre } from '../sim/config';
import { hash01 } from '../sim/rng';
import { isService, type Sim, type Struct } from '../sim/sim';
import { GLSL, dress, env } from './env';
import { COLORS as C } from './models';
import { release } from './geometry';

/** How far inside the water's edge a spot is, below nothing on land. Noise breaks up the line. */
const BANK = 'float bank(vec2 g, float near) { return near - 0.655 - (texture2D(uNoise, g * 0.085).r - 0.5) * 0.09 - (texture2D(uNoise, g * 0.27).g - 0.5) * 0.05; }';

export type Overlay = 'none' | 'power' | 'traffic' | 'waste' | 'appeal' | 'soil';

/** The land itself, plus a see-through sheet draped over it for sector colours, overlays and the horde's mass. */
export class Ground {
  group = new THREE.Group();
  private land: THREE.BufferGeometry;
  private drape = new THREE.Group();
  /** Forest, sand, blight and built-up share per tile: the ground shader paints from this. */
  private splat = tex(N, THREE.RGBAFormat, THREE.LinearFilter);
  /** Where grass may stand. */
  free = tex(N, THREE.RedFormat, THREE.NearestFilter);
  /** Twice as fine as the map: nearness to water, share of ford, and how far out from the bank it is. */
  private wet = tex(N * 2, THREE.RGBAFormat, THREE.LinearFilter);
  private map = tex(N, THREE.RGBAFormat, THREE.NearestFilter);
  private over = tex(N, THREE.RGBAFormat, THREE.NearestFilter);
  private mass = tex(N, THREE.RedFormat, THREE.LinearFilter);
  private owner = tex(SECTORS, THREE.RGBAFormat, THREE.NearestFilter);
  uniforms = {
    uMap: { value: this.map }, uOver: { value: this.over }, uMass: { value: this.mass }, uOwner: { value: this.owner },
    uSector: { value: 0 }, uLines: { value: 0 }, uOverlay: { value: 0 }, uMassOn: { value: 0 }, uTime: { value: 0 },
    uPicked: { value: -1 }, uLine: { value: 0.1 },
  };

  constructor(private sim: Sim) {
    env.uSplat.value = this.splat;
    this.land = this.makeLand();
    const land = dress(new THREE.MeshStandardMaterial({ vertexColors: true }), {
      key: 'land',
      uniforms: { uShore: { value: this.wet } },
      fragHead: `uniform sampler2D uShore; uniform float uAfar; ${BANK}`,
      // Vertex colours carry what lies in the soil: ore, fertile earth and ploughed fields.
      frag: /* glsl */ `
        vec3 soil = vColor.rgb;
        vec2 g = vW.xz;
        vec4 sp = texture2D(uSplat, g / ${N}.0);
        vec4 broad = texture2D(uNoise, g * 0.011), mid = texture2D(uNoise, g * 0.06), fine = texture2D(uNoise, g * 0.31);
        // Smooth styles keep the big patches and drop the grit.
        fine = mix(fine, vec4(0.5), uFlat);
        mid = mix(mid, vec4(0.5), uFlat * 0.6);
        float up = abs(face.y);
        vec3 grass = mix(vec3(0.1, 0.23, 0.055), vec3(0.23, 0.36, 0.09), smoothstep(0.25, 0.75, broad.r + (mid.r - 0.5) * 0.5));
        grass = mix(grass, vec3(0.42, 0.37, 0.16), smoothstep(0.58, 0.82, broad.g + (mid.b - 0.5) * 0.35) * 0.6);
        grass = mix(grass, vec3(0.05, 0.11, 0.035), smoothstep(0.25, 0.7, sp.r + (mid.g - 0.5) * 0.5));
        grass *= 0.68 + 0.64 * fine.b;
        vec3 dirt = vec3(0.3, 0.21, 0.12) * (0.7 + 0.6 * fine.r);
        grass = mix(grass, dirt, smoothstep(0.35, 0.9, sp.a + (mid.a - 0.5) * 0.6) * 0.4);
        grass = mix(grass, dirt, smoothstep(0.7, 0.82, mid.a + (fine.g - 0.5) * 0.3) * 0.6);
        float ore = smoothstep(0.25, 0.6, soil.r + (mid.r - 0.5) * 0.7), rich = smoothstep(0.25, 0.6, soil.g + (mid.g - 0.5) * 0.7);
        grass = mix(grass, mix(vec3(0.33, 0.14, 0.07), vec3(0.42, 0.25, 0.15), fine.g) * (0.65 + 0.6 * fine.r), ore * 0.9);
        grass = mix(grass, mix(vec3(0.12, 0.075, 0.04), vec3(0.15, 0.3, 0.06), smoothstep(0.42, 0.62, fine.b * 0.6 + mid.a * 0.4)) * (0.75 + 0.5 * fine.r), rich * 0.9);
        // Furrows run with the crops, and blend to plain earth from far away.
        grass = mix(grass, mix(vec3(0.17, 0.105, 0.055), vec3(0.2, 0.22, 0.07), mix(smoothstep(0.35, 0.65, abs(fract(g.x * 4.0) - 0.5) * 2.0), 0.5, uAfar)) * (0.8 + 0.4 * fine.r), smoothstep(0.4, 0.6, soil.b));
        vec3 sand = mix(vec3(0.56, 0.44, 0.25), vec3(0.36, 0.28, 0.17), smoothstep(-0.02, -0.25, vW.y)) * (0.8 + 0.4 * fine.r);
        vec3 c = mix(grass, sand, smoothstep(0.25, 0.6, sp.g + (mid.r - 0.5) * 0.45));
        // Sand darkens where waves have reached it, and sinks into green-brown further out.
        float damp = 0.0;
        if (sp.g > 0.01) damp = smoothstep(-0.16, -0.03, bank(g, texture2D(uShore, g / ${N}.0).r)) * smoothstep(0.3, 0.05, vW.y);
        c *= 1.0 - 0.48 * damp;
        c = mix(c, vec3(0.05, 0.1, 0.09), smoothstep(-0.2, -0.6, vW.y));
        // Most ground is neither rock, blight nor wet, so it skips the work for all three.
        float rock = smoothstep(0.1, 0.5, vW.y), snow = 0.0;
        if (rock > 0.0) {
        float layer = texture2D(uNoise, vec2(vW.y * 0.23, broad.r * 0.3)).r;
        // Beds of rock, pale on the ledges and dark on the drops, with scree at the foot.
        vec3 stone = mix(vec3(0.17, 0.15, 0.155), vec3(0.43, 0.38, 0.33), layer * 0.65 + 0.35 * smoothstep(0.35, 0.65, texture2D(uNoise, vec2(vW.y * 0.55, broad.g * 0.6)).b)) * (0.7 + 0.6 * fine.g);
        stone *= mix(0.62, 1.18, smoothstep(0.35, 0.8, up));
        stone = mix(stone, vec3(0.34, 0.29, 0.22) * (0.7 + 0.6 * fine.r), (1.0 - smoothstep(0.4, 1.3, vW.y + mid.g * 0.6)) * 0.7);
        stone = mix(stone, vec3(0.11, 0.18, 0.05) * (0.6 + 0.8 * fine.b), smoothstep(0.55, 0.85, up + (mid.b - 0.5) * 0.5) * (1.0 - smoothstep(1.2, 3.2, vW.y)) * 0.85);
        snow = smoothstep(3.6, 5.2, vW.y + (mid.r - 0.5) * 2.4) * smoothstep(0.35, 0.6, up);
        c = mix(c, mix(stone, mix(vec3(0.36, 0.42, 0.54), vec3(0.66, 0.7, 0.77), smoothstep(0.5, 0.95, up) * 0.7 + 0.3 * fine.g), snow), rock);
        }
        float sick = smoothstep(0.2, 0.75, sp.b + (mid.r - 0.5) * 0.5);
        if (sick > 0.0) {
        c = mix(c, mix(vec3(0.09, 0.035, 0.1), vec3(0.21, 0.08, 0.18), fine.b), sick * 0.96);
        // A few thick roots of light rather than a net of thin ones, so creatures still stand out on it.
        float vein = smoothstep(0.86, 0.99, 1.0 - abs(texture2D(uNoise, g * 0.031).g * 2.0 - 1.0)) * smoothstep(0.35, 0.6, broad.b);
        float beat = 0.55 + 0.45 * sin(uTime * 1.7 - length(g - floor(g / ${SECTOR}.0) * ${SECTOR}.0 - ${SECTOR / 2}.0) * 0.45);
        totalEmissiveRadiance += vec3(1.0, 0.1, 0.42) * vein * sick * beat * (0.3 + uNight * 0.75);
        }
        // Puddles gather in the hollows of open ground.
        if (uWet > 0.0) mirror = uWet * 0.85 * smoothstep(0.64, 0.7, texture2D(uNoise, g * 0.09).a + (fine.r - 0.5) * 0.06) * (1.0 - rock) * (1.0 - sick) * (1.0 - smoothstep(0.1, 0.4, sp.r)) * smoothstep(-0.1, 0.0, vW.y);
        // Dry yellow patches would turn acid once a smooth style brightens them, so nudge those to a clean green.
        c = mix(c, vec3(0.2, 0.36, 0.1) * (0.75 + 0.5 * broad.r), uFlat * 0.75 * (1.0 - rock) * (1.0 - sick) * (1.0 - smoothstep(0.25, 0.6, sp.g)) * smoothstep(-0.1, 0.0, vW.y));
        #ifdef FINE
          vec2 t = skin(7.0, 0.62, 0.9, vW, vec3(0.0, 1.0, 0.0), bent);
          float grain = t.x;
          if (rock > 0.01) {
            vec3 crag = face;
            // Cut into facets, like everything else in this world, over a finer grain.
            crag = normalize(mix(face, normalize(cross(dFdx(vW), dFdy(vW))), 0.7));
            vec2 k = wrap(8.0, 0.27, 0.8, vW, face, crag), k2 = wrap(8.0, 0.9, 0.6, vW, face, crag);
            bent = mix(bent, crag, rock * (1.0 - snow * 0.6));
            grain = mix(grain, mix(mix(1.0, k.x * k2.x * 1.1, 0.75), 1.0, snow * 0.8), rock);
          }
          if (sick > 0.02) {
            vec3 hide = face;
            vec2 k = skin(9.0, 0.3, 0.55, vW, vec3(0.0, 1.0, 0.0), hide);
            bent = mix(bent, hide, sick);
            grain = mix(grain, 0.5 + 0.5 * k.x, sick);
          }
          // From high up the grain is finer than a pixel and would weave a grid.
          c *= mix(grain, 1.0, max(uFlat, uAfar));
        #endif
        rough = mix(mix(0.96, 0.82, rock), 0.94, sick);
        rough = mix(rough, 0.5, snow * rock);
        // Wet sand by the water's edge
        rough = mix(rough, 0.3, damp);
        // Only once a puddle is whole does it turn glossy, or its rim would catch the moon and show as an outline.
        rough = mix(rough, 0.06, smoothstep(0.45, 0.8, mirror));
        bent = mix(bent, face, smoothstep(0.0, 0.3, mirror));
        diffuseColor.rgb = c;`,
    });

    const drape = new THREE.ShaderMaterial({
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
          vec3 hot = mix(vec3(0.2, 0.01, 0.1), vec3(2.6, 0.18, 0.75), smoothstep(0.12, 0.75, d));
          c = blend(c, hot, a * uMassOn);
          if (c.a < 0.004) discard;
          gl_FragColor = vec4(c.rgb, c.a);
          #include <colorspace_fragment>
        }`,
    });
    // One piece for each sector, so land that is off the screen costs nothing.
    for (let s = 0; s < SECTORS * SECTORS; s++) {
      const piece = this.piece(s), ground = new THREE.Mesh(piece, land), cover = new THREE.Mesh(piece, drape);
      ground.receiveShadow = ground.castShadow = true;
      // Solid things in front go first, so the land is never shaded where they hide it.
      ground.renderOrder = 2;
      cover.renderOrder = 1;
      this.group.add(ground);
      this.drape.add(cover);
    }
    this.group.add(this.drape);

    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(N, N).rotateX(-Math.PI / 2).translate(N / 2, -0.13, N / 2),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { ...env, uShore: { value: this.wet } },
        vertexShader: 'varying vec3 vW; varying float vD; void main() { vW = position; vec4 m = viewMatrix * vec4(position, 1.0); vD = -m.z; gl_Position = projectionMatrix * m; }',
        fragmentShader: /* glsl */ `
          ${GLSL}
          uniform sampler2D uShore; ${BANK} varying vec3 vW; varying float vD;
          void main() {
            vec2 g = vW.xz;
            vec4 lie = texture2D(uShore, g / ${N}.0);
            float in2 = bank(g, lie.r);
            if (in2 < 0.0) discard;
            float deep = smoothstep(0.0, 0.3, in2) * (0.35 + 0.65 * smoothstep(0.5, 0.95, lie.b)) * (1.0 - lie.g * 0.85);
            vec2 a = texture2D(uNoise, g * 0.05 + vec2(0.0, uTime * 0.022)).rg - 0.5;
            vec2 b = texture2D(uNoise, g * 0.17 + vec2(uTime * 0.02, -uTime * 0.03)).ba - 0.5;
            vec2 f = texture2D(uNoise, g * 0.62 + vec2(uTime * 0.03, uTime * 0.045)).gr - 0.5;
            vec3 n = normalize(vec3((a.x + b.x) * 0.45 + f.x * 0.16, 1.0, (a.y + b.y) * 0.45 + f.y * 0.16));
            vec3 v = normalize(cameraPosition - vW);
            float facing = max(dot(n, v), 0.0), fres = 0.04 + 0.96 * pow(1.0 - facing, 4.0);
            float shade = cloudShade(g);
            vec3 body = mix(vec3(0.1, 0.25, 0.21), vec3(0.018, 0.075, 0.095), smoothstep(0.05, 0.9, deep + a.x * 0.35));
            vec3 c = body * (uSkyCol * 1.1 + uSunCol * max(uSunDir.y, 0.0) * shade * 0.9);
            c += skyAt(reflect(-v, n), 0.12) * (fres * 1.1 + 0.05);
            float glint = pow(max(dot(reflect(-v, normalize(n + vec3(b.y, 0.0, b.x) * 0.5)), uSunDir), 0.0), 110.0);
            c += uSunCol * glint * mix(5.0, 1.1, uNight) * shade;
            vec3 lamps = lampLight(vec3(g.x, 0.0, g.y) + vec3(n.x, 0.0, n.z) * 2.5);
            c += lamps * (body * 2.0 + 0.16 + pow(facing, 3.0) * 0.12);
            float line = texture2D(uNoise, g * 0.24 + uTime * 0.012).b;
            // A ragged lip where water meets sand, and slow lines of surf rolling in behind it.
            float swash = sin(in2 * 58.0 + uTime * 0.9 + line * 9.0) * 0.5 + 0.5;
            float foam = smoothstep(0.045, 0.005, in2 - line * 0.03) * smoothstep(0.25, 0.5, line) * 0.9;
            foam += smoothstep(0.24, 0.03, in2) * smoothstep(0.62, 0.95, swash) * smoothstep(0.42, 0.62, texture2D(uNoise, g * 0.4 - uTime * 0.01).r) * 0.75;
            foam += lie.g * smoothstep(0.56, 0.68, texture2D(uNoise, g * vec2(0.5, 0.16) + vec2(0.0, uTime * 0.07)).a) * 0.45;
            foam = min(foam, 1.0);
            c = mix(c, (uSkyCol + uSunCol * shade * 0.8) * 0.8 + lamps, foam * 0.75);
            gl_FragColor = vec4(withFog(c, vD), smoothstep(0.0, 0.02, in2) * min(1.0, mix(0.42, 0.95, smoothstep(0.02, 0.6, deep)) + foam * 0.4));
          }`,
      }),
    );
    this.group.add(water);

    // The map sits on a slab, so its edge looks deliberate.
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(N, 5, N).translate(N / 2, -3.3, N / 2),
      dress(new THREE.MeshStandardMaterial({ color: 0x6b5844 }), {
        key: 'slab',
        frag: 'float bed = texture2D(uNoise, vec2((vW.x + vW.z) * 0.02, vW.y * 0.35)).r; diffuseColor.rgb *= 0.35 + bed * 1.1;',
      }),
    );
    slab.renderOrder = 3;
    this.group.add(slab);

    // Below it, a slow sea of mist fills what would otherwise be empty background.
    const mist = new THREE.Mesh(
      new THREE.PlaneGeometry(N * 14, N * 14).rotateX(-Math.PI / 2).translate(N / 2, -9, N / 2),
      new THREE.ShaderMaterial({
        uniforms: env,
        vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          ${GLSL}
          varying vec2 vP;
          void main() {
            float n = texture2D(uNoise, vP * 0.0028 + uTime * 0.0012).r * 0.6 + texture2D(uNoise, vP * 0.009 - uTime * 0.002).g * 0.4;
            vec3 c = mix(uFogCol * mix(vec3(0.5, 0.66, 0.85), vec3(0.42), uNight), uFogCol + uSunCol * 0.18, smoothstep(0.3, 0.72, n));
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
    mist.renderOrder = 4;
    this.group.add(mist);
    this.paintShore();
    this.refresh();
  }

  dispose() {
    release(this.group);
    for (const t of [this.splat, this.free, this.wet, this.map, this.over, this.mass, this.owner]) t.dispose();
  }

  private broad = false;
  /** Draws the land in broad strokes, for the sector map. */
  coarsen(broad: boolean) {
    if (broad === this.broad) return;
    this.broad = broad;
    const fine = SECTOR * SECTOR * 6;
    for (const sheet of this.drape.children) (sheet as THREE.Mesh).geometry.setDrawRange(broad ? fine : 0, broad ? fine / 4 : fine);
  }

  /** Leaves the see-through sheet out of the picture whenever it would be blank. */
  trimSheet() {
    const u = this.uniforms;
    this.drape.visible = Math.max(u.uSector.value, u.uLines.value, u.uOverlay.value, u.uMassOn.value) > 0.004 || u.uPicked.value >= 0;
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
        if (rock === n) {
          const d = this.rockDepth(x, z);
          // Ridges run through the range, so peaks line up into crests with gullies between them.
          const crest = 1 - Math.abs(2 * ((Math.sin(x * 0.31 + Math.sin(z * 0.23) * 1.7) + Math.sin(z * 0.37 - x * 0.12)) * 0.25 + 0.5) - 1);
          h[z * W + x] = 0.6 + r * 1.1 + d * (0.35 + r * 0.7 + crest * 1.1);
        }
        else if (wet && wet + ford === n) h[z * W + x] = ford ? -0.2 : -0.6;
        else if (ford === n) h[z * W + x] = -0.17;
      }
    const shift = this.smoothShore(W);
    // Smooth slopes: the rock texture supplies the rough edges.
    const lean = (x: number, z: number) => {
      const at = (a: number, b: number) => h[Math.min(N, Math.max(0, b)) * W + Math.min(N, Math.max(0, a))];
      const nx = (at(x - 1, z) - at(x + 1, z)) / 2, nz = (at(x, z - 1) - at(x, z + 1)) / 2, l = Math.hypot(nx, 1, nz);
      return [nx / l, 1 / l, nz / l];
    };
    const pos = new Float32Array(TILES * 18), nor = new Float32Array(TILES * 18);
    let p = 0;
    for (let z = 0; z < N; z++)
      for (let x = 0; x < N; x++) {
        const a = h[z * W + x], b = h[z * W + x + 1], d = h[(z + 1) * W + x], e = h[(z + 1) * W + x + 1];
        const flip = (x + z) % 2 === 0;
        const tris = flip
          ? [[x, a, z], [x, d, z + 1], [x + 1, e, z + 1], [x, a, z], [x + 1, e, z + 1], [x + 1, b, z]]
          : [[x, a, z], [x, d, z + 1], [x + 1, b, z], [x + 1, b, z], [x, d, z + 1], [x + 1, e, z + 1]];
        for (let v = 0; v < 6; v++) {
          const [px, py, pz] = tris[v], c = (pz * W + px) * 2;
          nor.set(lean(px, pz), p);
          pos[p] = px + shift[c]; pos[p + 1] = py; pos[p + 2] = pz + shift[c + 1];
          p += 3;
        }
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(TILES * 18), 3, true));
    return geo;
  }

  /** The land of one sector. All pieces share the same corners and only list different ones. */
  private piece(s: number): THREE.BufferGeometry {
    const fine = SECTOR * SECTOR * 6, geo = new THREE.BufferGeometry(), list = new Uint32Array(fine * 1.25), pos = this.land.getAttribute('position').array;
    for (const name of ['position', 'normal', 'color']) geo.setAttribute(name, this.land.getAttribute(name));
    const x0 = (s % SECTORS) * SECTOR, z0 = Math.floor(s / SECTORS) * SECTOR, box = new THREE.Box3(), v = new THREE.Vector3();
    let n = 0;
    for (let z = z0; z < z0 + SECTOR; z++)
      for (let x = x0; x < x0 + SECTOR; x++)
        for (let k = 0; k < 6; k++) {
          const at = (z * N + x) * 6 + k;
          list[n++] = at;
          box.expandByPoint(v.fromArray(pos, at * 3));
        }
    // After them comes the same land in tiles twice as wide, for the sector map. Corners 0 to 3 of a tile are its near left, far left, near right and far right.
    const corner = (x: number, z: number, k: number) => (z * N + x) * 6 + ((x + z) % 2 === 0 ? [0, 1, 5, 2] : [0, 1, 2, 5])[k];
    for (let z = z0; z < z0 + SECTOR; z += 2)
      for (let x = x0; x < x0 + SECTOR; x += 2) {
        const a = corner(x, z, 0), b = corner(x, z + 1, 1), c = corner(x + 1, z, 2), d = corner(x + 1, z + 1, 3);
        list.set([a, b, d, a, d, c], n);
        n += 6;
      }
    geo.setDrawRange(0, fine);
    geo.setIndex(new THREE.BufferAttribute(list, 1));
    geo.boundingBox = box;
    geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return geo;
  }

  /** Slides the corners along a shoreline so banks curve instead of stepping from tile to tile. For looks only. */
  private smoothShore(W: number): Float32Array {
    const t = this.sim.terrain, out = new Float32Array(W * W * 2);
    const wet = (x: number, z: number) => +(t[idx(Math.min(N - 1, Math.max(0, x)), Math.min(N - 1, Math.max(0, z)))] === T.Water);
    for (let z = 1; z < N; z++)
      for (let x = 1; x < N; x++) {
        const near = wet(x, z) + wet(x - 1, z) + wet(x, z - 1) + wet(x - 1, z - 1);
        if (near === 0 || near === 4) continue;
        let sum = 0, gx = 0, gz = 0, all = 0;
        for (let dz = -3; dz < 3; dz++)
          for (let dx = -3; dx < 3; dx++) {
            const ox = dx + 0.5, oz = dz + 0.5, k = Math.exp(-(ox * ox + oz * oz) / 4), w = wet(x + dx, z + dz) * k;
            sum += w; gx += w * ox; gz += w * oz; all += k;
          }
        // The blurred slope says which way the water lies, and how far off the true bank this corner sits.
        const g = Math.hypot(gx, gz) || 1, far = Math.max(-0.45, Math.min(0.45, ((0.5 - sum / all) * all) / g * 1.6));
        out[(z * W + x) * 2] = (gx / g) * far;
        out[(z * W + x) * 2 + 1] = (gz / g) * far;
      }
    return out;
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

  /** What stood on each tile when it was last painted, as one number. */
  private was = new Uint16Array(TILES).fill(0xffff);
  private kinds = new Map<string, number>();
  private sick = new Uint8Array(TILES);
  private nestKey = '?';
  private ploughed: Set<number> | null = null;
  private ownerKey = '';

  /** Repaints the tiles where something was built, zoned or lost, and the sectors that changed hands. */
  refresh() {
    const { sim, was, kinds } = this;
    const c = new THREE.Color();
    const put = (d: Uint8Array, i: number, hex: number, a: number) => {
      c.set(hex);
      d[i * 4] = c.r * 255; d[i * 4 + 1] = c.g * 255; d[i * 4 + 2] = c.b * 255; d[i * 4 + 3] = a * 255;
    };
    this.spreadBlight();
    let changed = false;
    for (let i = 0; i < TILES; i++) {
      const s = sim.at[i] ? sim.structs[sim.at[i] - 1] : null;
      let kind = 0;
      if (s && !(kind = kinds.get(s.kind) ?? 0)) kinds.set(s.kind, (kind = kinds.size + 1));
      const now = (sim.fields.has(i) ? 4096 : 0) + kind * 64 + sim.zone[i] * 8 + sim.road[i];
      if (now === was[i]) continue;
      was[i] = now;
      changed = true;
      this.paintTile(i, s, put);
    }
    if (sim.fields !== this.ploughed) { this.ploughed = sim.fields; this.paintSoil(); changed = true; }
    if (changed) this.map.needsUpdate = this.splat.needsUpdate = this.free.needsUpdate = true;

    const owners = `${sim.owners.join()} ${[...sim.camps].join()}`;
    if (owners === this.ownerKey) return;
    this.ownerKey = owners;
    const op = this.owner.image.data as Uint8Array;
    sim.owners.forEach((o, i) => {
      if (o === Owner.City) put(op, i, 0x4fc7a8, 0.2);
      else if (o === Owner.Hive) put(op, i, 0xb02462, 0.42);
      else if (sim.camps.has(i)) put(op, i, 0xe0a63a, 0.16);
      else put(op, i, 0x1c2a3a, 0.4); // Nobody's land sits back, so your own stands out.
    });
    this.owner.needsUpdate = true;
  }

  /** Passes what lies in the soil to the ground, corner by corner so that patches fade out. Fields keep a crisp edge. */
  private paintSoil() {
    const { soil, terrain, fields } = this.sim, color = this.land.getAttribute('color') as THREE.BufferAttribute, out = color.array as Uint8Array;
    const has = (x: number, z: number, k: Soil) => +(inside(x, z) && soil[idx(x, z)] === k && terrain[idx(x, z)] === T.Grass);
    const pos = this.land.getAttribute('position').array;
    for (let i = 0; i < TILES; i++) {
      const plough = fields.has(i) ? 255 : 0;
      for (let v = 0; v < 6; v++) {
        const at = (i * 6 + v) * 3, cx = Math.round(pos[at]), cz = Math.round(pos[at + 2]);
        let ore = 0, rich = 0;
        for (let q = 0; q < 4; q++) { ore += has(cx - (q & 1), cz - (q >> 1), Soil.Ore); rich += has(cx - (q & 1), cz - (q >> 1), Soil.Fertile); }
        out[at] = ore * 63; out[at + 1] = rich * 63; out[at + 2] = plough;
      }
    }
    color.needsUpdate = true;
  }

  private paintTile(i: number, s: Struct | null, put: (d: Uint8Array, i: number, hex: number, a: number) => void) {
    const { sim } = this, k = sim.terrain[i], px = this.map.image.data as Uint8Array, d = this.splat.image.data as Uint8Array;
    if (s) {
      const hex = s.kind === 'home' ? C.home : s.kind === 'shop' ? C.shop : s.kind === 'work' ? C.work
        : s.kind === 'wall' || s.kind === 'gate' ? (s.level > 1 ? 0x4c4740 : 0x6e4a2a) : s.kind === 'hall' || s.kind === 'outpost' || s.kind === 'camp' ? 0xffffff
        : s.kind === 'park' ? 0x3f8f45 : s.kind === 'fire' ? 0xd2452f : s.kind === 'clinic' ? 0xe8f3f2 : s.kind === 'school' ? 0xd8903a : s.kind === 'market' ? 0x8b5fb0
        : s.kind === 'depot' || s.kind === 'warehouse' ? 0x8a6a3c : s.kind === 'sawmill' ? 0xa8652c : s.kind === 'quarry' ? 0xb9b2a4 : s.kind === 'mine' ? 0xa8512c : s.kind === 'farm' ? 0xc9a53f : s.kind === 'foundry' ? 0x6a3a30
        : s.kind === 'coal' || s.kind === 'turbine' ? 0xf2933c : 0x173f4a;
      put(px, i, hex, 1);
    } else if (sim.road[i]) put(px, i, 0xf4ead0, 1);
    else if (sim.zone[i]) put(px, i, sim.zone[i] === Z.Home ? C.home : sim.zone[i] === Z.Shop ? C.shop : C.work, 0.45);
    else px[i * 4 + 3] = 0;

    const solid = s && s.kind !== 'wall' && s.kind !== 'gate';
    d[i * 4] = k === T.Forest && !sim.road[i] && !solid ? 255 : 0;
    d[i * 4 + 2] = this.sick[i];
    d[i * 4 + 3] = solid ? 255 : s ? 150 : sim.road[i] ? 60 : 0;
    (this.free.image.data as Uint8Array)[i] = (k === T.Grass || k === T.Forest) && !sim.road[i] && !sim.at[i] && this.sick[i] < 77 && !sim.fields.has(i) && sim.soil[i] !== Soil.Ore ? (sim.zone[i] ? 120 : 255) : 0;
  }

  /** Sand and water never change, so they are painted once. */
  private paintShore() {
    const t = this.sim.terrain, d = this.splat.image.data as Uint8Array;
    for (let z = 0; z < N; z++)
      for (let x = 0; x < N; x++) {
        const i = idx(x, z), k = t[i];
        d[i * 4 + 1] = k === T.Water || k === T.Ford || this.nearWater(x, z) ? 255 : 0;
      }
    this.surveyWater();
    this.wet.needsUpdate = true;
  }

  /** Blurs the squares of water into soft shapes, so banks can curve. */
  private surveyWater() {
    const t = this.sim.terrain, W = N * 2, out = this.wet.image.data as Uint8Array;
    const soften = (of: (k: number) => number, wide: number, ch: number) => {
      const R = Math.ceil(wide * 2.5), k = Array.from({ length: R * 2 + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * wide * wide))), sum = k.reduce((a, b) => a + b);
      let a = new Float32Array(W * W), b = new Float32Array(W * W);
      for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) a[z * W + x] = of(t[idx(x >> 1, z >> 1)]);
      for (const step of [1, W]) {
        for (let z = 0; z < W; z++)
          for (let x = 0; x < W; x++) {
            const i = z * W + x, at = step === 1 ? x : z;
            let v = 0;
            for (let q = -R; q <= R; q++) v += k[q + R] * a[i + (Math.min(W - 1, Math.max(0, at + q)) - at) * step];
            b[i] = v / sum;
          }
        [a, b] = [b, a];
      }
      for (let i = 0; i < W * W; i++) out[i * 4 + ch] = a[i] * 255;
    };
    soften((k) => +(k === T.Water || k === T.Ford), 1.6, 0);
    soften((k) => +(k === T.Ford), 1.6, 1);
    soften((k) => +(k === T.Water), 4.5, 2);
  }

  /** Works out how sick the land is around each nest. Only when one appears or dies does every tile need painting again. */
  private spreadBlight() {
    const key = this.sim.nests().join();
    if (key === this.nestKey) return;
    this.nestKey = key;
    const nests = this.sim.nests().map(sectorCentre);
    for (let z = 0; z < N; z++)
      for (let x = 0; x < N; x++) {
        let sick = 0;
        for (const [nx, nz] of nests) sick = Math.max(sick, Math.min(1, Math.max(0, (24 - Math.hypot(x - nx, z - nz)) / 10)));
        this.sick[idx(x, z)] = sick * 255;
      }
    this.was.fill(0xffff);
  }

  setOverlay(o: Overlay) {
    this.uniforms.uOverlay.value = o === 'none' ? 0 : 1;
    if (o === 'none') return;
    const { sim } = this, px = this.over.image.data as Uint8Array;
    px.fill(0);
    const set = (i: number, r: number, g: number, b: number, a: number) => { px[i * 4] = r; px[i * 4 + 1] = g; px[i * 4 + 2] = b; px[i * 4 + 3] = a; };
    if (o === 'waste') {
      for (let i = 0; i < TILES; i++) if (sim.waste[i] > 0.02) set(i, 110, 45, 95, Math.min(210, 40 + sim.waste[i] * 190));
    } else if (o === 'appeal') {
      // Homes run from red through amber to green. The ground that any service reaches is tinted faintly.
      for (let i = 0; i < TILES; i++) {
        const s = sim.at[i] ? sim.structs[sim.at[i] - 1]! : null;
        if (s?.kind === 'home') {
          const a = sim.appeal(s);
          a >= 0.5 ? set(i, 60, 175, 110, 235) : a >= 0.2 ? set(i, 240, 190, 50, 235) : set(i, 215, 70, 50, 235);
        } else if (s && isService(s.kind)) set(i, 255, 255, 255, 220);
        else if (sim.cover[i] && !sim.road[i]) set(i, 70, 140, 220, 60);
      }
    } else if (o === 'soil') {
      for (let i = 0; i < TILES; i++) {
        const s = sim.at[i] ? sim.structs[sim.at[i] - 1]! : null;
        if (s?.kind === 'mine' || s?.kind === 'farm') set(i, 255, 255, 255, 220);
        else if (sim.soil[i] && sim.terrain[i] === T.Grass && !s && !sim.road[i]) sim.soil[i] === Soil.Ore ? set(i, 235, 95, 30, 165) : set(i, 170, 215, 50, 150);
      }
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
