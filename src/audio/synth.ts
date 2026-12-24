/**
 * Recipes for every sound. Each one is worked out once, off the main thread, into a short recording.
 * Playing a recording is far cheaper than running oscillators during a battle.
 */

/** Recordings stop at 12 kHz, which keeps them dark, small and quick to make. */
const RATE = 24000;

let hiss: AudioBuffer | null = null;
/** Four seconds of white noise shared by every recipe. */
function noise(): AudioBuffer {
  if (hiss) return hiss;
  hiss = new AudioBuffer({ length: RATE * 4, numberOfChannels: 1, sampleRate: RATE });
  const d = hiss.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return hiss;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** `t` start, `a` seconds to rise, `h` seconds held, `d` seconds to fade by 60 dB, `g` loudness. */
interface Env { t?: number; a?: number; h?: number; d: number; g: number }
interface Tone extends Env { f: number; to?: number; type?: OscillatorType; out?: AudioNode; bend?: number }
interface Hiss extends Env { f: number; to?: number; q?: number; type?: BiquadFilterType; out?: AudioNode }

/** One sound being made. */
class Bench {
  constructor(public c: OfflineAudioContext, public out: AudioNode, public v: number) {}

  private shape(e: Env): [GainNode, number, number] {
    const g = this.c.createGain(), t = e.t ?? 0, a = e.a ?? 0.002, up = t + a, hold = up + (e.h ?? 0), end = hold + e.d;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(e.g, up);
    g.gain.setValueAtTime(e.g, hold);
    g.gain.exponentialRampToValueAtTime(e.g * 0.001, end);
    return [g, t, end];
  }
  tone(e: Tone) {
    const [g, t, end] = this.shape(e), o = this.c.createOscillator();
    o.type = e.type ?? 'sine';
    o.frequency.setValueAtTime(e.f, t);
    if (e.to) o.frequency.exponentialRampToValueAtTime(e.to, e.bend ? t + e.bend : end);
    o.connect(g).connect(e.out ?? this.out);
    o.start(t);
    o.stop(end);
  }
  hiss(e: Hiss) {
    const [g, t, end] = this.shape(e), s = this.c.createBufferSource(), f = this.filter(e.type ?? 'bandpass', e.f, e.q ?? 0.8);
    s.buffer = noise();
    s.loop = true;
    f.frequency.setValueAtTime(e.f, t);
    if (e.to) f.frequency.exponentialRampToValueAtTime(e.to, end);
    s.connect(f).connect(g).connect(e.out ?? this.out);
    s.start(t, Math.random() * 3.9);
    s.stop(end);
  }
  filter(type: BiquadFilterType, f: number, q = 0.7, out?: AudioNode): BiquadFilterNode {
    const n = this.c.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    if (out) n.connect(out);
    return n;
  }
  gain(g: number, out: AudioNode = this.out): GainNode {
    const n = this.c.createGain();
    n.gain.value = g;
    n.connect(out);
    return n;
  }
  /** Warm overdrive. It adds the overtones that let a phone speaker suggest bass it cannot play. */
  drive(k: number, out: AudioNode = this.out): AudioNode {
    const n = this.c.createWaveShaper(), c = new Float32Array(513);
    for (let i = 0; i < 513; i++) c[i] = Math.tanh((i / 256 - 1) * k) / Math.tanh(k);
    n.curve = c;
    n.connect(out);
    return n;
  }
  /** Lets a value drift about between two limits, ending where it began so that loops join up. */
  wander(p: AudioParam, lo: number, hi: number, every: number, len: number) {
    const n = Math.max(3, Math.round(len / every)), first = rnd(lo, hi);
    p.setValueAtTime(first, 0);
    for (let i = 1; i <= n; i++) p.linearRampToValueAtTime(i === n ? first : rnd(lo, hi), (i / n) * len);
  }
  /** Many short ticks from only a few noise sources. One source each would take seconds to work out. */
  ticks(list: { t: number; f: number; d: number; g: number }[], q: number, out: AudioNode = this.out) {
    list.sort((a, b) => a.t - b.t);
    const lanes = 5;
    for (let l = 0; l < lanes; l++) {
      const s = this.c.createBufferSource(), v = this.gain(0, out), f = this.filter('bandpass', 1000, q, v);
      s.buffer = noise();
      s.loop = true;
      s.connect(f);
      for (let i = l, free = 0; i < list.length; i += lanes) {
        const { t, f: hzs, d, g } = list[i];
        if (t < free) continue;
        f.frequency.setValueAtTime(hzs, t);
        v.gain.setValueAtTime(0, t);
        v.gain.linearRampToValueAtTime(g, t + 0.002);
        v.gain.exponentialRampToValueAtTime(g * 0.001, t + 0.002 + d);
        free = t + 0.003 + d;
      }
      s.start(0, l * 0.7);
    }
  }
  /** Loose rubble: many tiny knocks that thin out. */
  rubble(n: number, t: number, len: number, lo: number, hi: number, g: number) {
    for (let i = 0; i < n; i++) {
      const k = Math.pow(Math.random(), 1.6);
      this.hiss({ t: t + k * len, d: rnd(0.04, 0.13), f: rnd(lo, hi), q: rnd(2, 6), g: g * (1 - k * 0.75) * rnd(0.4, 1) });
    }
  }
}

export interface Recipe { len: number; make: (b: Bench) => void; takes?: number; loop?: boolean; /** How much of the valley's echo is recorded with it. */ wet?: number }

/** A bowed or blown chord made of slightly detuned saws. */
function choir(b: Bench, notes: number[], e: Env, bright: number, dull: number) {
  const f = b.filter('lowpass', dull, 0.6, b.drive(1.4)), t = e.t ?? 0, up = t + (e.a ?? 0.1);
  f.frequency.setValueAtTime(dull, t);
  f.frequency.exponentialRampToValueAtTime(bright, up + 0.1);
  f.frequency.exponentialRampToValueAtTime(dull, up + (e.h ?? 0) + e.d * 0.8);
  for (const n of notes) for (const cents of [-7, 0, 6]) b.tone({ ...e, type: 'sawtooth', f: hz(n) * 2 ** (cents / 1200), g: e.g / notes.length / 1.6, out: f });
}
export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

const drum = (b: Bench, t: number, g: number, f = 86) => {
  const o = b.drive(2.2);
  b.tone({ t, f: f * 2.1, to: f, bend: 0.07, d: 0.85, g: g * 0.65, out: o });
  b.tone({ t, f: f * 4.6, to: f * 3.1, bend: 0.05, d: 0.36, g: g * 0.75, out: o });
  b.hiss({ t, f: 750, to: 380, d: 0.24, g: g * 2.6, out: o });
};

const crash = (b: Bench, big: boolean) => {
  const o = b.drive(1.8), n = big ? 1 : 0.45;
  b.tone({ f: big ? 105 : 150, to: big ? 42 : 66, d: big ? 1.2 : 0.5, g: 0.65, out: o });
  b.hiss({ f: big ? 1000 : 1300, to: 240, d: big ? 1.9 : 0.9, g: 1.9, q: 0.5, out: o });
  b.rubble(big ? 60 : 26, 0.06, 2.3 * n, 320, 1700, 2.4);
  if (!big) return;
  // Steel giving way, then the roof coming down after it.
  for (const f of [173, 238, 319]) b.tone({ t: 0.22, a: 0.12, f: f * rnd(0.96, 1.04), to: f * 0.62, d: 1.1, g: 0.1, type: 'sawtooth', out: b.filter('bandpass', f * 2, 3, o) });
  b.tone({ t: 0.75, f: 84, to: 36, d: 0.9, g: 0.7, out: o });
  b.hiss({ t: 0.72, f: 700, to: 200, d: 1.4, g: 1.3, q: 0.6, out: o });
};

export const RECIPES = {
  // -------------------------------------------------------------- buttons and building
  tap: { len: 0.12, make: (b) => {
    b.tone({ f: 560, to: 390, d: 0.07, g: 0.7 });
    b.hiss({ f: 1500, d: 0.02, g: 0.5 });
  } },
  deny: { len: 0.35, make: (b) => {
    for (const t of [0, 0.11]) { b.tone({ t, f: 330, to: 262, d: 0.13, g: 0.8, type: 'triangle' }); b.hiss({ t, f: 500, d: 0.04, g: 0.4 }); }
  } },
  place: { len: 0.5, takes: 3, make: (b) => {
    const f = [205, 188, 224][b.v];
    b.tone({ f: f * 1.5, to: f * 0.7, d: 0.16, g: 0.6, bend: 0.05 });
    b.tone({ f: f * 2.76, d: 0.11, g: 0.6 });
    b.hiss({ f: 1100, to: 420, d: 0.1, g: 1.6 });
    b.rubble(6, 0.05, 0.25, 500, 1600, 0.4);
  } },
  clear: { len: 0.8, takes: 2, make: (b) => {
    b.hiss({ a: 0.05, f: 1300, to: 380, d: 0.5, g: 0.8, q: 1.4 });
    b.tone({ t: 0.03, f: 150, to: 75, d: 0.25, g: 0.6 });
    b.rubble(20, 0.02, 0.55, 380, 1800, 1);
  } },
  improve: { len: 1.8, wet: 0.25, make: (b) => {
    b.hiss({ f: 900, to: 420, d: 0.09, g: 0.8 });
    b.tone({ f: 220, to: 110, d: 0.18, g: 0.7, bend: 0.05 });
    [62, 69, 74].forEach((n, i) => { b.tone({ t: 0.09 + i * 0.09, a: 0.006, f: hz(n), d: 1.3, g: 0.3 }); b.tone({ t: 0.09 + i * 0.09, f: hz(n) * 2.01, d: 0.5, g: 0.07 }); });
  } },

  // -------------------------------------------------------------- weapons
  gun: { len: 0.42, takes: 4, make: (b) => {
    const o = b.drive(2.4), k = 1 + (b.v - 1.5) * 0.06;
    b.hiss({ a: 0.001, f: 1900 * k, to: 480, d: 0.09, g: 1.6, q: 0.6, out: o });
    b.tone({ a: 0.001, f: 330 * k, to: 105, d: 0.12, g: 0.6, bend: 0.06, type: 'triangle', out: o });
    b.hiss({ t: 0.012, f: 800, to: 330, d: 0.33, g: 0.45, out: o });
  } },
  arc: { len: 0.7, takes: 3, make: (b) => {
    const o = b.filter('lowpass', 3200, 0.5, b.drive(1.8));
    // Uneven bursts read as electricity; an even buzz reads as an insect.
    for (let t = 0; t < 0.3; t += rnd(0.012, 0.04)) b.hiss({ t, a: 0.001, f: rnd(900, 2500), q: 1.8, d: rnd(0.015, 0.05), g: rnd(0.7, 2) * (1 - t * 2.2), out: o });
    for (const f of [98, 196.5, 294]) b.tone({ f: f * rnd(0.98, 1.02), d: 0.42, g: 0.3, type: 'sawtooth', out: o });
    b.tone({ f: 190, to: 60, d: 0.2, g: 0.35, out: o });
    b.hiss({ t: 0.05, f: 700, to: 350, d: 0.5, g: 0.4, out: o });
  } },
  mortar: { len: 0.9, wet: 0.3, takes: 2, make: (b) => {
    const o = b.drive(2);
    b.tone({ f: 215 + b.v * 14, to: 62, d: 0.38, g: 0.8, bend: 0.13, out: o });
    b.hiss({ f: 410, to: 300, d: 0.3, g: 3, q: 4, out: o });
    b.hiss({ f: 1300, to: 260, d: 0.13, g: 0.6, type: 'lowpass', out: o });
    b.hiss({ t: 0.05, a: 0.05, f: 520, to: 1000, d: 0.6, g: 0.3, out: o });
  } },
  boom: { len: 2, wet: 0.45, takes: 3, make: (b) => {
    const o = b.drive(2.6);
    b.tone({ f: 150 + b.v * 12, to: 44, d: 0.8, g: 0.8, bend: 0.28, out: o });
    b.hiss({ a: 0.001, f: 1500, to: 300, d: 0.7, g: 2, q: 0.5, out: o });
    b.hiss({ t: 0.06, f: 480, to: 190, d: 1.8, g: 1, q: 0.6, out: o });
    b.rubble(16, 0.15, 0.9, 500, 2100, 0.7);
  } },
  lost: { len: 1.5, wet: 0.35, takes: 2, make: (b) => crash(b, false) },
  lostBig: { len: 3.4, wet: 0.45, takes: 2, make: (b) => crash(b, true) },

  // -------------------------------------------------------------- the hive
  die: { len: 0.45, takes: 5, make: (b) => {
    const f = [150, 118, 176, 134, 98][b.v], mouth = b.filter('bandpass', f * 5, 1.6, b.drive(2));
    b.tone({ a: 0.008, f: f * 1.35, to: f * 0.5, d: 0.26, g: 1, type: 'sawtooth', out: mouth });
    b.hiss({ f: 1500, to: 330, d: 0.13, g: 0.9, q: 2.4 });
    b.hiss({ t: rnd(0.05, 0.08), f: 620, to: 1250, d: 0.09, g: 0.5, q: 5 });
  } },
  breaker: { len: 3, wet: 0.45, takes: 2, make: (b) => {
    const o = b.drive(3), throat = b.filter('bandpass', 420, 1.2, o);
    throat.frequency.linearRampToValueAtTime(820, 0.35);
    throat.frequency.exponentialRampToValueAtTime(230, 1.7);
    for (const f of [71, 74.5, 107]) b.tone({ a: 0.09, h: 0.35, f, to: f * 0.45, d: 1.6, g: 0.75, type: 'sawtooth', out: throat });
    b.hiss({ a: 0.1, h: 0.2, f: 750, to: 240, d: 1.3, g: 0.6, q: 1.2, out: o });
    b.tone({ t: 0.95, f: 120, to: 36, d: 1.1, g: 1, bend: 0.2, out: o });
    b.hiss({ t: 0.95, f: 1100, to: 130, d: 0.9, g: 0.7, type: 'lowpass', out: o });
  } },
  heart: { len: 5.2, wet: 0.5, make: (b) => {
    const o = b.drive(2.6);
    for (const [t, g] of [[0, 0.7], [0.26, 0.5]]) b.tone({ t, f: 130, to: 52, d: 0.32, g, bend: 0.08, out: o });
    // It bursts, screams from low in the throat, then drains away.
    b.hiss({ t: 0.7, f: 2200, to: 160, d: 1.5, g: 1.2, type: 'lowpass', out: o });
    b.tone({ t: 0.7, f: 165, to: 31, d: 2.2, g: 1.1, bend: 0.7, out: o });
    const throat = b.filter('bandpass', 700, 1.4, o);
    throat.frequency.setValueAtTime(500, 0.8);
    throat.frequency.linearRampToValueAtTime(1150, 1.25);
    throat.frequency.exponentialRampToValueAtTime(260, 3.6);
    for (const f of [139, 147, 208]) b.tone({ t: 0.8, a: 0.3, h: 0.3, f, to: f * 0.36, d: 3, g: 0.55, type: 'sawtooth', out: throat });
    for (let i = 0; i < 26; i++) b.hiss({ t: 0.9 + rnd(0, 2.4), f: rnd(300, 700), to: rnd(700, 1400), q: 6, d: 0.12, g: rnd(0.15, 0.5) });
  } },

  // -------------------------------------------------------------- signals
  horn: { len: 7, wet: 0.6, make: (b) => {
    const o = b.drive(2), f = b.filter('lowpass', 240, 1.1, o);
    // Two calls, the second held, like a horn sounded from a wall.
    for (const [t, h, n] of [[0, 0.75, 38], [1.45, 2.3, 38]] as const) {
      f.frequency.setValueAtTime(240, t);
      f.frequency.linearRampToValueAtTime(1300, t + 0.45);
      f.frequency.setValueAtTime(1300, t + h);
      f.frequency.exponentialRampToValueAtTime(240, t + h + 1);
      for (const [step, g] of [[0, 0.26], [7, 0.3], [12, 0.34], [12.09, 0.26], [19, 0.16], [-0.08, 0.2]]) b.tone({ t, a: 0.16, h, d: 1.9, f: hz(n + step) * 0.94, to: hz(n + step), bend: 0.2, g: g * 0.6, type: 'sawtooth', out: f });
      b.hiss({ t, a: 0.1, h, f: 600, q: 0.8, d: 0.8, g: 0.05 });
    }
  } },
  held: { len: 5.5, wet: 0.5, make: (b) => {
    // The siege is broken: relief rather than triumph.
    drum(b, 0, 0.55, 74);
    choir(b, [50, 57, 62, 65], { a: 0.25, h: 0.5, d: 1.6, g: 0.6 }, 1100, 300);
    choir(b, [46, 58, 62, 65], { t: 0.95, a: 0.2, h: 0.4, d: 1.6, g: 0.55 }, 1200, 300);
    choir(b, [50, 57, 62, 66, 69], { t: 1.9, a: 0.35, h: 0.9, d: 2.2, g: 0.75 }, 1500, 300);
  } },
  victory: { len: 13, wet: 0.5, make: (b) => {
    const at = [0, 1.7, 3.4, 5.1], chords = [[46, 53, 58, 62, 65], [48, 55, 60, 64, 67], [45, 57, 61, 64, 69], [38, 50, 57, 62, 66, 69, 74]];
    chords.forEach((c, i) => {
      drum(b, at[i], 0.5, 70);
      const last = i === 3;
      choir(b, c, { t: at[i], a: 0.3, h: last ? 2.6 : 1, d: last ? 4.6 : 1.4, g: last ? 0.95 : 0.7 }, last ? 2000 : 1400, 320);
    });
    drum(b, 4.55, 0.3, 70);
    drum(b, 4.82, 0.4, 70);
    [74, 78, 81, 86].forEach((n, i) => b.tone({ t: 5.6 + i * 0.42, a: 0.02, f: hz(n), d: 3.4, g: 0.06 }));
  } },
  defeat: { len: 12, wet: 0.6, make: (b) => {
    // Falling steps over a low drone, with a cracked bell.
    const o = b.drive(1.6);
    [[62, 65, 57], [60, 64, 57], [58, 62, 53], [57, 61, 52]].forEach((c, i) => choir(b, c, { t: i * 1.7, a: 0.45, h: i === 3 ? 1.6 : 0.8, d: i === 3 ? 3.6 : 1.5, g: 0.6 }, 850, 260));
    for (const f of [36.7, 73.4, 110.3, 146]) b.tone({ a: 1.2, h: 6, d: 4, f, g: 0.13, type: 'triangle', out: o });
    for (const t of [0, 3.4, 6.8]) for (const [k, g] of [[1, 0.3], [2.02, 0.17], [2.76, 0.12], [4.1, 0.05]]) b.tone({ t, f: 147 * k, d: 3.6 / Math.sqrt(k), g });
    b.tone({ t: 6.8, f: 110, to: 30, d: 3, g: 0.7, bend: 1.1, out: o });
  } },
  flare: { len: 1.9, wet: 0.4, make: (b) => {
    b.hiss({ f: 800, to: 260, d: 0.13, g: 1, type: 'lowpass' });
    b.tone({ f: 190, to: 90, d: 0.16, g: 0.7 });
    b.hiss({ t: 0.03, a: 0.3, f: 420, to: 1500, d: 0.75, g: 0.7, q: 2.2 });
    for (let i = 0; i < 30; i++) b.hiss({ t: 0.5 + i * 0.03, f: rnd(1300, 2600), q: 2, d: 0.04, g: rnd(0.05, 0.28) * (1 - i / 34) });
  } },
  thunder: { len: 7, takes: 2, make: (b) => {
    const o = b.drive(1.8), roll = b.filter('lowpass', 900, 0.5, o);
    roll.frequency.exponentialRampToValueAtTime(260, 5.5);
    if (b.v === 0) b.rubble(18, 0, 0.35, 400, 1600, 1);
    for (let i = 0, t = 0; i < 11; i++, t += rnd(0.12, 0.62)) b.hiss({ t, a: rnd(0.02, 0.16), f: rnd(200, 650), to: 150, d: rnd(0.9, 2.2), g: rnd(0.8, 2) * (1 - i / 15), q: 0.6, out: roll });
    b.tone({ a: 0.03, f: 74, to: 44, d: 2.4, g: 0.35, out: o });
  } },

  // -------------------------------------------------------------- beds, which loop
  wind: { len: 15, loop: true, make: (b) => {
    for (const [f, q, g] of [[190, 0.8, 0.9], [430, 2, 0.5], [820, 3.5, 0.16]]) {
      const v = b.gain(0), n = b.filter('bandpass', f, q, v), s = b.c.createBufferSource();
      b.wander(v.gain, g * 0.25, g, 1.9, 15);
      b.wander(n.frequency, f * 0.75, f * 1.3, 2.4, 15);
      s.buffer = noise(); s.loop = true; s.connect(n); s.start(0, rnd(0, 3.9));
    }
  } },
  rain: { len: 9, loop: true, make: (b) => {
    const lp = b.filter('lowpass', 2700, 0.4, b.filter('highpass', 350, 0.5, b.out));
    b.hiss({ f: 1100, q: 0.35, h: 9, a: 0.01, d: 1, g: 0.55, out: lp });
    b.ticks(Array.from({ length: 420 }, () => ({ t: rnd(0, 10), f: rnd(600, 2300), d: rnd(0.015, 0.05), g: rnd(0.1, 0.75) })), 4, lp);
  } },
  city: { len: 16, loop: true, make: (b) => {
    b.hiss({ f: 210, q: 0.5, h: 16, a: 0.01, d: 1, g: 0.5 });
    b.hiss({ f: 480, q: 1, h: 16, a: 0.01, d: 1, g: 0.09 });
    // Cars passing, and work going on a few streets away.
    for (let i = 0; i < 9; i++) b.hiss({ t: rnd(0, 13), a: rnd(0.7, 1.3), f: rnd(380, 620), to: rnd(240, 340), d: rnd(1.4, 2.4), g: rnd(0.12, 0.3), q: 1.3 });
    for (let i = 0; i < 4; i++) { const t = rnd(0.5, 14), f = rnd(520, 760); for (let k = 0; k < 3; k++) b.tone({ t: t + k * 0.34, f, d: 0.22, g: 0.025 }); }
  } },
  night: { len: 11, loop: true, make: (b) => {
    b.hiss({ f: 160, q: 0.6, h: 11, a: 0.01, d: 1, g: 0.22 });
    for (let i = 0; i < 8; i++) {
      const f = rnd(1750, 2350), t = rnd(0, 9.4), g = rnd(0.02, 0.07);
      for (let k = 0; k < 9; k++) b.tone({ t: t + k * 0.075, a: 0.012, f, d: 0.07, g });
    }
  } },
  growl: { len: 13, loop: true, make: (b) => {
    const o = b.drive(1.6);
    b.hiss({ f: 130, q: 0.7, h: 13, a: 0.01, d: 1, g: 0.55, out: o });
    // Hundreds of throats: overlapping low groans, no two alike.
    for (let i = 0; i < 64; i++) {
      const f = rnd(48, 125), m = b.filter('bandpass', rnd(230, 760), 2.2, o);
      b.tone({ t: rnd(0, 12), a: rnd(0.1, 0.4), h: rnd(0, 0.3), f, to: f * rnd(0.7, 1.25), d: rnd(0.4, 1.1), g: rnd(0.14, 0.42), type: 'sawtooth', out: m });
    }
  } },
  chitter: { len: 8, loop: true, make: (b) => {
    // Runs of dry clicks, a different jaw each time, over a thin rustle that holds them together.
    b.hiss({ f: 900, q: 0.8, h: 9, a: 0.01, d: 1, g: 0.09 });
    for (let l = 0; l < 3; l++) {
      const list: { t: number; f: number; d: number; g: number }[] = [];
      for (let t = rnd(0, 0.3); t < 8.8; t += rnd(0.05, 0.4)) {
        const f = rnd(550, 1700), gap = rnd(0.022, 0.05), n = 4 + Math.floor(rnd(0, 9)), g = rnd(0.15, 0.4);
        for (let k = 0; k < n; k++, t += gap) list.push({ t, f, d: 0.035, g: g * (1 - k / n / 1.5) });
      }
      b.ticks(list, 4);
    }
  } },

  // -------------------------------------------------------------- instruments, named with the note they were made at
  pad50: { len: 11, make: (b) => pad(b, 50) },
  pad62: { len: 11, make: (b) => pad(b, 62) },
  felt57: { len: 3.6, wet: 0.6, make: (b) => felt(b, 57) },
  felt69: { len: 3.2, wet: 0.6, make: (b) => felt(b, 69) },
  low38: { len: 5, make: (b) => {
    const o = b.drive(1.8);
    b.tone({ a: 0.05, h: 0.6, f: hz(38), d: 3.6, g: 0.28, type: 'triangle', out: o });
    b.tone({ a: 0.08, h: 0.4, f: hz(38), d: 3, g: 0.9, type: 'sawtooth', out: b.filter('bandpass', 420, 0.5, o) });
    b.tone({ a: 0.05, h: 0.3, f: hz(50), d: 2.6, g: 0.2, out: o });
  } },
  bow38: { len: 0.7, takes: 2, make: (b) => bow(b, 38) },
  bow50: { len: 0.6, takes: 2, make: (b) => bow(b, 50) },
  brass38: { len: 4.2, wet: 0.4, make: (b) => choir(b, [38, 45, 50], { a: 0.75, h: 0.5, d: 2.4, g: 0.8 }, 950, 180) },
  taiko: { len: 1.2, wet: 0.4, takes: 2, make: (b) => drum(b, 0, 0.8, 84 + b.v * 9) },
  rim: { len: 0.2, wet: 0.3, takes: 2, make: (b) => { b.tone({ f: 640 + b.v * 90, to: 420, d: 0.06, g: 0.5 }); b.hiss({ f: 1500, d: 0.05, g: 0.6, q: 1.5 }); } },
} satisfies Record<string, Recipe>;

export type Name = keyof typeof RECIPES;

function pad(b: Bench, n: number) {
  const f = b.filter('lowpass', 420, 0.4, b.out);
  f.frequency.linearRampToValueAtTime(980, 3.6);
  f.frequency.linearRampToValueAtTime(330, 10.5);
  for (const [cents, g] of [[-9, 0.3], [0, 0.3], [8, 0.3]]) b.tone({ a: 2.6, h: 2.8, f: hz(n) * 2 ** (cents / 1200), d: 5.4, g: g * 0.5, type: 'sawtooth', out: f });
  b.tone({ a: 2.2, h: 3, f: hz(n), d: 5.6, g: 0.2 });
  if (n < 60) for (const c of [-5, 6]) b.tone({ a: 3, h: 2.2, f: hz(n + 12) * 2 ** (c / 1200), d: 5, g: 0.09, type: 'sawtooth', out: f });
}
function felt(b: Bench, n: number) {
  const f = hz(n);
  [[1, 0.6, 3.1], [2.003, 0.2, 1.8], [3.01, 0.07, 1], [4.03, 0.03, 0.6]].forEach(([k, g, d]) => b.tone({ a: 0.007, f: f * k, d, g }));
  b.hiss({ f: 480, d: 0.07, g: 0.16 });
}
function bow(b: Bench, n: number) {
  const thin = b.filter('lowshelf', 170, 0.7, b.drive(1.6)), body = b.filter('peaking', 520, 0.7, thin), f = b.filter('lowpass', 2100, 1, body);
  thin.gain.value = -9;
  body.gain.value = 9;
  f.frequency.exponentialRampToValueAtTime(420, 0.4);
  for (const c of [-6, 5]) b.tone({ a: 0.014, h: 0.04, f: hz(n) * 2 ** (c / 1200), d: 0.42, g: 0.45, type: 'sawtooth', out: f });
  b.hiss({ f: 1300, d: 0.05, g: 0.12, out: f });
}

const JOIN = 1.2, TAIL = 1.9;

/** Works out one recording: centred on zero, with soft ends and a known loudness. */
export async function record(name: Name, take: number): Promise<AudioBuffer> {
  const r: Recipe = RECIPES[name], wide = r.loop ? 2 : 1, n = Math.floor((r.len + (r.wet ? TAIL * 0.6 : 0)) * RATE), join = r.loop ? Math.floor(JOIN * RATE) : 0;
  const c = new OfflineAudioContext(wide, n + join, RATE);
  const merge = c.createChannelMerger(wide);
  merge.connect(c.destination);
  for (let ch = 0; ch < wide; ch++) {
    const cut = c.createBiquadFilter();
    cut.type = 'highpass';
    cut.frequency.value = 45;
    // Overdrive throws up fizz that grates on a phone, so everything is softened on the way out.
    const soft = c.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 3600;
    soft.Q.value = 0.4;
    cut.connect(soft).connect(merge, 0, ch);
    if (r.wet) {
      const echo = c.createConvolver(), wet = c.createGain();
      echo.buffer = valley();
      wet.gain.value = r.wet;
      soft.connect(echo).connect(wet).connect(merge, 0, ch);
    }
    r.make(new Bench(c, cut, take));
  }
  const raw = await c.startRendering();
  const out = new AudioBuffer({ length: n, numberOfChannels: wide, sampleRate: RATE });
  let top = 0, sum = 0;
  for (let ch = 0; ch < wide; ch++) {
    const from = raw.getChannelData(ch), to = out.getChannelData(ch);
    let mean = 0;
    for (let i = 0; i < n; i++) mean += from[i];
    mean /= n;
    for (let i = 0; i < n; i++) {
      let v = from[i] - mean;
      if (r.loop) {
        // What would have come after the end is blended over the beginning, so the loop has no seam.
        if (i < join) { const k = i / join; v = v * Math.sqrt(k) + (from[n + i] - mean) * Math.sqrt(1 - k); }
      } else {
        const left = (n - i) / (n * 0.15);
        if (left < 1) v *= left;
        if (i < 24) v *= i / 24;
      }
      to[i] = v;
      sum += v * v;
      top = Math.max(top, Math.abs(v));
    }
  }
  // Beds are matched by average loudness, everything else by its peak.
  const k = r.loop ? Math.min(0.12 / Math.sqrt(sum / n / wide || 1), 0.9 / (top || 1)) : 0.9 / (top || 1);
  for (let ch = 0; ch < wide; ch++) { const d = out.getChannelData(ch); for (let i = 0; i < n; i++) d[i] *= k; }
  return out;
}

let echoes: AudioBuffer | null = null;
/** The echo of a wide stone valley: noise that dies away and dulls as it goes. Echo is recorded, since adding it live is costly. */
function valley(): AudioBuffer {
  if (echoes) return echoes;
  const n = Math.floor(RATE * TAIL);
  echoes = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: RATE });
  const d = echoes.getChannelData(0);
  let low = 0;
  for (let i = 0; i < n; i++) {
    const k = i / n;
    low += ((Math.random() * 2 - 1) * Math.min(1, i / (RATE * 0.012)) * Math.exp(-k * 6.2) - low) * (0.5 - 0.38 * k);
    d[i] = low;
  }
  return echoes;
}
