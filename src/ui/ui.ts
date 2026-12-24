import {
  DAY, HIVE_SECTOR, KINDS, type Kind, Owner, SECTOR_DEFS, WEAPONS, ZONE_COST, ROAD_COST, sectorAt, sectorCentre,
} from '../sim/config';
import { isZoned, type Plan, type Sim, type SimEvent, type Struct, type Tool } from '../sim/sim';
import type { Level } from '../view/camera';
import type { Overlay } from '../view/ground';
import type { World } from '../view/world';
import { icon } from './icons';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const money = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en')}`;

interface ToolCard { tool: Tool; name: string; icon: string; note: string; help: string }
const GROUPS: { id: string; name: string; tools: ToolCard[] }[] = [
  { id: 'road', name: 'Roads', tools: [
    { tool: 'road', name: 'Road', icon: 'road', note: `$${ROAD_COST} a tile`, help: 'Drag to draw. Roads carry power, and the horde uses them too.' }] },
  { id: 'zones', name: 'Zones', tools: [
    { tool: 'zoneHome', name: 'Homes', icon: 'home', note: `$${ZONE_COST} a tile`, help: 'Drag an area beside a road. People move in when there is work.' },
    { tool: 'zoneShop', name: 'Shops', icon: 'shop', note: `$${ZONE_COST} a tile`, help: 'Drag an area beside a road. Shops need customers nearby.' },
    { tool: 'zoneWork', name: 'Industry', icon: 'work', note: `$${ZONE_COST} a tile`, help: 'Drag an area beside a road. Its waste feeds the hive.' }] },
  { id: 'power', name: 'Power', tools: [
    { tool: 'turbine', name: 'Wind turbine', icon: 'turbine', note: `$${KINDS.turbine.cost}, makes ${KINDS.turbine.supply}`, help: 'Clean but small. Place it within 2 tiles of a road.' },
    { tool: 'coal', name: 'Coal plant', icon: 'coal', note: `${money(KINDS.coal.cost)}, makes ${KINDS.coal.supply}`, help: 'Plenty of power, but the waste makes sieges bigger.' }] },
  { id: 'defence', name: 'Defence', tools: [
    { tool: 'wall', name: 'Wall', icon: 'wall', note: `$${KINDS.wall.cost} a tile`, help: 'Drag to draw. Where it crosses a road you get a gate.' },
    { tool: 'gun', name: 'Gun tower', icon: 'gun', note: `$${KINDS.gun.cost}, uses ${KINDS.gun.power}`, help: 'Fast shots at one target. Needs power.' },
    { tool: 'arc', name: 'Arc tower', icon: 'arc', note: `$${KINDS.arc.cost}, uses ${KINDS.arc.power}`, help: 'Shocks up to 10 at close range. Best just behind a wall.' },
    { tool: 'mortar', name: 'Mortar', icon: 'mortar', note: `$${KINDS.mortar.cost}, uses ${KINDS.mortar.power}`, help: 'Long range, hits crowds, cannot hit anything close.' }] },
  { id: 'clear', name: 'Clear', tools: [
    { tool: 'clear', name: 'Clear', icon: 'clear', note: '', help: 'Drag over what you want gone. You get half the price back.' }] },
];
const cardFor = (t: Tool) => GROUPS.flatMap((g) => g.tools).find((c) => c.tool === t)!;

export const SPEEDS = [0, 0.25, 1, 3];

export interface Host {
  sim: Sim;
  world: World;
  newTown(): void;
  reload(): boolean;
}

/** All the HTML around the map. Rebuilds small pieces a few times a second instead of tracking every change. */
export class UI {
  tool: Tool | null = null;
  speed = 1;
  private group = '';
  private structId = -1;
  private sector = -1;
  private planText: { text: string; bad: boolean } | null = null;
  private slowTimer = 0;
  private trayKey = '';
  private reportShown: object | null = null;
  private resumeSpeed = 1;

  constructor(private host: Host) {
    $('#top').innerHTML = `
      <div class="stats">
        <div><b id="cash"></b><span id="income"></span></div>
        <div><b id="people"></b><span>people</span></div>
        <div><b id="power"></b><span>power used</span></div>
      </div>
      <button id="siege"><b></b><span></span><i></i></button>`;
    $('#side').innerHTML = `
      <div class="stack" id="levels">
        <button data-level="street" aria-label="Street view">${icon('street')}</button>
        <button data-level="district" aria-label="District view">${icon('district')}</button>
        <button data-level="sector" aria-label="Sector view">${icon('sector')}</button>
      </div>
      <div class="stack">
        <button id="overlay" aria-label="Show power or waste on the map">${icon('layers')}</button>
        <button id="menu" aria-label="Menu">${icon('menu')}</button>
      </div>`;
    $('#bottom').innerHTML = `
      <div class="row"><p id="advice"></p>
        <div class="stack" id="speed">${[icon('pause'), '¼×', '1×', '3×'].map((n, i) =>
          `<button data-speed="${i}" aria-label="${['Pause', 'Slow motion', 'Normal speed', 'Fast'][i]}">${n}</button>`).join('')}</div></div>
      <div class="panel" id="tray" hidden></div>
      <div class="panel" id="tools">${GROUPS.map((g) => `<button data-group="${g.id}">${icon(g.id)}${g.name}</button>`).join('')}
        <button id="undo">${icon('undo')}Undo</button></div>`;
    $('#labels').innerHTML = SECTOR_DEFS.map(() => '<div hidden></div>').join('');

    $('#siege').onclick = () => this.showHive();
    $('#menu').onclick = () => this.showMenu();
    $('#overlay').onclick = () => {
      const next: Record<Overlay, Overlay> = { none: 'power', power: 'waste', waste: 'none' };
      this.setOverlay(next[host.world.overlay]);
      if (host.world.overlay === 'power') this.say('Power: yellow is supplied, red is dark, grey roads carry nothing.', 'info');
      if (host.world.overlay === 'waste') this.say('Waste: purple areas feed the hive and stop homes growing.', 'info');
    };
    $('#levels').onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-level]');
      if (b) host.world.rig.setLevel(b.dataset.level as Level);
    };
    $('#speed').onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-speed]');
      if (b) this.setSpeed(SPEEDS[+b.dataset.speed!]);
    };
    $('#undo').onclick = () => { host.sim.undo(); this.refresh(); };
    $('#tools').onclick = (e) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>('[data-group]')?.dataset.group;
      if (!id) return;
      const g = GROUPS.find((x) => x.id === id)!;
      if (this.group === id) this.closeTray();
      else {
        this.select(-1);
        this.group = id;
        this.pickTool(g.tools.length === 1 ? g.tools[0].tool : null);
      }
    };
    $('#tray').onclick = (e) => this.trayClick(e.target as HTMLElement);
    $('#modal').onclick = (e) => { if (e.target === $('#modal') && !host.sim.over) this.closeModal(); };
    this.refresh();
  }

  setSpeed(s: number) {
    if (s > 0) this.resumeSpeed = s;
    this.speed = s;
    this.refresh();
  }
  togglePause() { this.setSpeed(this.speed ? 0 : this.resumeSpeed); }

  private setOverlay(o: Overlay) {
    this.host.world.overlay = o;
    this.host.world.showOverlayNow();
    $('#overlay').classList.toggle('on', o !== 'none');
  }

  pickTool(t: Tool | null) {
    this.tool = t;
    this.planText = null;
    const { rig } = this.host.world;
    // Building works at street and district zoom, so come down from the sector map.
    if (t && rig.level === 'sector') rig.goTo(rig.x, rig.z, 60);
    if (t === 'turbine' || t === 'coal') this.setOverlay('power');
    else if (this.host.world.overlay === 'power') this.setOverlay('none');
    this.host.world.showPlan(null);
    this.refresh();
  }

  closeTray() {
    this.group = '';
    this.structId = this.sector = -1;
    this.host.world.picked = -1;
    this.host.world.showRange(0, 0, 0);
    this.pickTool(null);
  }

  private select(struct: number, sector = -1) {
    this.structId = struct;
    this.sector = sector;
    this.host.world.picked = sector;
    const s = struct >= 0 ? this.host.sim.structs[struct] : null;
    const w = s && s.kind in WEAPONS ? WEAPONS[s.kind as keyof typeof WEAPONS] : null;
    this.host.world.showRange(s ? s.x + 0.5 : 0, s ? s.z + 0.5 : 0, w ? w.range : 0);
    this.refresh();
  }

  /** A tap on the map with no tool in hand. */
  tap(x: number, z: number) {
    const { sim, world } = this.host;
    this.group = '';
    if (world.rig.level === 'sector') { this.select(-1, sectorAt(x, z)); return; }
    const s = sim.structAt(x, z);
    if (s) this.select(s.id);
    else this.closeTray();
  }

  range(t: Tool): number { return t in WEAPONS ? WEAPONS[t as keyof typeof WEAPONS].range : 0; }

  showPlan(p: Plan | null) {
    if (!p) this.planText = null;
    else {
      const ok = p.tiles.some((t) => t.ok), poor = p.cost > this.host.sim.money;
      this.planText = !ok ? { text: p.why, bad: true }
        : poor ? { text: `${money(p.cost)}: you cannot afford this`, bad: true }
        : p.tool === 'clear' ? { text: 'Let go to clear', bad: false }
        : { text: `${money(p.cost)}. Let go to build.`, bad: false };
    }
    this.drawTray();
  }

  private trayClick(el: HTMLElement) {
    const { sim } = this.host;
    const t = el.closest<HTMLElement>('[data-tool]')?.dataset.tool as Tool | undefined;
    if (t) { this.pickTool(this.tool === t ? null : t); return; }
    const a = el.closest<HTMLElement>('[data-do]')?.dataset.do;
    if (a === 'close') this.closeTray();
    if (a === 'claim') {
      const s = this.sector, why = sim.claim(s);
      if (why) this.say(why, 'bad');
      else { const [x, z] = sectorCentre(s); this.closeTray(); this.host.world.rig.goTo(x, z, 40); }
    }
    if (a === 'visit') { const [x, z] = sectorCentre(this.sector); this.closeTray(); this.host.world.rig.goTo(x, z, 45); }
    if (a === 'clear') {
      const s = sim.structs[this.structId];
      if (s) sim.apply(sim.plan('clear', s.x, s.z, s.x, s.z));
      this.closeTray();
    }
  }

  // ------------------------------------------------------------ messages

  say(text: string, tone: 'info' | 'good' | 'bad') {
    const box = $('#messages'), p = document.createElement('p');
    p.className = tone;
    p.textContent = text;
    box.append(p);
    while (box.children.length > 3) box.firstChild!.remove();
    setTimeout(() => p.remove(), 5500);
  }

  hear(events: SimEvent[]) {
    for (const e of events) if (e.k === 'msg') this.say(e.text, e.tone);
  }

  // ------------------------------------------------------------ drawing

  update(dt: number) {
    this.drawLabels();
    this.slowTimer += dt;
    if (this.slowTimer < 0.25) return;
    this.slowTimer = 0;
    this.refresh();
    const { sim } = this.host;
    if (sim.over && $('#modal').hidden) this.showFallen();
    if (sim.report && sim.report !== this.reportShown) { this.reportShown = sim.report; this.showReport(); }
  }

  refresh() {
    const { sim, world } = this.host;
    const set = (id: string, text: string) => { const e = $(id); if (e.textContent !== text) e.textContent = text; };
    set('#cash', money(Math.floor(sim.money)));
    set('#income', `${sim.income >= 0 ? '+' : ''}${money(sim.income)} a day`);
    $('#cash').classList.toggle('bad', sim.income < 0);
    set('#people', sim.people.toLocaleString('en'));
    set('#power', `${Math.ceil(sim.demandPower)} of ${sim.supply}`);
    $('#power').classList.toggle('bad', sim.demandPower > sim.supply);

    const bar = $('#siege'), left = (sim.nextSiege - sim.time) / DAY;
    bar.classList.toggle('on', sim.attacking);
    const title = bar.querySelector('b')!, note = bar.querySelector('span')!, fill = bar.querySelector('i')!;
    if (sim.attacking) {
      const p = sim.progress;
      title.textContent = `Siege ${sim.siege + 1}`;
      note.textContent = `${p.left.toLocaleString('en')} of ${p.sent.toLocaleString('en')} creatures left`;
      fill.style.width = `${(p.left / Math.max(1, p.sent)) * 100}%`;
    } else {
      title.textContent = `Siege ${sim.siege + 1} in ${left < 1 ? 'under a day' : `${Math.ceil(left)} days`}`;
      note.textContent = `about ${sim.nextSize.toLocaleString('en')} creatures`;
      fill.style.width = `${Math.max(0, Math.min(1, 1 - left / 8)) * 100}%`;
    }

    document.querySelectorAll<HTMLElement>('#speed button').forEach((b, i) => b.classList.toggle('on', SPEEDS[i] === this.speed));
    document.querySelectorAll<HTMLElement>('#levels button').forEach((b) => b.classList.toggle('on', b.dataset.level === world.rig.level));
    document.querySelectorAll<HTMLElement>('#tools [data-group]').forEach((b) => b.classList.toggle('on', b.dataset.group === this.group));
    $<HTMLButtonElement>('#undo').disabled = !sim.canUndo;
    const tip = this.group || this.structId >= 0 || this.sector >= 0 ? '' : this.advice();
    $('#advice').hidden = !tip;
    set('#advice', tip);
    this.drawTray();
  }

  /** One suggestion at a time, most pressing first. */
  private advice(): string {
    const { sim } = this.host;
    let towers = 0, dark = 0, walls = 0, plots = 0;
    const kinds: Partial<Record<Kind, number>> = {};
    for (const s of sim.structs) {
      if (!s) continue;
      kinds[s.kind] = (kinds[s.kind] ?? 0) + 1;
      if (KINDS[s.kind].power) { towers++; if (s.power <= 0) dark++; }
      if (s.kind === 'wall') walls++;
    }
    for (let i = 0; i < sim.zone.length; i++) if (sim.zone[i] && !sim.at[i]) plots++;
    if (dark) return `${dark} ${dark === 1 ? 'tower has' : 'towers have'} no power and cannot fire. Connect them by road to a plant.`;
    if (sim.attacking) return this.speed > 0.5 ? 'Pause or slow down any time. You can still build.' : 'You can build while time is slowed or stopped.';
    if (sim.demandPower > sim.supply - 1) return 'The town is out of power, so it has stopped growing. Add a turbine or a coal plant.';
    if (towers < 3) return 'The red line is the route the horde will take. Put towers beside it.';
    const w = sim.want;
    if (plots < 6) {
      if (w.home >= w.work && w.home >= w.shop && w.home > 0) return 'People want to move in. Zone more homes beside a road.';
      if (w.work >= w.shop && w.work > 0) return 'People need work. Zone some industry, away from homes.';
      if (w.shop > 0) return 'People want shops. Zone some beside a road.';
    }
    if (sim.hive.climb > 0.05 && !kinds.arc) return 'Climbers go straight over walls. Arc towers behind the wall catch them.';
    if (sim.siege > 0 && walls < 5) return 'Walls make the horde bunch up. Build them inside your towers\u2019 range.';
    if (sim.siege > 1 && sim.money > 2500) return 'You can afford an outpost. Go to the sector view and tap a neighbouring sector.';
    return '';
  }

  private drawTray() {
    const { sim } = this.host, tray = $('#tray');
    let html = '';
    const g = GROUPS.find((x) => x.id === this.group);
    if (g) {
      const want: Partial<Record<Tool, [number, string]>> = {
        zoneHome: [sim.want.home, '#6cbf5f'], zoneShop: [sim.want.shop, '#4d9fd6'], zoneWork: [sim.want.work, '#e3b23c'],
      };
      if (g.tools.length > 1)
        html += `<div class="cards">${g.tools.map((c) => {
          const d = want[c.tool];
          const bar = d ? `<meter-bar title="Demand"><i style="--c:${d[1]};width:${Math.round(Math.max(0, Math.min(1, d[0] / (30 + sim.people * 0.15))) * 100)}%"></i></meter-bar>` : '';
          return `<button data-tool="${c.tool}" class="${this.tool === c.tool ? 'on' : ''}">${icon(c.icon)}${c.name}<small>${c.note}</small>${bar}</button>`;
        }).join('')}</div>`;
      const c = this.tool ? cardFor(this.tool) : null;
      const line = this.planText ?? {
        text: c ? `${c.help}${this.tool === 'road' ? ` ${c.note}.` : ''}` : this.group === 'zones' ? 'The bars show what the city wants most.' : 'Pick one, then place it on the map.', bad: false,
      };
      html += `<div class="hint"><p class="${line.bad ? 'bad' : ''}">${line.text}</p><button class="btn plain" data-do="close">Done</button></div>`;
    } else if (this.structId >= 0) {
      const s = sim.structs[this.structId];
      if (!s) { this.closeTray(); return; }
      html = this.structCard(s);
    } else if (this.sector >= 0) html = this.sectorCard(this.sector);
    // Rewriting the tray only when it changed keeps a press on its buttons from being lost.
    if (html === this.trayKey) return;
    this.trayKey = html;
    tray.innerHTML = html;
    tray.hidden = !html;
  }

  private structCard(s: Struct): string {
    const { sim } = this.host, def = KINDS[s.kind], lines: string[] = [];
    if (isZoned(s.kind)) {
      if (s.kind === 'home') lines.push(`${sim.residents(s)} people live here.`);
      const why = sim.growthBlock(s);
      lines.push(why ? `${why}.` : 'Ready to grow when there is demand.');
    }
    const make = sim.output(s), use = sim.usage(s);
    if (make) lines.push(`Makes ${make} power.`);
    if (def.power) lines.push(s.power <= 0 ? `Needs ${use} power and has none, so it cannot fire.` : s.power < 0.99 ? `Only ${Math.round(s.power * 100)}% powered, so it fires slowly.` : `Uses ${use} power.`);
    if (s.kind === 'wall') lines.push('Holds back anything that cannot climb.');
    if (s.kind === 'gate') lines.push('Lets traffic through. Weaker than a wall.');
    if (s.kind === 'hall') lines.push('If it falls, the city falls.');
    if (s.kind === 'outpost') lines.push('Holds this sector for you.');
    lines.push(`Condition ${Math.ceil((s.hp / s.max) * 100)}%.`);
    const fixed = s.kind === 'hall' || s.kind === 'outpost';
    return `<div class="info" style="padding:2px 4px"><header><h2>${def.name}${isZoned(s.kind) ? `, level ${s.level}` : ''}</h2><button data-do="close" aria-label="Close">${icon('close')}</button></header>
      <p>${lines.join(' ')}</p>${fixed ? '' : `<div class="actions"><button class="btn plain" data-do="clear">Clear it</button></div>`}</div>`;
  }

  private sectorCard(s: number): string {
    const { sim } = this.host, d = SECTOR_DEFS[s], o = sim.owners[s];
    const why = sim.claimProblem(s);
    const state = o === Owner.City ? 'Yours.' : o === Owner.Hive ? (s === HIVE_SECTOR ? '' : 'Blighted: attacks also start here.') : 'Unclaimed.';
    const act = o === Owner.City ? '<button class="btn" data-do="visit">Go there</button>'
      : s === HIVE_SECTOR ? '' : `<button class="btn" data-do="claim" ${why ? 'disabled' : ''}>${o === Owner.Hive ? 'Burn out the blight' : 'Build an outpost'}, ${money(sim.claimCost(s))}</button>`;
    return `<div class="info" style="padding:2px 4px"><header><h2>${d.name}</h2><button data-do="close" aria-label="Close">${icon('close')}</button></header>
      <p>${state} ${d.trait}.${o !== Owner.City && why ? ` ${why}.` : ''}</p><div class="actions">${act}</div></div>`;
  }

  private drawLabels() {
    const { world, sim } = this.host, show = world.rig.sectorMix;
    const els = $('#labels').children;
    if (show < 0.05) { for (const e of els) (e as HTMLElement).hidden = true; return; }
    for (const l of world.sectorLabels()) {
      const e = els[l.s] as HTMLElement, o = sim.owners[l.s];
      e.hidden = false;
      e.style.opacity = String(show);
      e.style.transform = `translate(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px) translate(-50%, -50%)`;
      const sub = o === Owner.City ? `${sim.peopleIn(l.s).toLocaleString('en')} people` : o === Owner.Hive ? (l.s === HIVE_SECTOR ? 'hive' : 'blighted') : 'unclaimed';
      const html = `${l.name}<small>${sub}</small>`;
      if (e.dataset.h !== html) { e.dataset.h = html; e.innerHTML = html; }
    }
  }

  // ------------------------------------------------------------ dialogs

  private modalSpeed = 1;
  private open(html: string, onDo: (a: string) => void) {
    const m = $('#modal');
    if (m.hidden) this.modalSpeed = this.speed;
    this.setSpeed(0);
    m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
    m.hidden = false;
    m.querySelector<HTMLElement>('.sheet')!.onclick = (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('[data-m]')?.dataset.m;
      if (a === 'close') this.closeModal();
      else if (a) onDo(a);
    };
    m.querySelector<HTMLElement>('.btn')?.focus({ preventScroll: true });
  }
  private closeModal() {
    $('#modal').hidden = true;
    this.setSpeed(this.modalSpeed);
  }
  private head = (t: string) => `<header><h2>${t}</h2><button data-m="close" aria-label="Close">${icon('close')}</button></header>`;

  showWelcome() {
    this.open(`<h2>Hold the city</h2>
      <p>Grow a town, then keep it standing while a hive sends bigger and bigger hordes at it.</p>
      <ul><li>Drag to move, pinch to zoom, twist to turn. Zoom right out to see the sectors.</li>
      <li>Roads carry your power. The horde follows them too.</li>
      <li>Towers need power. A blackout silences them.</li>
      <li>The hive learns. Rely on walls and it will learn to climb them.</li></ul>
      <button class="btn" data-m="close">Start building</button>`, () => {});
  }

  private showHive() {
    const { sim } = this.host, pct = Math.round(sim.hive.climb * 100);
    const extra = Math.round((sim.wasteTotal / 250) * 100);
    this.open(`${this.head('What the hive knows')}
      <p>${sim.hive.note}</p>
      <div><p><b>Climbers in the next horde: ${pct}%</b></p><div class="gauge"><i style="width:${pct}%"></i></div></div>
      <p>The next siege brings about ${sim.nextSize.toLocaleString('en')} creatures. Your city\u2019s waste adds ${extra}% to that.</p>
      <div class="actions"><button class="btn" data-m="close">Back to the city</button>
      ${sim.attacking ? '' : '<button class="btn plain" data-m="now">Start the siege now</button>'}</div>`, () => {
      this.closeModal();
      sim.callSiege();
    });
  }

  private showMenu() {
    const { sim } = this.host;
    this.open(`${this.head('Menu')}<div class="menu">
      <button class="btn plain" data-m="help">How to play</button>
      ${sim.attacking ? '' : '<button class="btn plain" data-m="stress">Stress test: send 3,000 creatures</button>'}
      <button class="btn plain" data-m="new">Start a new town</button></div>
      <p>The town saves itself in this browser between sieges.</p>`, (a) => {
      if (a === 'help') this.showWelcome();
      if (a === 'stress') { this.closeModal(); sim.callSiege(3000); }
      if (a === 'new')
        this.open(`${this.head('Start a new town?')}<p>The current town will be lost.</p><div class="actions">
          <button class="btn hive" data-m="yes">Start again</button><button class="btn plain" data-m="close">Keep this town</button></div>`,
          () => { this.closeModal(); this.host.newTown(); });
    });
  }

  private showReport() {
    const { sim } = this.host, r = sim.report!, cost = sim.rebuildCost;
    const before = Math.round(r.climbBefore * 100), after = Math.round(r.climbAfter * 100);
    this.open(`${this.head(`Siege ${r.n} is over`)}
      <p><b>${r.killed.toLocaleString('en')}</b> of ${r.sent.toLocaleString('en')} creatures killed. ${r.lost ? `You lost ${r.lost} ${r.lost === 1 ? 'building' : 'buildings'}${r.lostPeople ? `, and ${r.lostPeople.toLocaleString('en')} people have fled` : ''}.` : 'Nothing was destroyed.'}</p>
      <div><p><b>${after > before ? `The hive adapted: climbers go from ${before}% to ${after}%` : after < before ? `Climbers drop from ${before}% to ${after}%` : `Climbers stay at ${after}%`}</b></p><div class="gauge"><i style="width:${after}%"></i></div></div>
      <p>${sim.hive.note}</p>
      <div class="actions">${cost ? `<button class="btn" data-m="rebuild">Rebuild defences, ${money(cost)}</button>` : ''}
      <button class="btn ${cost ? 'plain' : ''}" data-m="close">Carry on</button></div>`, () => {
      const n = sim.rebuild();
      this.closeModal();
      this.say(sim.lost.length ? `Rebuilt ${n}. There was not enough money for the other ${sim.lost.length}.` : `Rebuilt ${n}.`, 'good');
    });
  }

  private showFallen() {
    const { sim } = this.host;
    this.open(`<h2>The city has fallen</h2>
      <p>You held out for ${sim.siege} ${sim.siege === 1 ? 'siege' : 'sieges'} into day ${Math.floor(sim.time / DAY) + 1}.</p>
      <div class="actions"><button class="btn" data-m="back">Go back to before the siege</button><button class="btn plain" data-m="new">Start a new town</button></div>`, (a) => {
      this.closeModal();
      if (a === 'new' || !this.host.reload()) this.host.newTown();
    });
  }
}
