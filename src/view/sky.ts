import * as THREE from 'three';
import { DAY } from '../sim/config';
import type { Sim } from '../sim/sim';
import { env } from './env';
import type { Style } from './style';

interface Hour {
  sun: number; power: number; high: number; turn: number; // colour, strength, height and bearing in degrees
  sky: number; ground: number; fill: number; fog: number; night: number; clouds: number; lift: number; exposure: number;
}

/** The sky is a clock. Morning follows a siege, the light turns gold as the next one nears, and hordes come at night. */
const HOURS: Hour[] = [
  { sun: 0xffc98f, power: 3.3, high: 30, turn: -62, sky: 0xa9c8f2, ground: 0x7d7a55, fill: 1.75, fog: 0xd9d6cf, night: 0, clouds: 0.3, lift: 0x1a2438, exposure: 1.12 },
  { sun: 0xfff0d2, power: 3.7, high: 50, turn: 12, sky: 0xaad0ff, ground: 0x80864f, fill: 1.95, fog: 0xb4d3ea, night: 0, clouds: 0.5, lift: 0x122036, exposure: 1.12 },
  { sun: 0xff9a48, power: 4.4, high: 19, turn: 66, sky: 0x8d9be0, ground: 0x8a5f44, fill: 1.6, fog: 0xe59a6c, night: 0.4, clouds: 0.35, lift: 0x32194a, exposure: 1.0 },
  { sun: 0x7fa4ff, power: 1.35, high: 42, turn: 150, sky: 0x4162b8, ground: 0x1d2440, fill: 1.25, fog: 0x141f3f, night: 1, clouds: 0.4, lift: 0x0c1440, exposure: 1.2 },
];

const mixc = (a: number, b: number, k: number, out: THREE.Color) => out.set(a).lerp(new THREE.Color(b), k);

export class Sky {
  /** Whole days so far, times four, plus the hour. Only ever moves forward. */
  private clock = -1;
  private lastDir = new THREE.Vector3();
  exposure = 1;
  lift = new THREE.Color();

  private goal(sim: Sim): number {
    if (sim.attacking) return 3;
    if (sim.won) return 1;
    const left = Math.max(0, sim.nextSiege - sim.time) / DAY;
    // Three easy keys: morning ten days out, noon at four, gold in the last day.
    return left > 4 ? Math.max(0, 1 - (left - 4) / 6) : 1 + (1 - left / 4) * 1.1;
  }

  /** Returns true when the sun has moved far enough for shadows to need redrawing. */
  update(sim: Sim, dt: number, sun: THREE.DirectionalLight, fill: THREE.HemisphereLight, style: Style): boolean {
    const goal = this.goal(sim);
    if (this.clock < 0) this.clock = goal;
    const now = this.clock % 4, ahead = (goal - now + 4) % 4;
    // A hair behind is not a whole day behind.
    if (ahead < 3.9) this.clock += Math.min(ahead, dt * (ahead > 0.3 ? 0.55 : 0.1));
    const t = this.clock % 4, i = Math.floor(t), k = t - i, a = HOURS[i], b = HOURS[(i + 1) % 4];
    const num = (f: 'power' | 'high' | 'fill' | 'night' | 'clouds' | 'exposure') => a[f] + (b[f] - a[f]) * k;

    mixc(a.sun, b.sun, k, sun.color);
    sun.intensity = num('power') * style.sun;
    mixc(a.sky, b.sky, k, fill.color);
    mixc(a.ground, b.ground, k, fill.groundColor);
    fill.intensity = num('fill') * style.sky;
    mixc(a.lift, b.lift, k, this.lift);
    this.exposure = num('exposure');
    env.uNight.value = num('night');
    env.uClouds.value = Math.min(0.75, num('clouds') * style.clouds);
    env.uSunCol.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
    env.uSkyCol.value.copy(fill.color).multiplyScalar(fill.intensity / Math.PI);
    mixc(a.fog, b.fog, k, env.uFogCol.value);

    const high = THREE.MathUtils.degToRad(num('high')), to = i === 3 ? b.turn + 360 : b.turn;
    const turn = THREE.MathUtils.degToRad(a.turn + (to - a.turn) * k + 25);
    env.uSunDir.value.set(Math.sin(turn) * Math.cos(high), Math.sin(high), Math.cos(turn) * Math.cos(high));
    if (this.lastDir.distanceTo(env.uSunDir.value) < 0.006) return false;
    this.lastDir.copy(env.uSunDir.value);
    return true;
  }
}
