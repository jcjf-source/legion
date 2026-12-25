// Prints how a scripted player fares. Run with: TUNE=<seed>,<style 0-4> npx vitest run tests/tune.test.ts --disable-console-intercept
import { test } from 'vitest';
import { Sim } from '../src/sim/sim';
import { type Style, play, run } from './bot';

const [seed, style] = (process.env.TUNE ?? '').split(',').map(Number);
const styles: Style[] = [
  { defend: false, walls: false },
  { defend: true, walls: false },
  { defend: true, walls: true },
  { defend: true, walls: false, weak: true },
  { defend: true, walls: false, idle: 14 },
];
// PICK=0110 chooses the second charter from the middle two pairs.
if (process.env.PICK) for (const s of styles) s.charters = [...process.env.PICK].map(Number);

test.runIf(process.env.TUNE)('balance report', { timeout: 900000 }, () => {
  // Long games take minutes, so each line is written as it happens.
  const out = (line: string) => { process.stdout.write(`${line}\n`); };
  const lines = [`seed ${seed} ${JSON.stringify(styles[style])}`];
  const start = performance.now();
  const end = play(seed, Number(process.env.UPTO ?? 70), styles[style], out);
  lines.push(`${((performance.now() - start) / (end.time * 20)).toFixed(2)} ms per tick`);
  const g = new Sim(seed);
  g.callSiege(3000);
  run(g, 20);
  const t = performance.now();
  run(g, 5);
  lines.push(`${g.count} creatures: ${((performance.now() - t) / 100).toFixed(2)} ms per tick`);
  process.stdout.write(lines.join('\n') + '\n');
});
