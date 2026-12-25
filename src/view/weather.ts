import * as THREE from 'three';
import { N } from '../sim/config';
import { hash01 } from '../sim/rng';
import type { Sim } from '../sim/sim';
import { smooth } from './camera';
import { GLSL, env } from './env';

const DROPS = 1500;
interface Spell { rain: number; mist: number; storm: number }
const CLEAR: Spell = { rain: 0, mist: 0, storm: 0 }, MIST: Spell = { rain: 0, mist: 1, storm: 0 };
const RAIN: Spell = { rain: 0.65, mist: 0.15, storm: 0 }, STORM: Spell = { rain: 1, mist: 0.1, storm: 1 };

/** Rain, mist and storms. Each stretch between sieges, and each siege, has its own weather. For looks only. */
export class Weather {
  group = new THREE.Group();
  /** Brightness of the current lightning flash. */
  flash = 0;
  private rain = 0;
  private mist = 0;
  private wait = 6;
  private first = true;
  private drops: THREE.Mesh;
  private layers: THREE.Mesh[] = [];
  private box = { uAt: { value: new THREE.Vector2() }, uBox: { value: new THREE.Vector2(20, 10) }, uThin: { value: 0.01 }, uFall: { value: 0 } };
  private haze = { uHaze: { value: 0 } };

  constructor() {
    const g = new THREE.InstancedBufferGeometry(), at = new Float32Array(DROPS * 3);
    for (let i = 0; i < at.length; i++) at[i] = hash01(i * 7 + 3);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 3));
    this.drops = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...env, ...this.box }, transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        ${GLSL}
        attribute vec3 at; uniform vec2 uAt, uBox; uniform float uThin, uFall; varying vec3 vC; varying float vA;
        void main() {
          // The box of rain wraps around the view, so drops stay put in the world while the camera pans.
          vec3 p = at * uBox.xyx;
          p.xz = uAt + mod(p.xz - uAt, uBox.x) - uBox.x * 0.5;
          p.y = mod(p.y - uTime * uBox.y * (1.3 + at.x * 0.5), uBox.y);
          vec3 slant = normalize(vec3(0.16, 1.0, 0.07));
          vec3 side = normalize(cross(slant, cameraPosition - p));
          vec3 w = p + slant * position.y * uBox.y * 0.075 + side * position.x * uThin;
          vC = uSkyCol * 1.1 + uSunCol * 0.25 + lampLight(vec3(p.x, p.y * 0.4, p.z)) * 0.9;
          vA = uFall * 0.34 * (1.0 - position.y * 0.8);
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: 'varying vec3 vC; varying float vA; void main() { gl_FragColor = vec4(vC, vA); }',
    }));
    this.drops.frustumCulled = false;
    this.drops.renderOrder = 10;
    this.group.add(this.drops);

    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(N, N).rotateX(-Math.PI / 2).translate(N / 2, 0.2 + i * 0.4, N / 2), new THREE.ShaderMaterial({
        uniforms: { ...env, ...this.haze, uLayer: { value: i } }, transparent: true, depthWrite: false,
        vertexShader: 'varying vec3 vW; varying float vD; void main() { vW = position; vec4 m = viewMatrix * vec4(position, 1.0); vD = -m.z; gl_Position = projectionMatrix * m; }',
        fragmentShader: /* glsl */ `
          ${GLSL}
          uniform float uHaze, uLayer; varying vec3 vW; varying float vD;
          void main() {
            vec2 p = vW.xz + uLayer * 13.7;
            float n = texture2D(uNoise, p * 0.021 + uTime * vec2(0.006, 0.003)).r * 0.65 + texture2D(uNoise, p * 0.07 - uTime * vec2(0.004, 0.009)).g * 0.35;
            float a = smoothstep(0.38, 0.72, n) * uHaze * (0.3 - uLayer * 0.06);
            if (a < 0.004) discard;
            gl_FragColor = vec4(withFog(uSkyCol * 0.95 + uSunCol * 0.4 + lampLight(vW) * 0.5, vD), a);
          }`,
      }));
      m.renderOrder = 4;
      this.layers.push(m);
      this.group.add(m);
    }
  }

  private spell(sim: Sim): Spell {
    // A clear first morning, then rain for the first siege.
    if (sim.siege === 0) return sim.attacking ? RAIN : CLEAR;
    const h = hash01(sim.siege * 31 + (sim.attacking ? 1007 : 3) + 11);
    if (sim.attacking) return h < 0.2 ? CLEAR : h < 0.4 ? MIST : h < 0.72 ? RAIN : STORM;
    return h < 0.5 ? CLEAR : h < 0.7 ? MIST : h < 0.92 ? RAIN : STORM;
  }

  /** `calm` is for people who asked their device for less movement: no lightning. */
  update(sim: Sim, dt: number, calm: boolean) {
    const goal = this.spell(sim), k = this.first ? 1 : Math.min(1, dt * 0.22);
    this.rain += (goal.rain - this.rain) * k;
    this.mist += (goal.mist - this.mist) * k;
    // Streets soak quickly and dry slowly.
    const wet = Math.min(1, this.rain * 1.6), was = env.uWet.value;
    env.uWet.value = this.first ? wet : wet > was ? Math.min(wet, was + dt * 0.16) : Math.max(wet, was - dt * 0.022);
    env.uRain.value = this.rain;
    this.first = false;

    // One soft flash at a time, never closer than several seconds apart.
    this.flash *= Math.exp(-dt * 4.2);
    if (this.flash < 0.01) this.flash = 0;
    if (goal.storm && this.rain > 0.8 && !calm && (this.wait -= dt) < 0) {
      this.wait = 8 + Math.random() * 11;
      this.flash = 1;
    }
  }

  /** Greys the light down under cloud. Call straight after the sky has set it. */
  tint(sun: THREE.DirectionalLight, fill: THREE.HemisphereLight) {
    const grey = Math.min(1, this.rain * 0.9 + this.mist * 0.35), dim = 1 - grey * 0.55 * (1 - env.uNight.value * 0.6);
    sun.intensity *= dim;
    env.uSunCol.value.multiplyScalar(dim);
    const fog = env.uFogCol.value, l = fog.r * 0.3 + fog.g * 0.6 + fog.b * 0.1;
    fog.lerp(new THREE.Color(l * 0.8, l * 0.86, l * 0.95), grey * 0.6);
    env.uClouds.value = Math.max(env.uClouds.value * (1 - grey * 0.8), 0);
    const f = this.flash;
    fill.intensity *= 1 + f * 2.2;
    env.uSkyCol.value.multiplyScalar(1 + f * 2.2);
  }

  /** How much nearer the haze sits, as a multiplier on fog distance. */
  get clear() { return 1 - 0.3 * Math.max(this.mist, this.rain * 0.7); }

  /** Thickness of the haze near the ground. Low sun and night have more of it, so beams show when the light is best. */
  get air() {
    const low = 1 - smooth(0.35, 0.7, env.uSunDir.value.y);
    return 0.0035 + low * 0.0065 + env.uNight.value * 0.004 + this.mist * 0.018 + this.rain * 0.005;
  }

  draw(x: number, z: number, span: number, dist: number, share: number, layers: number) {
    const near = 1 - smooth(55, 85, span);
    this.drops.visible = this.rain > 0.03 && near > 0.02;
    (this.drops.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.floor(DROPS * share * (0.4 + this.rain * 0.6));
    this.box.uAt.value.set(x, z);
    this.box.uBox.value.set(span * 1.7, span * 0.75);
    this.box.uThin.value = dist * 0.00055;
    this.box.uFall.value = Math.min(1, this.rain * 1.3) * near;
    const haze = Math.max(this.mist, this.rain * 0.3, env.uNight.value * (0.42 - this.rain * 0.2)) * (1 - smooth(60, 95, span));
    this.haze.uHaze.value = haze;
    this.layers.forEach((m, i) => { m.visible = i < layers && haze > 0.02; });
  }
}
