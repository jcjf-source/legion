import * as THREE from 'three';
import { N } from '../sim/config';
import { env } from './env';

const SIZE = 768, STILL = 3000, FLASH = 500;

/**
 * Hundreds of coloured lights for the price of one texture read. Lights are drawn as soft dots into a
 * picture of the map from above, and every surface adds whatever the picture shows at its own spot.
 */
export class LightField {
  private target = new THREE.WebGLRenderTarget(SIZE, SIZE, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter,
  });
  private scene = new THREE.Scene();
  private cam = new THREE.Camera();
  private still = this.dots(STILL, env.uNight);
  private flash = this.dots(FLASH, { value: 1 });
  private stillCount = 0;
  private flashCount = 0;

  constructor() {
    env.uLight.value = this.target.texture;
    this.scene.add(this.still, this.flash);
  }

  private dots(n: number, power: { value: number }) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); // x, z, radius in tiles
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const p = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uPower: power },
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false,
      vertexShader: `attribute vec3 color; varying vec3 vC;
        void main() { vC = color; gl_Position = vec4(position.xy / ${N}.0 * 2.0 - 1.0, 0.0, 1.0); gl_PointSize = position.z * ${((2 * SIZE) / N).toFixed(3)}; }`,
      fragmentShader: `uniform float uPower; varying vec3 vC;
        void main() { vec2 p = gl_PointCoord * 2.0 - 1.0; float f = max(0.0, 1.0 - dot(p, p)); gl_FragColor = vec4(vC * f * f * uPower, 1.0); }`,
    }));
    p.frustumCulled = false;
    return p;
  }

  private put(m: THREE.Points, i: number, x: number, z: number, r: number, c: number[], k: number) {
    const at = m.geometry.getAttribute('position').array, col = m.geometry.getAttribute('color').array, o = i * 3;
    at[o] = x; at[o + 1] = z; at[o + 2] = r;
    col[o] = c[0] * k; col[o + 1] = c[1] * k; col[o + 2] = c[2] * k;
  }

  /** Lamps and other lights that stay put and only show at night. */
  beginStill() { this.stillCount = 0; }
  addStill(x: number, z: number, r: number, c: number[], k = 1) {
    if (this.stillCount < STILL) this.put(this.still, this.stillCount++, x, z, r, c, k);
  }
  endStill() { this.finish(this.still, this.stillCount); }

  /** Lights for this frame alone: muzzle flashes, blasts, burning buildings. */
  add(x: number, z: number, r: number, c: number[], k = 1) {
    if (this.flashCount < FLASH) this.put(this.flash, this.flashCount++, x, z, r, c, k);
  }

  private finish(p: THREE.Points, n: number) {
    p.geometry.setDrawRange(0, n);
    p.visible = n > 0;
    if (!n) return;
    for (const a of [p.geometry.getAttribute('position'), p.geometry.getAttribute('color')] as THREE.BufferAttribute[]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * 3);
      a.needsUpdate = true;
    }
  }

  render(r: THREE.WebGLRenderer) {
    this.finish(this.flash, this.flashCount);
    this.still.visible = this.stillCount > 0 && env.uNight.value > 0.01;
    this.flashCount = 0;
    const clear = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
    r.setRenderTarget(this.target);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(this.scene, this.cam);
    r.setRenderTarget(null);
    r.setClearColor(clear, alpha);
  }
}
