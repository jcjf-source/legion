import './ui/style.css';
import { DAY, DT } from './sim/config';
import { Sim, type SaveData } from './sim/sim';
import { listen } from './ui/input';
import { UI } from './ui/ui';
import { World } from './view/world';
import { Sound, type Scene } from './audio/audio';
import { env } from './view/env';

const KEY = 'legion-save-v1';
/** The town as it stood when the last siege ended, for a fresh try at a lost one. */
const CALM = 'legion-save-calm';

interface Hot { snapshot(f: () => unknown): void; ready?(f: (d: unknown) => void): void; data?: unknown }
const hot = (window as unknown as { claude?: { hot?: Hot } }).claude?.hot;

function readSave(key = KEY): SaveData | null {
  try {
    const d = JSON.parse(localStorage.getItem(key) ?? 'null');
    return d?.v === 1 ? d : null;
  } catch {
    return null;
  }
}
function writeSave(d: SaveData, key = KEY) {
  try {
    localStorage.setItem(key, JSON.stringify(d));
  } catch {
    // Private windows can refuse storage. The game still runs, it just will not be there next time.
  }
}

function start(saved: SaveData | null) {
  const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
  let last: SaveData | null = saved, broken = false;
  let calm: SaveData | null = saved ? readSave(CALM) : null;
  if (calm && (calm.seed !== saved!.seed || calm.siege !== saved!.siege)) calm = saved;

  const load = (d: SaveData | null, seed = 7): Sim => {
    if (d) {
      try {
        return Sim.load(d);
      } catch (e) {
        console.warn('Could not read the saved town, starting a new one', e);
        // Keep the original, in case a later version can read it.
        writeSave(d, 'legion-save-bad');
        broken = true;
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
    last = calm = d;
    if (!d) keepCalm();
    sound.reset();
    host.world.setSim(host.sim);
    document.querySelector('#messages')!.replaceChildren();
    ui.closeTray();
  };

  const keepCalm = () => writeSave((calm = host.sim.save()), CALM);
  const sound = new Sound();
  const sim = load(saved);
  if (broken) saved = last = calm = null;
  const host = {
    sim,
    sound,
    world: new World(canvas, sim),
    newTown: () => restart(null, Math.floor(Math.random() * 1e6)),
    reload: () => {
      if (!(calm ?? last)) return false;
      restart(calm ?? last);
      return true;
    },
  };
  const ui = new UI(host);
  const keys = listen(canvas, host, ui);
  addEventListener('resize', () => { host.world.resize(); host.world.settle(); });
  hot?.snapshot(() => last);

  if (!calm) keepCalm();

  const scene: Scene = { dt: 0, x: 0, z: 0, span: 0, yaw: 0, attacking: false, danger: 0, night: 0, rain: 0, flash: 0, horde: sim, people: 0, paused: false, won: false, over: false, hearts: 0 };
  /** Tells the sound where the player is looking and how much trouble the town is in. */
  const listenIn = (g: Sim, dt: number) => {
    const { rig } = host.world, left = (g.nextSiege - g.time) / DAY;
    Object.assign(scene, { dt, x: rig.x, z: rig.z, span: rig.span, yaw: rig.yaw, attacking: g.attacking, night: env.uNight.value, rain: env.uRain.value, flash: host.world.lightning, horde: g, people: g.people, paused: ui.speed === 0, won: g.won, over: g.over, hearts: g.hive.hearts });
    scene.danger = g.attacking ? Math.min(1, 0.3 + g.count / 1500) : g.won ? 0 : Math.max(0, 1 - left) * 0.3;
    sound.frame(scene);
  };

  let fighting = sim.attacking;
  let before = performance.now(), owed = 0, saveIn = 1;
  const step = (now: number) => {
    // A long gap means the tab was hidden, not that the device is slow.
    if (now - before > 500) host.world.settle();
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
    sound.events(g.events);
    host.world.frame(dt, game, owed / DT, !g.attacking);
    g.events.length = 0;
    listenIn(g, dt);
    ui.update(dt);
    if (fighting && !g.attacking && !g.over) keepCalm();
    fighting = g.attacking;
    saveIn -= dt;
    if (saveIn < 0) {
      saveIn = 5;
      if (!g.attacking && !g.over) writeSave((last = g.save()));
    }
  };
  // Closing the tab should not lose the last few seconds of building.
  addEventListener('pagehide', () => { const g = host.sim; if (!g.attacking && !g.over) writeSave(g.save()); });
  // Fast screens get 60 frames a second. A paused town nobody is touching gets 30, which spares the battery.
  let due = 0, touched = 0;
  const stir = () => { touched = performance.now(); };
  for (const e of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown']) addEventListener(e, stir, { passive: true, capture: true });
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    const idle = ui.speed === 0 && now - touched > 1000 && !host.world.rig.moving;
    // A little under the true gap, so that a 60 Hz screen never misses its turn.
    const gap = idle ? 32 : 16;
    if (now < due - 3) return;
    due = Math.max(due + gap, now + gap / 2);
    host.world.resting = idle;
    step(now);
  };
  // Lets automated checks drive the game without waiting for real frames.
  Object.assign(window, { legion: { host, ui, step } });
  document.querySelector('#boot')!.remove();
  if (!saved) ui.showWelcome();
  if (broken) ui.say('Your saved town could not be read. A copy has been kept.', 'bad');
  requestAnimationFrame(loop);
}

const boot = (d: unknown) => start((d as SaveData | null)?.v === 1 ? (d as SaveData) : readSave());
if (hot?.ready) hot.ready(boot);
else boot(hot?.data);
