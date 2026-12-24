import './ui/style.css';
import { DT } from './sim/config';
import { Sim, type SaveData } from './sim/sim';
import { listen } from './ui/input';
import { UI } from './ui/ui';
import { World } from './view/world';

const KEY = 'legion-save-v1';

interface Hot { snapshot(f: () => unknown): void; ready?(f: (d: unknown) => void): void; data?: unknown }
const hot = (window as unknown as { claude?: { hot?: Hot } }).claude?.hot;

function readSave(): SaveData | null {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return d?.v === 1 ? d : null;
  } catch {
    return null;
  }
}
function writeSave(d: SaveData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    // Private windows can refuse storage. The game still runs, it just will not be there next time.
  }
}

function start(saved: SaveData | null) {
  const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
  let last: SaveData | null = saved;

  const load = (d: SaveData | null, seed = 7): Sim => {
    if (d) {
      try {
        return Sim.load(d);
      } catch (e) {
        console.warn('Could not read the saved town, starting a new one', e);
      }
    }
    return new Sim(seed);
  };

  const restart = (d: SaveData | null, seed?: number) => {
    try {
      if (d) writeSave(d);
      else localStorage.removeItem(KEY);
    } catch { /* see writeSave */ }
    host.sim = load(d, seed);
    last = d;
    host.world.setSim(host.sim);
    document.querySelector('#messages')!.replaceChildren();
    ui.closeTray();
  };

  const sim = load(saved);
  const host = {
    sim,
    world: new World(canvas, sim),
    newTown: () => restart(null, Math.floor(Math.random() * 1e6)),
    reload: () => {
      if (!last) return false;
      restart(last);
      return true;
    },
  };
  const ui = new UI(host);
  const keys = listen(canvas, host, ui);
  addEventListener('resize', () => host.world.resize());
  hot?.snapshot(() => last);

  let before = performance.now(), owed = 0, saveIn = 1;
  const step = (now: number) => {
    const dt = Math.min(0.1, (now - before) / 1000);
    before = now;
    keys(dt);
    const g = host.sim, game = g.over ? 0 : dt * ui.speed;
    owed = Math.min(owed + game, DT * 8);
    while (owed >= DT) {
      g.tick();
      owed -= DT;
    }
    ui.hear(g.events);
    host.world.frame(dt, game, owed / DT, !g.attacking);
    g.events.length = 0;
    ui.update(dt);
    saveIn -= dt;
    if (saveIn < 0) {
      saveIn = 5;
      if (!g.attacking && !g.over) writeSave((last = g.save()));
    }
  };
  const loop = (now: number) => {
    step(now);
    requestAnimationFrame(loop);
  };
  // Lets automated checks drive the game without waiting for real frames.
  Object.assign(window, { legion: { host, ui, step } });
  document.querySelector('#boot')!.remove();
  if (!saved) ui.showWelcome();
  requestAnimationFrame(loop);
}

const boot = (d: unknown) => start((d as SaveData | null)?.v === 1 ? (d as SaveData) : readSave());
if (hot?.ready) hot.ready(boot);
else boot(hot?.data);
