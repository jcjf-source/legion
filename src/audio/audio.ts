import { Breed } from '../sim/config';
import type { SimEvent } from '../sim/sim';
import { Score } from './music';
import { RECIPES, hz, record, type Name, type Recipe } from './synth';

const KEY = 'legion-sound';

/** What the game tells the sound each frame. One object can be kept and refilled. */
export interface Scene {
  /** Real seconds since the last frame, not game time. */
  dt: number;
  x: number; z: number; span: number; yaw: number;
  attacking: boolean;
  danger: number;
  night: number; rain: number;
  /** Brightness of the lightning. Thunder follows each new flash. */
  flash: number;
  /** The creatures, as the simulation keeps them. They are only looked through four times a second. */
  horde: { count: number; cx: ArrayLike<number>; cz: ArrayLike<number> };
  people: number;
  paused: boolean; won: boolean; over: boolean;
  /** Hearts left in the hive. One fewer than last time means one has burst. */
  hearts: number;
}

/** `flare` plays by itself on a focus event, so it rarely needs asking for. */
export type Cue = 'tap' | 'deny' | 'place' | 'clear' | 'improve' | 'flare';

/** `gain` loudness, `gap` least seconds between two, `most` at once, `rank` who keeps a voice when they run out, `loose` spread of pitch. */
interface Rule { gain: number; gap: number; most: number; rank: number; loose: number }
const RULES = {
  tap: { gain: 0.16, gap: 0.04, most: 2, rank: 1, loose: 0.03 },
  deny: { gain: 0.24, gap: 0.15, most: 1, rank: 2, loose: 0 },
  place: { gain: 0.34, gap: 0.07, most: 3, rank: 3, loose: 0.06 },
  clear: { gain: 0.3, gap: 0.1, most: 2, rank: 3, loose: 0.06 },
  improve: { gain: 0.34, gap: 0.15, most: 2, rank: 3, loose: 0 },
  flare: { gain: 0.42, gap: 0.3, most: 2, rank: 6, loose: 0.04 },
  gun: { gain: 0.26, gap: 0.055, most: 6, rank: 2, loose: 0.09 },
  arc: { gain: 0.27, gap: 0.1, most: 4, rank: 3, loose: 0.08 },
  mortar: { gain: 0.3, gap: 0.12, most: 3, rank: 4, loose: 0.07 },
  boom: { gain: 0.6, gap: 0.11, most: 5, rank: 5, loose: 0.12 },
  lost: { gain: 0.62, gap: 0.14, most: 3, rank: 6, loose: 0.12 },
  lostBig: { gain: 0.8, gap: 0.4, most: 2, rank: 8, loose: 0.06 },
  die: { gain: 0.22, gap: 0.075, most: 5, rank: 1, loose: 0.14 },
  breaker: { gain: 0.7, gap: 0.4, most: 2, rank: 7, loose: 0.05 },
  thunder: { gain: 0.55, gap: 3, most: 2, rank: 6, loose: 0.1 },
  heart: { gain: 0.8, gap: 3, most: 1, rank: 9, loose: 0 },
  horn: { gain: 0.5, gap: 4, most: 1, rank: 9, loose: 0 },
  held: { gain: 0.5, gap: 4, most: 1, rank: 9, loose: 0 },
  victory: { gain: 0.62, gap: 8, most: 1, rank: 10, loose: 0 },
  defeat: { gain: 0.6, gap: 8, most: 1, rank: 10, loose: 0 },
} satisfies Partial<Record<Name, Rule>>;
type Shot = keyof typeof RULES;

/** Sounds that sim events can cause, in the order used by the tallies below. */
const HEARD = ['gun', 'arc', 'mortar', 'boom', 'lost', 'lostBig', 'die', 'breaker'] as const satisfies readonly Shot[];
const BREED_PITCH = [1, 1.12, 0.76, 1.28, 0.6, 0.88, 1.5, 0.95, 1.18, 0.55];
const BEDS = ['wind', 'rain', 'city', 'night', 'growl', 'chitter'] as const satisfies readonly Name[];
type Bed = (typeof BEDS)[number];

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Glides one setting towards a goal, and leaves it alone when nothing has changed. */
class Knob {
  private goal = -1;
  constructor(private p: AudioParam, private c: BaseAudioContext, start: number) { p.value = start; }
  to(v: number, slow: number) {
    if (Math.abs(v - this.goal) <= 0.004 * Math.max(0.05, Math.abs(this.goal))) return;
    this.goal = v;
    this.p.setTargetAtTime(v, this.c.currentTime, slow);
  }
}

interface Voice { src: AudioBufferSourceNode | null; gain: GainNode; pan: StereoPannerNode; dull: BiquadFilterNode | null; name: Name; ends: number; rank: number; rest: (e: Event) => void }

/** A fixed set of voices. When all are busy the least important one gives way, or the new sound is dropped. */
class Choir {
  private voices: Voice[] = [];
  constructor(private c: BaseAudioContext, size: number, private out: AudioNode, dulls: boolean) {
    for (let i = 0; i < size; i++) {
      const gain = c.createGain(), pan = c.createStereoPanner(), dull = dulls ? c.createBiquadFilter() : null;
      gain.gain.value = 0;
      if (dull) { dull.Q.value = 0.3; dull.connect(gain); }
      gain.connect(pan);
      // A voice is only plugged in while it sounds, because idle ones still cost the phone work.
      const v: Voice = { src: null, gain, pan, dull, name: 'tap', ends: 0, rank: 0, rest: (e) => { (e.target as AudioNode).disconnect(); if (e.target === v.src) { v.src = null; pan.disconnect(); } } };
      this.voices.push(v);
    }
  }
  /** How many are sounding, or only those of one name. */
  busy(name?: Name): number {
    let n = 0;
    for (const v of this.voices) if (v.ends > this.c.currentTime && (!name || v.name === name)) n++;
    return n;
  }
  play(name: Name, buffer: AudioBuffer, when: number, rate: number, gain: number, pan: number, cut: number, rank: number): boolean {
    const now = this.c.currentTime;
    let v = this.voices[0];
    for (const o of this.voices) {
      if (o.ends <= now) { v = o; break; }
      if (o.rank < v.rank || (o.rank === v.rank && o.ends < v.ends)) v = o;
    }
    let at = Math.max(when, now);
    const g = v.gain.gain;
    if (v.ends > now) {
      if (v.rank > rank) return false;
      // A quick fade, since cutting a sound dead makes a click.
      g.cancelScheduledValues(now);
      g.setTargetAtTime(0, now, 0.006);
      at = Math.max(at, now + 0.03);
      v.src?.stop(at);
    }
    const src = this.c.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    g.setValueAtTime(gain, at);
    v.pan.pan.setValueAtTime(pan, at);
    if (v.dull) v.dull.frequency.setValueAtTime(cut, at);
    src.connect(v.dull ?? v.gain);
    src.onended = v.rest;
    if (!v.src) v.pan.connect(this.out);
    src.start(at);
    v.src = src;
    v.name = name;
    v.rank = rank;
    v.ends = at + buffer.duration / rate;
    return true;
  }
}

/** A bed: a long recording that goes round and round, unplugged while it cannot be heard. */
class Loop {
  private level: Knob;
  private tone: Knob;
  private side: Knob | null = null;
  private dull: BiquadFilterNode;
  private end: AudioNode;
  private plugged = false;
  private idle = 0;
  constructor(private c: BaseAudioContext, private out: AudioNode, sides: boolean) {
    const g = c.createGain(), pan = sides ? c.createStereoPanner() : null;
    this.dull = c.createBiquadFilter();
    this.dull.Q.value = 0.3;
    this.dull.connect(g);
    if (pan) g.connect(pan);
    this.end = pan ?? g;
    this.level = new Knob(g.gain, c, 0);
    this.tone = new Knob(this.dull.frequency, c, 1500);
    if (pan) this.side = new Knob(pan.pan, c, 0);
  }
  start(b: AudioBuffer) {
    const src = this.c.createBufferSource();
    src.buffer = b;
    src.loop = true;
    src.connect(this.dull);
    src.start(0, Math.random() * b.duration);
  }
  /** `dt` is the time since the last call. */
  set(dt: number, level: number, tone: number, slow: number, side = 0) {
    const on = level > 0.003;
    this.level.to(on ? level : 0, slow);
    this.idle = on ? 0 : this.idle + dt;
    if (on !== this.plugged && (on || this.idle > slow * 7)) {
      this.plugged = on;
      if (on) this.end.connect(this.out); else this.end.disconnect();
    }
    if (!on) return;
    this.tone.to(tone, slow);
    this.side?.to(side, slow);
  }
}

/** Everything that needs a running audio context, built on the first touch. */
class Desk {
  /** Battle and beds, which go quiet when paused. */
  world: Knob;
  /** Buttons and signals, which do not. */
  front: Knob;
  music: Knob;
  calm: Knob;
  siege: Knob;
  battle: Choir;
  signals: Choir;
  calmBand: Choir;
  siegeBand: Choir;
  beds = {} as Record<Bed, Loop>;
  score: Score;
  takes: Partial<Record<Name, AudioBuffer[]>> = {};
  /** Settles once every recording has been made. */
  ready: Promise<void>;

  constructor(public c: AudioContext) {
    const gain = (v: number, out: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(out); return g; };

    // Last in line: a curve that is straight for quiet sounds and can never pass 0.94.
    const clip = c.createWaveShaper(), curve = new Float32Array(2049);
    for (let i = 0; i < 2049; i++) {
      const x = ((i - 1024) / 1024) * 2, a = Math.abs(x);
      curve[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.34 * Math.tanh((a - 0.6) / 0.34));
    }
    clip.curve = curve;
    clip.connect(c.destination);
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -15;
    limit.knee.value = 9;
    limit.ratio.value = 14;
    limit.attack.value = 0.003;
    limit.release.value = 0.22;
    limit.connect(gain(0.5, clip));
    const low = c.createBiquadFilter();
    low.type = 'highpass';
    low.frequency.value = 34;
    low.connect(limit);

    const world = gain(0, low), front = gain(0, low), music = gain(0, low);
    const calm = gain(0, music), siege = gain(0, music);
    this.world = new Knob(world.gain, c, 0);
    this.front = new Knob(front.gain, c, 0);
    this.music = new Knob(music.gain, c, 0);
    this.calm = new Knob(calm.gain, c, 0);
    this.siege = new Knob(siege.gain, c, 0);
    this.battle = new Choir(c, 22, world, true);
    this.signals = new Choir(c, 5, front, false);
    this.calmBand = new Choir(c, 16, calm, false);
    this.siegeBand = new Choir(c, 20, siege, false);

    for (const b of BEDS) {
      this.beds[b] = new Loop(c, world, b === 'growl' || b === 'chitter');
    }
    this.score = new Score((name, take, midi, root, when, g, pan, atSiege) => {
      const b = this.takes[name];
      if (b) (atSiege ? this.siegeBand : this.calmBand).play(name, b[take % b.length], when, hz(midi) / hz(root), g, pan, 0, 1);
    });
    this.ready = this.make();
  }

  /** The recipes are listed with the soonest needed first, and made one at a time so the game keeps the processor. */
  private async make() {
    for (const name of Object.keys(RECIPES) as Name[]) {
      const r: Recipe = RECIPES[name], list: AudioBuffer[] = [];
      for (let i = 0; i < (r.takes ?? 1); i++) {
        try { list.push(await record(name, i)); } catch { /* This one sound stays silent. */ }
      }
      if (!list.length) continue;
      this.takes[name] = list;
      this.beds[name as Bed]?.start(list[0]);
    }
  }
}

/** All the sound in the game. Every method is safe to call at any time, and does nothing where sound cannot play. */
export class Sound {
  private desk: Desk | null = null;
  private broken = false;
  private running = false;
  private hasSound = true;
  private hasMusic = true;
  private last: Partial<Record<Shot, number>> = {};
  private eye = { x: 0, z: 0, span: 26, yaw: 0 };
  private was: { attacking: boolean; won: boolean; over: boolean; hearts: number } | null = null;
  private flash = 0;
  private slow = 0;
  private scan = 0;
  private silent = 0;
  private hush = 0;
  private lost = 0;
  private near = 0;
  private side = 0;
  private danger = 0;
  private mood = 0;
  // Filled in by place(), so that placing a sound makes no garbage.
  private g = 0;
  private pan = 0;
  private cut = 0;
  private tally = HEARD.map(() => ({ n: 0, g: 0, pan: 0, cut: 0, pitch: 1 }));

  constructor() {
    try {
      const s = localStorage.getItem(KEY)?.split(' ');
      if (s) { this.hasSound = s[0] !== 'off'; this.hasMusic = s[1] !== 'off'; }
    } catch { /* Storage is off, so both start on. */ }
    // On a touch screen the browser counts lifting the finger as the gesture, not putting it down.
    for (const e of ['pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(e, () => this.unlock(), { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.desk?.c.suspend().catch(() => {});
      else if (this.desk && !this.broken && (this.hasSound || this.hasMusic)) void this.desk.c.resume().catch(() => {});
    });
  }

  get sound() { return this.hasSound; }
  set sound(on: boolean) { this.hasSound = on; this.keep(); }
  get music() { return this.hasMusic; }
  set music(on: boolean) { this.hasMusic = on; this.keep(); }

  private keep() {
    try { localStorage.setItem(KEY, `${this.hasSound ? 'on' : 'off'} ${this.hasMusic ? 'on' : 'off'}`); } catch { /* It lasts until the page closes. */ }
    this.slow = 9;
    this.unlock();
  }

  /** Starts or restarts sound. Browsers only allow this from a tap or key press, which the class listens for itself. */
  unlock() {
    if (this.broken || this.running || document.hidden || !(this.hasSound || this.hasMusic)) return;
    if (!this.desk && navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    try {
      if (!this.desk) {
        const c = new AudioContext({ latencyHint: 'balanced' });
        c.onstatechange = () => { this.running = c.state === 'running'; };
        this.desk = new Desk(c);
      }
      void this.desk.c.resume().catch(() => {});
    } catch {
      this.broken = true;
    }
  }

  /** Sound is never worth stopping the game for, so if anything goes wrong it switches itself off. */
  private safely(f: () => void) {
    if (this.broken) return;
    try {
      f();
    } catch (e) {
      console.warn('Sound has stopped', e);
      this.broken = true;
      this.running = false;
      void this.desk?.c.close().catch(() => {});
      this.desk = null;
    }
  }

  /** Call when a different town is loaded, so the change is not mistaken for a siege ending. */
  reset() {
    this.was = null;
    this.near = this.danger = 0;
  }

  /** A button or a building action. Give a position for things that happen on the map. */
  ui(kind: Cue, x?: number, z?: number) {
    if (x === undefined || z === undefined) { this.shot(kind, 1, 0, 0, 1, 0, true); return; }
    this.place(x, z);
    // The player did this, so it is never lost in the distance.
    this.shot(kind, Math.max(0.55, this.g), this.pan * 0.7, 0, 1, 0, true);
  }

  /** Plays what just happened. Hundreds of events cost one pass and at most one sound of each sort. */
  events(list: readonly SimEvent[]) { this.safely(() => this.hear(list)); }
  private hear(list: readonly SimEvent[]) {
    if (!this.running || !this.hasSound || !list.length) return;
    for (const t of this.tally) t.n = t.g = 0;
    for (const e of list) {
      if (e.k === 'goal') { this.ui('improve'); continue; }
      if (e.k === 'focus') { this.ui('flare', e.x, e.z); continue; }
      const i = e.k === 'shot' ? 0 : e.k === 'arc' ? 1 : e.k === 'shell' ? 2 : e.k === 'boom' ? 3 : e.k === 'rifle' ? 0
        : e.k === 'lost' ? (e.size > 1 ? 5 : 4) : e.k === 'die' ? (e.breed === Breed.Breaker || e.breed === Breed.Carrier ? 7 : 6) : -1;
      if (i < 0) continue;
      if (e.k === 'arc') this.place(e.pts[0], e.pts[1]);
      else if ('x' in e) this.place(e.x, e.z);
      const t = this.tally[i];
      t.n++;
      if (this.g <= t.g) continue;
      t.g = this.g;
      t.pan = this.pan;
      t.cut = this.cut;
      t.pitch = e.k === 'die' && i === 6 ? BREED_PITCH[e.breed] ?? 1 : e.k === 'lost' && (e.kind === 'wall' || e.kind === 'gate') ? 1.25 : 1;
    }
    for (let i = 0; i < HEARD.length; i++) {
      const t = this.tally[i];
      // Several at once are a little louder, and a small delay keeps frames from being heard as a beat.
      if (t.g > 0.02) this.shot(HEARD[i], t.g * Math.min(1.5, 1 + Math.log2(t.n) * 0.12), t.pan, t.cut, t.pitch, Math.random() * 0.035, false);
    }
  }

  /** Works out how something at a spot on the map should sound from here. */
  private place(x: number, z: number) {
    const { eye } = this, dx = x - eye.x, dz = z - eye.z, reach = eye.span * 0.5 + 4, far = Math.hypot(dx, dz) / reach;
    this.g = far > 5 ? 0 : Math.min(1, (26 / (eye.span + 14)) ** 0.75) / (1 + far * far);
    this.pan = clamp((dx * Math.cos(eye.yaw) - dz * Math.sin(eye.yaw)) / reach, -1, 1) * 0.75;
    this.cut = Math.max(650, 11000 / (1 + far * 1.6 + eye.span / 45));
  }

  private shot(name: Shot, gain: number, pan: number, cut: number, pitch: number, delay: number, front: boolean) {
    const d = this.desk, list = d?.takes[name];
    if (!d || !list || !this.running || !this.hasSound) return;
    const rule: Rule = RULES[name], now = d.c.currentTime, choir = front ? d.signals : d.battle;
    if (now - (this.last[name] ?? -99) < rule.gap || choir.busy(name) >= rule.most) return;
    const rate = pitch * (1 + (Math.random() * 2 - 1) * rule.loose);
    if (choir.play(name, list[Math.floor(Math.random() * list.length)], now + delay, rate, rule.gain * gain, pan, cut, rule.rank)) this.last[name] = now;
  }

  frame(s: Scene) { this.safely(() => this.step(s)); }
  private step(s: Scene) {
    const { eye } = this, d = this.desk;
    eye.x = s.x; eye.z = s.z; eye.span = s.span; eye.yaw = s.yaw;
    this.signals(s);
    if (!d) return;
    if (!this.running) {
      // A call or another app can stop the sound while the game stays on screen. Ask for it back now and then.
      this.lost += s.dt;
      if (this.lost > 2) { this.lost = 0; this.unlock(); }
      return;
    }
    this.lost = 0;
    this.hush = Math.max(0, this.hush - s.dt);
    this.mood += clamp((s.attacking ? 1 : 0) - this.mood, -s.dt / 5, s.dt / 2.5);
    this.danger += (clamp(s.danger, 0, 1) - this.danger) * Math.min(1, s.dt * 0.7);
    if (this.hasMusic && !s.over) {
      d.score.peace = s.won;
      d.score.run(d.c.currentTime, 1 - this.mood, this.mood, this.danger);
    }
    this.scan += s.dt;
    if (this.scan > 0.25) { this.scan = 0; this.listenForHorde(s); }
    this.slow += s.dt;
    if (this.slow > 0.1) { this.mix(d, s, this.slow); this.slow = 0; }
  }

  /** The things worth a signal are changes of state, so they are noticed here and need no events. */
  private signals(s: Scene) {
    const w = this.was;
    if (!w) this.was = { attacking: s.attacking, won: s.won, over: s.over, hearts: s.hearts };
    else {
      const burst = s.hearts === w.hearts - 1;
      if (burst) this.signal('heart', 0, 3);
      if (s.won && !w.won) this.signal('victory', burst ? 3.2 : 0.3, 14);
      else if (s.over && !w.over) this.signal('defeat', 0.5, 12);
      else if (s.attacking && !w.attacking) this.signal('horn', burst ? 3 : 0, burst ? 8 : 5);
      else if (!s.attacking && w.attacking && !s.over) this.signal('held', 0.4, 5);
      w.attacking = s.attacking; w.won = s.won; w.over = s.over; w.hearts = s.hearts;
    }
    if (s.flash > 0.6 && this.flash < 0.4) {
      const away = Math.random();
      this.shot('thunder', 1 - away * 0.5, Math.random() - 0.5, 4500 - away * 3700, 1, 0.35 + away * 2.2, false);
    }
    this.flash = s.flash;
  }
  /** Music steps back for a few seconds so the signal has the stage. */
  private signal(name: Shot, delay: number, hush: number) {
    this.shot(name, 1, 0, 0, 1, delay, true);
    if (this.hasSound) this.hush = Math.max(this.hush, hush);
  }

  /** Looks at a few hundred creatures at most, however many there are. */
  private listenForHorde(s: Scene) {
    const { count, cx, cz } = s.horde, step = Math.max(1, Math.ceil(count / 400)), reach = s.span * 0.55 + 6;
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    let sum = 0, side = 0;
    for (let i = 0; i < count; i += step) {
      const dx = cx[i] - s.x, dz = cz[i] - s.z, k = 1 / (1 + ((dx * dx + dz * dz) / (reach * reach)) * 1.6);
      sum += k * k;
      side += k * k * clamp((dx * c - dz * n) / reach, -1, 1);
    }
    this.near = sum * step;
    this.side = sum ? side / sum : 0;
  }

  /** Sets the slow levels, ten times a second. */
  private mix(d: Desk, s: Scene, dt: number) {
    // With both switches off, let the last sound fade, then give the audio hardware back.
    this.silent = this.hasSound || this.hasMusic ? 0 : this.silent + dt;
    if (this.silent > 0.8) { this.silent = 0; void d.c.suspend().catch(() => {}); return; }
    const quick = 0.12;
    d.world.to(this.hasSound ? (s.paused ? 0.32 : 1) : 0, s.paused ? 0.25 : quick);
    d.front.to(this.hasSound ? 1 : 0, 0.05);
    d.music.to(this.hasMusic && !s.over ? (s.paused ? 0.55 : 1) * (this.hush > 0 ? 0.4 : 1) : 0, s.over ? 1 : this.hasMusic ? 0.5 : 0.1);
    d.calm.to(Math.cos((this.mood * Math.PI) / 2) * 0.27, 0.3);
    d.siege.to(Math.sin((this.mood * Math.PI) / 2) * (0.52 + this.danger * 0.1), 0.3);

    const close = clamp(1.25 - s.span / 75, 0, 1), high = clamp((s.span - 20) / 120, 0, 1), day = 1 - s.night, fight = s.attacking ? 1 : 0;
    const life = 1 - Math.exp(-s.people / 500), crowd = 1 - Math.exp(-this.near / 260), zoom = Math.min(1, (26 / (s.span + 14)) ** 0.5);
    const { wind, rain, city, night, growl, chitter } = d.beds;
    wind.set(dt, 0.09 + high * 0.1 + s.rain * 0.06, 700 + high * 900 + s.rain * 500, 1);
    rain.set(dt, s.rain * (0.08 + close * 0.09), 1500 + close * 3000, 0.8);
    city.set(dt, s.over ? 0 : life * (0.05 + close * 0.17) * (0.3 + day * 0.7) * (1 - fight * 0.7), 500 + close * 2200, 1);
    night.set(dt, s.night * (1 - s.rain) * (1 - fight * 0.85) * (0.04 + close * 0.11), 4000, 1.5);
    growl.set(dt, crowd * zoom * 0.42, 260 + crowd * 1900 * zoom, 0.7, this.side * 0.5);
    chitter.set(dt, crowd * crowd * zoom * close * 0.13, 1200 + crowd * 2200, 0.7, this.side * 0.6);
  }
}
