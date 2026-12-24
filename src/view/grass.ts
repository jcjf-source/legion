import * as THREE from 'three';
import { N } from '../sim/config';
import { hash01 } from '../sim/rng';
import { dress } from './env';
import { release } from './geometry';

const PATCH = 46;

/** Tufts that follow the camera: the patch wraps around the view, so a small number covers the whole map. */
export class Grass {
  mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private spots: Float32Array;
  private live: THREE.InstancedBufferAttribute;
  private seen = '';
  private uniforms = { uCentre: { value: new THREE.Vector2() }, uTall: { value: 1 }, uFree: { value: null as THREE.Texture | null } };

  constructor(private free: THREE.DataTexture, private most: number) {
    this.uniforms.uFree.value = free;
    const pos: number[] = [], nor: number[] = [];
    for (let i = 0; i < 5; i++) {
      const a = hash01(i * 3) * 6.28, r = 0.03 + hash01(i * 5) * 0.12, x = Math.sin(a) * r, z = Math.cos(a) * r;
      const w = 0.022, h = 0.16 + hash01(i * 9) * 0.14, dx = Math.cos(a * 2.3) * w, dz = Math.sin(a * 2.3) * w;
      const p = [x - dx, 0, z - dz], q = [x + dx, 0, z + dz], tip = [x + Math.sin(a) * 0.09, h, z + Math.cos(a) * 0.09];
      // Both faces are listed, because a flipped normal would turn half the blades black.
      pos.push(...p, ...q, ...tip, ...q, ...p, ...tip);
      for (let k = 0; k < 6; k++) nor.push(0, 1, 0);
    }
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const spot = new Float32Array(most * 4);
    for (let i = 0; i < most; i++) spot.set([hash01(i * 4 + 1) * PATCH, hash01(i * 4 + 2) * PATCH, hash01(i * 4 + 3), hash01(i * 4 + 4)], i * 4);
    this.spots = spot;
    this.live = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.geo.setAttribute('spot', this.live);
    const mat = dress(new THREE.MeshLambertMaterial(), {
      key: 'grass',
      uniforms: this.uniforms,
      vertHead: `attribute vec4 spot; uniform vec2 uCentre; uniform float uTall, uTime; uniform sampler2D uFree, uNoise; varying float vTip; varying vec2 vHue;`,
      vert: /* glsl */ `
        vec2 at = spot.xy + floor((uCentre - spot.xy) / ${PATCH}.0 + 0.5) * ${PATCH}.0;
        float room = texture2D(uFree, at / ${N}.0).r;
        float lush = texture2D(uNoise, at * 0.05).g;
        float edge = 1.0 - smoothstep(${(PATCH * 0.36).toFixed(2)}, ${(PATCH * 0.5).toFixed(2)}, length(at - uCentre));
        float size = room * edge * uTall * (0.45 + lush * 1.1) * (0.7 + spot.z * 0.6);
        float ca = cos(spot.w * 6.28), sa = sin(spot.w * 6.28);
        vTip = position.y / 0.3;
        vHue = vec2(spot.z, lush);
        vec3 p = position * size;
        p.xz = vec2(p.x * ca - p.z * sa, p.x * sa + p.z * ca);
        float gust = texture2D(uNoise, at * 0.02 + uTime * vec2(0.05, 0.02)).b - 0.35;
        p.xz += vec2(0.8, 0.4) * gust * vTip * vTip * 0.32 * size;
        transformed = vec3(at.x + p.x, p.y, at.y + p.z);`,
      fragHead: 'varying float vTip; varying vec2 vHue;',
      frag: /* glsl */ `
        vec3 blade = mix(vec3(0.14, 0.23, 0.05), mix(vec3(0.34, 0.47, 0.11), vec3(0.62, 0.55, 0.2), smoothstep(0.55, 0.9, vHue.x)), vTip);
        vec3 bloom = vHue.x < 0.03 ? vec3(0.95, 0.9, 0.8) : vHue.x < 0.05 ? vec3(0.95, 0.65, 0.12) : vec3(0.75, 0.25, 0.45);
        if (vHue.x < 0.07 && vTip > 0.45) blade = bloom;
        diffuseColor.rgb = blade;`,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }

  dispose() { release(this.mesh); }

  update(x: number, z: number, amount: number, share: number, moved: boolean, sees: (x: number, z: number, margin: number) => boolean) {
    this.mesh.visible = amount > 0.02 && share > 0;
    this.uniforms.uCentre.value.set(x, z);
    this.uniforms.uTall.value = amount;
    if (!this.mesh.visible) { this.seen = ''; return; }
    const key = `${share} ${this.free.version}`;
    if (!moved && key === this.seen) return;
    this.seen = key;
    // Of the whole patch, hand over only the tufts that stand on open ground and in view.
    const { spots } = this, out = this.live.array as Float32Array, free = this.free.image.data as Uint8Array, end = Math.floor(this.most * share) * 4, far = PATCH / 2;
    let n = 0;
    for (let i = 0; i < end; i += 4) {
      const ax = spots[i] + Math.floor((x - spots[i]) / PATCH + 0.5) * PATCH, az = spots[i + 1] + Math.floor((z - spots[i + 1]) / PATCH + 0.5) * PATCH;
      if (ax < 0 || az < 0 || ax >= N || az >= N || !free[(az | 0) * N + (ax | 0)]) continue;
      if ((ax - x) * (ax - x) + (az - z) * (az - z) > far * far || !sees(ax, az, 0.8)) continue;
      out[n] = spots[i]; out[n + 1] = spots[i + 1]; out[n + 2] = spots[i + 2]; out[n + 3] = spots[i + 3];
      n += 4;
    }
    this.geo.instanceCount = n / 4;
    this.mesh.visible = n > 0;
    if (!n) return;
    this.live.clearUpdateRanges();
    this.live.addUpdateRange(0, n);
    this.live.needsUpdate = true;
  }
}
