import { N, inside } from '../sim/config';
import { isZoned, type Tool } from '../sim/sim';
import type { Host, UI } from './ui';

const DRAG = new Set<Tool>(['road', 'avenue', 'zoneHome', 'zoneShop', 'zoneWork', 'wall', 'stonewall', 'clear']);

/**
 * One finger moves the map, or draws when a tool is in hand. Two fingers always move, zoom and turn.
 * With a mouse, the left button does what one finger does, the right button moves and the wheel zooms.
 */
export function listen(canvas: HTMLCanvasElement, host: Host, ui: UI) {
  const fingers = new Map<number, { x: number; y: number }>();
  let start: { x: number; y: number; tile: [number, number] | null } | null = null;
  let drawing = false, moved = false, turning = false, since = 0;
  /** Towers and plants go down one at a time, so a quick swipe with one in hand still moves the map. */
  const single = () => ui.tool !== null && !DRAG.has(ui.tool);
  const keys = new Set<string>();
  const rig = () => host.world.rig;

  const tile = (x: number, y: number): [number, number] | null => {
    const p = rig().pick(x, y);
    return p && inside(Math.floor(p.x), Math.floor(p.z)) ? [Math.floor(p.x), Math.floor(p.z)] : null;
  };
  /** Roads should meet. An end that stops a tile or two short of a street, which is easily done with a thumb, is moved onto it. */
  const snap = (t: [number, number]): [number, number] => {
    const { sim } = host, far = rig().span > 34 ? 2 : 1;
    if ((ui.tool !== 'road' && ui.tool !== 'avenue') || sim.road[t[1] * N + t[0]]) return t;
    let best = t, near = far + 0.5;
    for (let z = t[1] - far; z <= t[1] + far; z++)
      for (let x = t[0] - far; x <= t[0] + far; x++) {
        const d = Math.hypot(x - t[0], z - t[1]);
        if (inside(x, z) && sim.road[z * N + x] && d < near) { near = d; best = [x, z]; }
      }
    return best;
  };
  const planTo = (x: number, y: number) => {
    const end = tile(x, y);
    if (!ui.tool || !start?.tile || !end) return null;
    if (!single()) {
      const plan = host.sim.plan(ui.tool, ...snap(start.tile), ...snap(end));
      // Snapping must not swallow a short road that would have been fine as drawn.
      return plan.cost > 0 ? plan : host.sim.plan(ui.tool, ...start.tile, ...end);
    }
    const plan = host.sim.plan(ui.tool, ...end, ...end);
    if (plan.tiles.some((t) => t.ok)) return plan;
    // A thumb often lands one tile off. Use the closest tile beside it that would do, unless something was tapped on purpose.
    const under = host.sim.structAt(...end);
    if (under && !isZoned(under.kind)) return plan;
    const p = rig().pick(x, y)!, near: [number, number, number][] = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) near.push([Math.hypot(end[0] + dx + 0.5 - p.x, end[1] + dz + 0.5 - p.z), end[0] + dx, end[1] + dz]);
    for (const [, a, b] of near.sort((a, b) => a[0] - b[0])) {
      const other = inside(a, b) ? host.sim.plan(ui.tool, a, b, a, b) : null;
      // It must not pull down a building nobody pointed at.
      if (other?.tiles.some((t) => t.ok) && !other.tiles.some((t) => host.sim.structAt(t.x, t.z))) return other;
    }
    return plan;
  };
  const preview = (x: number, y: number) => {
    const p = planTo(x, y);
    host.world.showPlan(p, ui.tool ? ui.range(ui.tool) : 0, ui.land(p));
    ui.showPlan(p);
  };
  const cancel = () => {
    drawing = false;
    host.world.showPlan(null);
    ui.showPlan(null);
  };

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 1) {
      start = { x: e.clientX, y: e.clientY, tile: tile(e.clientX, e.clientY) };
      moved = false;
      since = performance.now();
      turning = e.button === 1;
      drawing = ui.tool !== null && e.button === 0;
      if (drawing) preview(e.clientX, e.clientY);
    } else {
      // A second finger means the first was never meant to draw.
      if (drawing) cancel();
      moved = true;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) {
      if (e.pointerType === 'mouse' && ui.tool) {
        start = { x: e.clientX, y: e.clientY, tile: tile(e.clientX, e.clientY) };
        const p = planTo(e.clientX, e.clientY);
        host.world.showPlan(p, ui.range(ui.tool), ui.land(p));
      }
      return;
    }
    if (fingers.size === 1) {
      if (!moved && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) {
        moved = true;
        if (drawing && single() && e.pointerType === 'touch' && performance.now() - since < 220) cancel();
      }
      if (drawing) preview(e.clientX, e.clientY);
      else if (turning) rig().rotate((e.clientX - f.x) * 0.006);
      else if (moved) rig().drag(f.x, f.y, e.clientX, e.clientY);
      f.x = e.clientX;
      f.y = e.clientY;
      return;
    }
    const other = [...fingers.entries()].find(([id]) => id !== e.pointerId)![1];
    const ax = f.x - other.x, ay = f.y - other.y, bx = e.clientX - other.x, by = e.clientY - other.y;
    const mx0 = (f.x + other.x) / 2, my0 = (f.y + other.y) / 2;
    const mx = (e.clientX + other.x) / 2, my = (e.clientY + other.y) / 2;
    f.x = e.clientX;
    f.y = e.clientY;
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    rig().drag(mx0, my0, mx, my);
    if (la > 20 && lb > 20) {
      rig().zoomAt(la / lb, mx, my, true);
      let turn = Math.atan2(by, bx) - Math.atan2(ay, ax);
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      rig().rotate(turn);
    }
  });

  const up = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    if (fingers.size) return;
    if (e.type === 'pointercancel') { cancel(); return; }
    if (drawing) {
      const p = planTo(e.clientX, e.clientY);
      cancel();
      if (p) {
        const why = host.sim.apply(p);
        ui.built(why, p);
      }
    } else if (!moved && e.button === 0) {
      const t = tile(e.clientX, e.clientY);
      if (t) ui.tap(...t, e.clientX, e.clientY);
    }
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    rig().zoomAt(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.004), e.clientX, e.clientY);
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ' && !(e.target instanceof HTMLButtonElement) && !ui.busy) { e.preventDefault(); ui.togglePause(); }
    if (e.key === 'Escape') ui.escape();
    if (!ui.busy) keys.add(e.key.toLowerCase());
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  /** Held keys, applied once per frame. */
  return (dt: number) => {
    const on = (...k: string[]) => (k.some((x) => keys.has(x)) ? 1 : 0);
    const dx = on('d', 'arrowright') - on('a', 'arrowleft'), dz = on('s', 'arrowdown') - on('w', 'arrowup');
    if (dx || dz) rig().nudge(dx * dt * 0.9, dz * dt * 0.9);
    const turn = on('q') - on('e');
    if (turn) rig().rotate(turn * dt * 1.6);
  };
}
