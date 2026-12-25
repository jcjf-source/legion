import type { Name } from './synth';

/** Plays a note of one instrument. `when` is on the audio clock. */
export type Play = (name: Name, take: number, midi: number, root: number, when: number, gain: number, pan: number, siege: boolean) => void;

// D minor throughout, so either mood can fade into the other at any moment.
const CALM = [[38, 57, 60, 64, 65], [46, 57, 62, 65, 69], [41, 57, 60, 64, 67], [36, 55, 62, 64, 67], [43, 58, 62, 65, 69], [45, 55, 60, 62, 64]];
const PEACE = [[38, 57, 62, 66, 69], [43, 59, 62, 66, 69], [35, 57, 62, 66, 69], [45, 57, 61, 64, 71]];
const ROOTS = [38, 38, 34, 36, 38, 41, 39, 38];
const RIFF = [0, -1, 0, 0, 3, -1, 0, -1, 0, -1, 0, 0, 5, -1, 3, -1];
const RIFF_HOT = [0, 0, 7, 0, 3, 0, 0, 5, 0, 0, 7, 0, 5, 3, 1, 0];

const AHEAD = 0.35, CALM_STEP = 0.85, SIEGE_STEP = 60 / 88 / 2;

/** Writes the music a fraction of a second ahead of the clock, choosing as it goes. */
export class Score {
  private calmAt = 0;
  private siegeAt = 0;
  private calmStep = 0;
  private siegeStep = 0;
  private chord = CALM[0];
  private chordNo = 0;
  private lastFelt = 69;
  /** Set once the hive is dead. The music turns to the major. */
  peace = false;

  constructor(private play: Play) {}

  /** `calm` and `siege` are how far each mood is faded up. A mood that cannot be heard writes nothing. */
  run(now: number, calm: number, siege: number, danger: number) {
    // After a long gap, start again from here instead of playing everything that was missed.
    if (this.calmAt < now) this.calmAt = now + 0.05;
    if (this.siegeAt < now) this.siegeAt = now + 0.05;
    if (calm < 0.02) this.calmStep = 0;
    else while (this.calmAt < now + AHEAD) { this.calmBeat(this.calmAt, danger); this.calmAt += CALM_STEP; }
    if (siege < 0.02) this.siegeStep = 0;
    else while (this.siegeAt < now + AHEAD) { this.siegeBeat(this.siegeAt, danger); this.siegeAt += SIEGE_STEP; }
  }

  private calmBeat(t: number, danger: number) {
    const step = this.calmStep++ % 8, bar = Math.floor((this.calmStep - 1) / 8) % 12;
    if (step === 0) {
      const set = this.peace ? PEACE : CALM;
      this.chordNo = (this.chordNo + 1 + Math.floor(Math.random() * (set.length - 2))) % set.length;
      this.chord = bar === 0 ? set[0] : set[this.chordNo];
      // The last bars of every twelve are nearly empty, so the city can be heard.
      const thin = bar > 9;
      for (let i = 1; i < (thin ? 3 : 5); i++) {
        const n = this.chord[i], high = n > 57;
        this.play(high ? 'pad62' : 'pad50', 0, n, high ? 62 : 50, t + Math.random() * 0.25, thin ? 0.24 : 0.32, (i - 2.5) * 0.28, false);
      }
      if (bar % 2 === 0 || danger > 0.3) this.play('low38', 0, this.chord[0], 38, t, 0.3 + danger * 0.35, 0, false);
    }
    if (bar > 9 || Math.random() > (step % 2 ? 0.2 : 0.42) * (1 - danger * 0.6)) return;
    // Notes wander by small steps, always landing on the chord.
    let best = 69, score = 99;
    for (let i = 1; i < 5; i++) for (let up = 0; up <= 12; up += 12) {
      const n = this.chord[i] + up, far = Math.abs(n - this.lastFelt), s = (n === this.lastFelt ? 5 : far) + Math.random() * 7 + (n < 62 || n > 77 ? 8 : 0);
      if (s < score) { score = s; best = n; }
    }
    this.lastFelt = best;
    const high = best > 63;
    this.play(high ? 'felt69' : 'felt57', 0, best, high ? 69 : 57, t + Math.random() * 0.03, 0.3 + Math.random() * 0.22, Math.random() * 0.7 - 0.35, false);
  }

  private siegeBeat(t: number, danger: number) {
    const n = this.siegeStep++, step = n % 16, bar = Math.floor(n / 16), root = ROOTS[bar % 8], say = this.play;
    const hot = danger > 0.7;
    if (step === 0 && bar % 2 === 0) {
      say('pad50', 0, root + 12, 50, t, 0.3, -0.25, true);
      say('pad50', 0, root + 19, 50, t, 0.22, 0.25, true);
      if (danger > 0.45) say('pad62', 0, root + 24 + (root === 38 ? 3 : 4), 62, t, 0.16 + danger * 0.12, 0, true);
    }
    if (step === 0) say('low38', 0, root, 38, t, 0.42, 0, true);
    // Low strings from the start, doubled an octave up as things get worse.
    const r = (hot ? RIFF_HOT : RIFF)[step];
    if (r >= 0 && (danger > 0.12 || step % 4 === 0)) {
      const g = (step % 4 === 0 ? 0.4 : 0.26) * (0.6 + danger * 0.5);
      say('bow38', n & 1, root + r, 38, t + Math.random() * 0.008, g, -0.3, true);
      if (danger > 0.5) say('bow50', n & 1, root + 12 + r, 50, t + Math.random() * 0.008, g * 0.62, 0.35, true);
    }
    if (danger > 0.2) {
      const hit = step === 0 ? 0.62 : step === 6 || step === 10 ? 0.4 : hot && (step === 3 || step === 13) ? 0.32 : bar % 4 === 3 && step > 11 ? 0.3 + (step - 12) * 0.08 : 0;
      if (hit) say('taiko', n & 1, 60, 60, t, hit * (0.5 + danger * 0.5), step % 4 ? 0.2 : -0.1, true);
      if (danger > 0.4 && step % 2 === 1) say('rim', (n >> 1) & 1, 60, 60, t, 0.05 + danger * 0.07, 0.4, true);
    }
    if (danger > 0.6 && step === 8 && bar % 2 === 1) say('brass38', 0, root, 38, t, 0.22 + danger * 0.2, 0.1, true);
  }
}
