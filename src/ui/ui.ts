import { STYLES, type StyleId } from '../view/style';
import {
  AGES, AVENUE_COST, CAMP_AT, CAMP_FROM, LAIR, sectorsTouch, CHARTERS, CLEAN_PAY, FOCUS, TOWER_UP, MAX_TOWER, DAY, N, HIVE_SECTOR, KINDS, POLICIES, type PolicyId, BREAKOUT, HEART_HP, TOWER_WAVE, UNLOCK, HIVE_HEARTS, MARCH_COST, TECHS, type TechId, type Trait, type Kind, Owner, Z, SECTOR_DEFS, WEAPONS, ZONE_COST, ROAD_COST, APPEAL, BATTERY, FORMS, FORM_FROM, RARE, SQUAD, WATCH, FARM, FIRE_MEND, FOUNDRY, type Material, type SiteKind, MARKET, SCHOOL, SERVICES, SITES, STONE_WALL, STORE, TIMBER_WALL, TOWER_MATERIAL, sectorAt, sectorCentre,
} from '../sim/config';
import { isService, isSite, isZoned, type Plan, type Sim, type SimEvent, type Struct, type Tool } from '../sim/sim';
import type { Level } from '../view/camera';
import type { Overlay } from '../view/ground';
import type { World } from '../view/world';
import type { Sound } from '../audio/audio';
import { icon } from './icons';
import type { Goal } from '../sim/goals';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const money = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en')}`;

const TERRAIN = { sawmill: 'woods', quarry: 'rock', mine: 'ore', farm: 'fertile ground' };
/** What a site brings in, in words. */
const yields = (k: SiteKind, n: number) => (SITES[k].makes ? `${n.toFixed(1)} ${SITES[k].makes}` : money(n));
/** A price with whatever materials go with it. */
const price = (cash: number, timber: number, stone: number) => [money(cash), timber && `${timber} timber`, stone && `${stone} stone`].filter(Boolean).join(', ');

interface ToolCard { tool: Tool; name: string; icon: string; note: string; help: string }
const GROUPS: { id: string; name: string; tools: ToolCard[] }[] = [
  { id: 'road', name: 'Roads', tools: [
    { tool: 'road', name: 'Road', icon: 'road', note: `$${ROAD_COST} a tile`, help: 'Drag to draw. Roads carry power, and the horde uses them too.' },
    { tool: 'avenue', name: 'Avenue', icon: 'avenue', note: `$${AVENUE_COST} a tile`, help: 'Carries over 3 times the traffic. Draw over a road to widen it. The horde is faster on it too.' }] },
  { id: 'zones', name: 'Zones', tools: [
    { tool: 'zoneHome', name: 'Homes', icon: 'home', note: `$${ZONE_COST} a tile`, help: 'Drag an area beside a road. People move in when there is work.' },
    { tool: 'zoneShop', name: 'Shops', icon: 'shop', note: `$${ZONE_COST} a tile`, help: 'Drag an area beside a road. They earn from the shoppers who can reach them by road, so spread them among homes.' },
    { tool: 'zoneWork', name: 'Industry', icon: 'work', note: `$${ZONE_COST} a tile`, help: 'Drag an area beside a road. Its waste feeds the hive.' }] },
  { id: 'power', name: 'Power', tools: [
    { tool: 'turbine', name: 'Wind turbine', icon: 'turbine', note: `$${KINDS.turbine.cost}, makes ${KINDS.turbine.supply}`, help: `Clean but small, and costs $${KINDS.turbine.upkeep} a day. Place it within 2 tiles of a road.` },
    { tool: 'coal', name: 'Coal plant', icon: 'coal', note: `${money(KINDS.coal.cost)}, makes ${KINDS.coal.supply}`, help: `Plenty of power, but it costs $${KINDS.coal.upkeep} a day, and its waste makes sieges bigger.` },
    { tool: 'battery', name: 'Battery', icon: 'battery', note: money(KINDS.battery.cost), help: `Stores spare power. When there is too little, it keeps towers firing: up to ${BATTERY.power} power for ${BATTERY.time} seconds.` }] },
  { id: 'resources', name: 'Resources', tools: [
    { tool: 'sawmill', name: 'Sawmill', icon: 'sawmill', note: `$${KINDS.sawmill.cost}`, help: `Cuts timber for walls and towers. Put it by the woods, near a road. Needs ${KINDS.sawmill.power} power.` },
    { tool: 'quarry', name: 'Quarry', icon: 'quarry', note: `$${KINDS.quarry.cost}`, help: `Breaks stone for strong walls and level 3 towers. Put it by the rocks, near a road. Needs ${KINDS.quarry.power} power.` },
    { tool: 'farm', name: 'Farm', icon: 'farm', note: `$${KINDS.farm.cost}`, help: `Earns steady money and feeds nearby homes, which raises their appeal. Put it on fertile ground. Needs ${KINDS.farm.power} power.` },
    { tool: 'mine', name: 'Mine', icon: 'mine', note: `$${KINDS.mine.cost}`, help: `Digs ore for a foundry, or to sell. Put it on an ore seam, near a road. Needs ${KINDS.mine.power} power.` },
    { tool: 'foundry', name: 'Foundry', icon: 'foundry', note: `$${KINDS.foundry.cost}`, help: `Uses ${FOUNDRY.ore} ore a day to make guns and mortars hit ${Math.round(FOUNDRY.hit * 100)}% harder. Up to ${FOUNDRY.most} count. Makes waste, and needs ${KINDS.foundry.power} power.` },
    { tool: 'warehouse', name: 'Warehouse', icon: 'warehouse', note: `$${KINDS.warehouse.cost}`, help: `Room for ${STORE.warehouse} more of each material. Stores over half full also pay for up to half of any rebuilding.` }] },
  { id: 'services', name: 'Services', tools: [
    { tool: 'park', name: 'Park', icon: 'park', note: `$${KINDS.park.cost}`, help: 'Homes near it pay more, and it soaks up waste. Put it among homes, near a road.' },
    { tool: 'fire', name: 'Fire station', icon: 'fire', note: `$${KINDS.fire.cost}`, help: `Mends everything near it during a siege, and raises the appeal of homes. Needs ${KINDS.fire.power} power.` },
    { tool: 'market', name: 'Market', icon: 'market', note: `$${KINDS.market.cost}`, help: `Buys and sells timber, stone and ore. Tap it to trade. Needs ${KINDS.market.power} power.` },
    { tool: 'clinic', name: 'Clinic', icon: 'clinic', note: `$${KINDS.clinic.cost}`, help: `Homes lost near it fill up again after a siege, and it raises their appeal. Needs ${KINDS.clinic.power} power.` },
    { tool: 'school', name: 'School', icon: 'school', note: `$${KINDS.school.cost}`, help: `Takes ${SCHOOL.off * 100}% off all research. Up to ${SCHOOL.most} schools count. Needs ${KINDS.school.power} power.` }] },
  { id: 'defence', name: 'Defence', tools: [
    { tool: 'wall', name: 'Timber wall', icon: 'wall', note: `$${KINDS.wall.cost}, ${TIMBER_WALL} timber`, help: 'Drag to draw. Where it crosses a road you get a gate.' },
    { tool: 'stonewall', name: 'Stone wall', icon: 'stonewall', note: `$${STONE_WALL.cost}, ${STONE_WALL.stone} stone`, help: `Over ${Math.floor(STONE_WALL.strength)} times as strong as timber. Draw over a timber wall to replace it.` },
    { tool: 'gun', name: 'Gun tower', icon: 'gun', note: `$${KINDS.gun.cost}`, help: `Fast shots at one target. Needs ammo and ${KINDS.gun.power} power.` },
    { tool: 'arc', name: 'Arc tower', icon: 'arc', note: `$${KINDS.arc.cost}`, help: `Shocks up to 10 at close range. No ammo, but ${KINDS.arc.power} power.` },
    { tool: 'mortar', name: 'Mortar', icon: 'mortar', note: `$${KINDS.mortar.cost}`, help: `Hits crowds from far off, but nothing close. Needs ammo and ${KINDS.mortar.power} power.` },
    { tool: 'depot', name: 'Depot', icon: 'depot', note: money(KINDS.depot.cost), help: 'Sends ammo by road to guns and mortars. Closer is faster, and jams slow it down.' },
    { tool: 'watch', name: 'Watchtower', icon: 'watch', note: `$${KINDS.watch.cost}`, help: `Towers within ${WATCH.radius} tiles reach ${Math.round((WATCH.range - 1) * 100)}% further, and it counts the special kinds in the next horde. Needs ${KINDS.watch.power} power.` },
    { tool: 'barracks', name: 'Barracks', icon: 'barracks', note: money(KINDS.barracks.cost), help: `Sends out ${SQUAD.men} soldiers in each siege, who hold back what gets in nearby. Costs $${KINDS.barracks.upkeep} a day, and needs ${KINDS.barracks.power} power.` }] },
  { id: 'clear', name: 'Clear', tools: [
    { tool: 'clear', name: 'Clear', icon: 'clear', note: '', help: 'Drag over what you want gone. You get half the price back.' }] },
];
const DRAWN = new Set<Tool>(['road', 'avenue', 'zoneHome', 'zoneShop', 'zoneWork', 'wall', 'stonewall', 'clear']);
const cardFor = (t: Tool) => GROUPS.flatMap((g) => g.tools).find((c) => c.tool === t)!;

export const SPEEDS = [0, 0.25, 1, 3];

export interface Host {
  sim: Sim;
  world: World;
  sound: Sound;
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
  private wonShown = false;
  private sawAlive = false;

  constructor(private host: Host) {
    $('#top').innerHTML = `
      <div class="stats">
        <div><b id="cash"></b><span id="income"></span></div>
        <div><b id="people"></b><span>people</span></div>
        <div><b id="power"></b><span>power used</span></div>
        <div id="stock"><span aria-label="Timber">${icon('timber')}<em></em></span><span aria-label="Stone">${icon('stone')}<em></em></span></div>
      </div>
      <button id="siege" aria-label="What the hive knows"><b></b><span></span>${icon('more')}<i></i></button>
      <button id="goal" hidden><b></b><em></em><span></span><i></i></button>`;
    $('#side').innerHTML = `
      <div class="stack" id="levels">
        <button data-level="street" aria-label="Street view">${icon('street')}</button>
        <button data-level="district" aria-label="District view">${icon('district')}</button>
        <button data-level="sector" aria-label="Sector view">${icon('sector')}</button>
      </div>
      <div class="stack">
        <button id="overlay" aria-label="Show power, traffic, waste, appeal or good ground on the map">${icon('layers')}</button>
        <button id="city" aria-label="Research and policies">${icon('city')}<i hidden></i></button>
        <button id="menu" aria-label="Menu">${icon('menu')}</button>
      </div>`;
    $('#bottom').innerHTML = `
      <div class="panel" id="tray" hidden></div>
      <div class="row"><button id="advice"></button>
        <div class="stack" id="speed">${[icon('pause'), '¼×', '1×', '3×'].map((n, i) =>
          `<button data-speed="${i}" aria-label="${['Pause', 'Slow motion', 'Normal speed', 'Fast'][i]}">${n}</button>`).join('')}</div></div>
      <div class="panel" id="tools">${GROUPS.map((g) => `<button data-group="${g.id}">${icon(g.id)}${g.name}</button>`).join('')}
        <button id="undo">${icon('undo')}Undo</button></div>`;
    $('#advice').onclick = () => this.follow();
    $('#alarm').onclick = () => { if (this.lossAt) host.world.rig.goTo(this.lossAt[0], this.lossAt[1], 26); };
    $('#horde').onclick = () => { if (this.hordeAt) host.world.rig.goTo(this.hordeAt[0], this.hordeAt[1], 34); };
    for (const id of ['#side', '#bottom', '#top']) $(id).addEventListener('click', () => host.sound.ui('tap'));
    $('#labels').innerHTML = SECTOR_DEFS.map(() => '<div hidden></div>').join('');

    $('#siege').onclick = () => this.showHive();
    $('#goal').onclick = () => { const g = host.sim.goal; if (g) this.pursue(g); };
    $('#city').onclick = () => this.showCity();
    $('#menu').onclick = () => this.showMenu();
    $('#overlay').onclick = () => {
      // Only the newest map key is worth reading.
      document.querySelectorAll('#messages .key').forEach((e) => e.remove());
      const next: Record<Overlay, Overlay> = { none: 'power', power: 'traffic', traffic: 'waste', waste: 'appeal', appeal: 'soil', soil: 'none' };
      this.setOverlay(next[host.world.overlay]);
      if (host.world.overlay === 'power') this.say('Power: yellow is supplied, red is dark, grey roads carry nothing.', 'info');
      if (host.world.overlay === 'traffic') this.say('Traffic: green flows, red is jammed. Towers show how much ammo they hold.', 'info');
      if (host.world.overlay === 'waste') this.say('Waste: purple areas feed the hive and stop homes growing.', 'info');
      if (host.world.overlay === 'appeal') this.say('Appeal: green homes pay the most, red ones the least. Blue ground is reached by a service.', 'info');
      if (host.world.overlay === 'soil') this.say('Ground: orange is ore for a mine, and green is fertile, for a farm.', 'info');
      if (host.world.overlay !== 'none') $('#messages').lastElementChild!.classList.add('key');
    };
    $('#levels').onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-level]');
      if (!b) return;
      const { rig } = host.world, level = b.dataset.level as Level, again = rig.level === level;
      rig.setLevel(level);
      // Tapping the view you are already in, or zooming in on empty land, brings you home.
      const [x, z] = rig.target, hall = host.sim.structs.find((s) => s?.kind === 'hall');
      if (hall && level !== 'sector' && (again || !host.sim.structs.some((s) => s && Math.hypot(s.x - x, s.z - z) < 18))) rig.goTo(hall.x + 1.5, hall.z + 1.5);
    };
    $('#speed').onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-speed]');
      if (b) this.setSpeed(SPEEDS[+b.dataset.speed!]);
    };
    $('#undo').onclick = () => { const what = host.sim.undo(); if (what) this.say(`${what}.`.replace('..', '.'), 'info'); this.refresh(); };
    $('#tools').onclick = (e) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>('[data-group]')?.dataset.group;
      if (!id) return;
      const g = GROUPS.find((x) => x.id === id)!;
      if (this.group === id) this.closeTray();
      else {
        this.select(-1);
        this.group = id;
        this.pickTool(id === 'road' || g.tools.length === 1 ? g.tools[0].tool : null);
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
  /** A dialog is open, so the game should stay as it is. */
  get busy() { return !$('#modal').hidden; }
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
    if (t === 'turbine' || t === 'coal' || t === 'sawmill' || t === 'quarry' || t === 'foundry') this.setOverlay('power');
    else if (t === 'mine' || t === 'farm') this.setOverlay('soil');
    else if (t === 'avenue' || t === 'depot' || t === 'warehouse') this.setOverlay('traffic');
    else if (t && isService(t) && SERVICES[t].radius) this.setOverlay('appeal');
    else if (this.host.world.overlay !== 'none' && this.host.world.overlay !== 'waste') this.setOverlay('none');
    this.host.world.showPlan(null);
    this.refresh();
  }

  /** Closes whatever is on top. A choice that must be made stays. */
  escape() {
    if (!this.busy) this.closeTray();
    else if (!this.host.sim.over) this.closeModal();
  }

  closeTray() {
    this.group = '';
    this.structId = this.sector = -1;
    this.host.world.picked = -1;
    this.host.world.showRange(0, 0, 0);
    this.pickTool(null);
  }

  /** Rings what a tower can hit, a site works or a service reaches. */
  private ringOf(s: Struct | null) {
    const { sim, world } = this.host;
    if (!s) { world.showRange(0, 0, 0); return; }
    world.showRange(s.x + s.size / 2, s.z + s.size / 2, sim.range(s) || (isSite(s.kind) ? SITES[s.kind].radius : isService(s.kind) ? SERVICES[s.kind].radius : s.kind === 'watch' ? WATCH.radius : s.kind === 'barracks' ? SQUAD.reach : 0));
  }

  private select(struct: number, sector = -1) {
    this.structId = struct;
    this.sector = sector;
    this.host.world.picked = sector;
    const s = struct >= 0 ? this.host.sim.structs[struct] : null;
    this.ringOf(s);
    this.refresh();
  }

  /** A tap on the map with no tool in hand. */
  tap(x: number, z: number, px?: number, py?: number) {
    const { sim, world } = this.host;
    this.group = '';
    if (world.rig.level === 'sector') { this.select(-1, sectorAt(x, z)); return; }
    // During a siege, a tap on the horde marks it for every tower in reach.
    const body = px === undefined ? null : world.pickStruct(px, py!), here = sim.structAt(x, z);
    if (sim.attacking && px !== undefined) {
      const foe = this.foeAt(x, z, px, py!), own = (body && !isZoned(body.kind)) || here;
      // A creature right under the finger wins. Next to one of your own buildings, the building does.
      if (foe && (foe.off < 12 || !own) && !(own && sim.focusWait > 0)) {
        const why = sim.focusAt(foe.x, foe.z);
        if (why) this.say(`${why}.`, 'info');
        this.closeTray();
        return;
      }
    }
    // Tall towers are tapped on their body, which covers the ground behind them. Houses are not worth a near miss.
    const s = body && !isZoned(body.kind) && (!here || isZoned(here.kind)) ? body : here;
    if (s) this.select(s.id);
    else this.closeTray();
  }

  /** The creature nearest to a finger on the screen, if one is close enough to be meant. */
  private foeAt(x: number, z: number, px: number, py: number): { x: number; z: number; off: number } | null {
    const { sim, world } = this.host;
    let best = null, near = 28;
    for (let i = 0; i < sim.count; i++) {
      if (Math.abs(sim.cx[i] - x) > 8 || Math.abs(sim.cz[i] - z) > 8) continue;
      const p = world.rig.project(sim.cx[i], 0.2, sim.cz[i]), off = Math.hypot(p.x - px, p.y - py);
      if (off < near) { near = off; best = { x: sim.cx[i], z: sim.cz[i], off }; }
    }
    return best;
  }

  /** After a drag or tap with a tool. `why` says what stopped it, or is empty. */
  built(why: string, p: Plan) {
    const { sound } = this.host;
    if (why) { this.warn(why); return; }
    sound.ui(p.tool === 'clear' ? 'clear' : 'place', p.tiles[0]?.x, p.tiles[0]?.z);
    if (p.tool === 'clear') {
      this.closeTray();
      this.say('Cleared. Undo brings it back.', 'info');
    } else if (p.tool === 'coal') this.closeTray();
    this.refresh();
  }

  /** Says why something was refused, next to the tool in hand if there is one. */
  private warn(text: string) {
    this.host.sound.ui('deny');
    if (!this.tool) { this.say(text, 'bad'); return; }
    this.planText = { text, bad: true };
    this.warned = 3;
    this.drawTray();
  }
  private warned = 0;

  range(t: Tool): number { return t in WEAPONS ? WEAPONS[t as keyof typeof WEAPONS].range : isSite(t as Kind) ? SITES[t as SiteKind].radius : isService(t) ? SERVICES[t].radius : t === 'watch' ? WATCH.radius : t === 'barracks' ? SQUAD.reach : 0; }

  /** The ground a planned site would work, or the homes a planned service would reach, to light up on the map. */
  land(p: Plan | null): number[] {
    const { sim } = this.host;
    if (p && isService(p.tool) && p.tiles[0]?.ok) return [...sim.around(p.tool, p.tiles[0].x, p.tiles[0].z)].filter((i) => sim.at[i] && sim.structs[sim.at[i] - 1]!.kind === 'home');
    return p && isSite(p.tool as Kind) && p.tiles[0]?.ok ? sim.siteLand(p.tool as SiteKind, p.tiles[0].x, p.tiles[0].z) : [];
  }

  /** What a planned site would bring in, before its road is counted, or how many homes a service would reach for the first time. */
  private promise(p: Plan): string {
    if (isService(p.tool) && SERVICES[p.tool].radius) {
      const homes = this.land(p), bit = p.tool === 'park' ? 1 : p.tool === 'fire' ? 2 : 4, fresh = homes.filter((i) => !(this.host.sim.cover[i] & bit)).length;
      return `Reaches ${homes.length} ${homes.length === 1 ? 'home' : 'homes'}${homes.length && fresh < homes.length ? `, ${fresh || 'none'} of them new` : ''}. `;
    }
    if (!isSite(p.tool as Kind)) return '';
    const kind = p.tool as SiteKind, share = this.host.sim.siteAt(kind, p.tiles[0].x, p.tiles[0].z);
    return `Up to ${yields(kind, SITES[kind].perDay * share * this.host.sim.perk(kind, p.tiles[0].x, p.tiles[0].z))} a day here${share >= 1.2 ? ', a rich spot' : share < 0.5 ? ', a poor spot' : ''}. `;
  }

  showPlan(p: Plan | null) {
    if (!p) { if (this.warned <= 0) this.planText = null; }
    else {
      this.warned = 0;
      const ok = p.tiles.some((t) => t.ok), poor = p.cost > this.host.sim.money, lack = this.host.sim.short(p.timber, p.stone);
      this.planText = !ok ? { text: p.why, bad: true }
        : poor ? { text: `${money(p.cost)}: you cannot afford this`, bad: true }
        : lack ? { text: `${lack}.`, bad: true }
        : p.tool === 'clear' ? { text: `Let go to clear ${this.cleared(p)}`, bad: false }
        : { text: `${this.promise(p)}${price(p.cost, p.timber, p.stone)}. ${this.replaced(p)}Let go to build.`, bad: false };
    }
    this.drawTray();
  }

  /** Warns when building here pulls something down. Walls and zones of the same kind leave it alone. */
  private replaced(p: Plan): string {
    const { sim } = this.host, hit = new Set<number>();
    let people = 0;
    for (const t of p.tiles) {
      const s = t.ok ? sim.structAt(t.x, t.z) : null;
      if (!s || hit.has(s.id) || !isZoned(s.kind) || p.tool === `zone${s.kind[0].toUpperCase()}${s.kind.slice(1)}`) continue;
      hit.add(s.id);
      if (s.kind === 'home') people += sim.residents(s);
    }
    return hit.size ? `Replaces ${hit.size} ${hit.size === 1 ? 'building' : 'buildings'}${people ? ` and ${people} people` : ''}. ` : '';
  }

  private cleared(p: Plan): string {
    const { sim } = this.host, hit = new Set(p.tiles.map((t) => sim.structAt(t.x, t.z)?.id).filter((id) => id !== undefined));
    return hit.size ? `${hit.size} ${hit.size === 1 ? 'building' : 'buildings'}` : 'this';
  }

  private trayClick(el: HTMLElement) {
    const { sim } = this.host;
    const t = el.closest<HTMLElement>('[data-tool]')?.dataset.tool as Tool | undefined;
    if (t) { this.pickTool(t); return; }
    const a = el.closest<HTMLElement>('[data-do]')?.dataset.do;
    if (a === 'close') this.closeTray();
    if (a?.startsWith('deal:')) {
      const [, m, n] = a.split(':'), why = sim.deal(m as Material, +n);
      if (why) this.say(`${why}.`, 'bad'); else this.host.sound.ui('tap');
      this.refresh();
    }
    if (a === 'claim' || a === 'camp') {
      const s = this.sector, why = a === 'camp' ? sim.settle(s) : sim.claim(s);
      if (why) this.say(why, 'bad');
      else { const [x, z] = sectorCentre(s); this.closeTray(); if (a === 'camp') this.setOverlay('soil'); this.host.world.rig.goTo(x, z, 40); }
    }
    if (a === 'visit') { const [x, z] = sectorCentre(this.sector); this.closeTray(); this.host.world.rig.goTo(x, z, 45); }
    if (a === 'improve') {
      const s = sim.structs[this.structId];
      if (!s) { this.closeTray(); return; }
      const why = sim.improve(s);
      if (why) this.say(why, 'bad');
      else this.host.sound.ui('improve', s.x, s.z);
      this.select(this.structId);
    }
    if (a?.startsWith('form:')) {
      const s = sim.structs[this.structId], why = s ? sim.refit(s, +a.slice(5)) : '';
      if (why) this.say(why, 'bad');
      else if (s) this.host.sound.ui('improve', s.x, s.z);
      if (s) this.select(this.structId);
    }
    if (a === 'all') {
      const one = sim.structs[this.structId], n = one ? sim.improveAll(one) : 0;
      if (n && one) { this.say(`Improved ${n} ${KINDS[one.kind].name.toLowerCase()}${n > 1 ? 's' : ''}.`, 'good'); this.host.sound.ui('improve', one.x, one.z); }
      this.select(this.structId);
    }
    if (a === 'next') {
      const list = sim.structs.filter((s): s is Struct => !!s && s.kind in WEAPONS), i = list.findIndex((s) => s.id === this.structId), s = list[(i + 1) % list.length];
      if (s) { this.select(s.id); this.host.world.rig.goTo(s.x + 0.5, s.z + 0.5, this.host.world.rig.span); }
    }
    if (a === 'clear') {
      const s = sim.structs[this.structId];
      const why = s ? sim.apply(sim.plan('clear', s.x, s.z, s.x, s.z)) : '';
      if (why) this.say(why, 'bad');
      else if (s) this.host.sound.ui('clear', s.x, s.z);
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
    for (const e of events) {
      if (e.k === 'msg') this.say(e.text, e.tone);
      if (e.k === 'goal') this.say(`Done: ${e.name}.${e.reward ? ` You earned ${money(e.reward)}.` : ''}`, 'good');
      // Scattered walls are what walls are for. Anything else lost is news.
      if (e.k === 'lost' && e.kind !== 'wall') { this.losses++; this.lossAt = [e.x, e.z]; this.lossAge = 0; if (isZoned(e.kind)) this.homesLost++; this.fallen.push([e.kind, e.x, e.z]); }
    }
  }

  // ------------------------------------------------------------ drawing

  /** What has been lost in this siege, and the most towers seen without power or ammo, to explain it afterwards. */
  private fallen: [Kind, number, number][] = [];
  private worst = { dark: 0, dry: 0 };
  /** The first creature has come within reach of a tower, so tapping the horde will do something. */
  private contact = false;
  private wasFighting = false;
  private losses = 0;
  private homesLost = 0;
  private lossAge = 99;
  private lossAt: [number, number] | null = null;
  private hordeAt: [number, number] | null = null;

  /** A red bar while buildings are falling, and an arrow at the screen's edge towards the nearest creatures. */
  private drawDanger(dt: number) {
    const { sim, world } = this.host;
    this.lossAge += dt;
    if (sim.attacking && !this.wasFighting) { this.fallen = []; this.worst = { dark: 0, dry: 0 }; this.contact = false; }
    this.wasFighting = sim.attacking;
    if (!sim.attacking) this.losses = this.homesLost = 0;
    if (sim.attacking && this.slowTimer === 0) {
      let dark = 0, dry = 0;
      for (const s of sim.structs) if (s && s.kind in WEAPONS) { if (s.power <= 0) dark++; else if (sim.usesAmmo(s) && s.ammo < 0.1) dry++; }
      this.worst = { dark: Math.max(this.worst.dark, dark), dry: Math.max(this.worst.dry, dry) };
    }
    const alarm = $('#alarm'), show = !this.busy && sim.attacking && this.losses > 0 && this.lossAge < 12;
    if (alarm.hidden === show) alarm.hidden = !show;
    if (show) {
      const text = `${this.losses} ${this.losses === 1 ? 'building' : 'buildings'} lost${this.homesLost > 2 ? ', people are fleeing' : ''}. Show me`;
      if (alarm.textContent !== text) alarm.textContent = text;
    }
    const arrow = $('#horde');
    if (this.busy || !sim.attacking || !sim.count || world.rig.level === 'sector') { arrow.hidden = true; this.hordeAt = null; return; }
    if (this.slowTimer === 0 || !this.hordeAt) {
      // Whichever creature is nearest the hall matters most.
      const hall = sim.structs.find((s) => s?.kind === 'hall'), hx = hall ? hall.x + 1.5 : N / 2, hz = hall ? hall.z + 1.5 : N / 2;
      let best = Infinity;
      for (let i = 0; i < sim.count; i++) {
        const d = (sim.cx[i] - hx) ** 2 + (sim.cz[i] - hz) ** 2;
        if (d < best) { best = d; this.hordeAt = [sim.cx[i], sim.cz[i]]; }
      }
    }
    if (!this.contact && this.slowTimer === 0) {
      const [x, z] = this.hordeAt!;
      this.contact = sim.structs.some((s) => s && s.kind in WEAPONS && Math.hypot(s.x - x, s.z - z) < sim.range(s) + 3);
      // Show a new player their first fights, unless they are busy building.
      if (this.contact && sim.siege < 2 && !this.tool && !world.rig.sees(x, z, -3)) world.rig.goTo(x, z, 30);
    }
    const w = innerWidth, h = innerHeight, p = world.rig.project(this.hordeAt![0], 0, this.hordeAt![1]);
    const inside = p.x > 0 && p.x < w && p.y > 100 && p.y < h - 130;
    arrow.hidden = inside;
    if (inside) return;
    const dx = p.x - w / 2, dy = p.y - h / 2, k = Math.min((w / 2 - (dx > 0 ? 90 : 36)) / Math.max(1, Math.abs(dx)), (h / 2 - 190) / Math.max(1, Math.abs(dy)));
    // On a phone lying on its side only the left and right edges have room.
    const [x, y] = h < 520 ? [dx > 0 ? w - 150 : 36, Math.max(182, Math.min(h - 150, p.y))] : [w / 2 + dx * k, h / 2 + dy * k];
    arrow.style.transform = `translate(${(x - 24).toFixed(0)}px, ${(y - 24).toFixed(0)}px)`;
    (arrow.firstElementChild as HTMLElement).style.transform = `rotate(${Math.atan2(dy, dx).toFixed(2)}rad)`;
  }

  update(dt: number) {
    this.drawLabels();
    this.drawDanger(dt);
    if (this.warned > 0 && (this.warned -= dt) <= 0) { this.planText = null; this.drawTray(); }
    const f = this.host.sim.focus;
    if (f) this.host.world.focusRing(f.x, f.z, FOCUS.radius, f.left); else this.host.world.hideFocus();
    this.slowTimer += dt;
    if (this.slowTimer < 0.25) return;
    this.slowTimer = 0;
    this.refresh();
    const { sim } = this.host;
    if (sim.over && $('#modal').hidden) this.showFallen();
    if (sim.won && !this.wonShown) { if (this.sawAlive) this.showWon(); this.wonShown = true; }
    this.sawAlive = !sim.won;
    if (!sim.won) this.wonShown = false;
    if (sim.report && !sim.over && sim.report !== this.reportShown) { this.reportShown = sim.report; this.showReport(); }
  }

  refresh() {
    const { sim, world } = this.host;
    const set = (id: string, text: string) => { const e = $(id); if (e.textContent !== text) e.textContent = text; };
    set('#cash', money(Math.floor(sim.money)));
    set('#income', `${sim.income >= 0 ? '+' : ''}${money(sim.income)} a day`);
    $('#cash').classList.toggle('bad', sim.money < 0);
    $('#income').classList.toggle('bad', sim.income < 0);
    set('#people', sim.people.toLocaleString('en'));
    set('#power', `${Math.ceil(sim.demandPower)} / ${Math.round(sim.supply)}`);
    $('#power').classList.toggle('bad', sim.demandPower > sim.supply || sim.dark > 3);

    const [wood, rock] = document.querySelectorAll<HTMLElement>('#stock em');
    for (const [e, n] of [[wood, sim.timber], [rock, sim.stone]] as const) {
      const text = Math.floor(n).toLocaleString('en');
      if (e.textContent !== text) e.textContent = text;
      e.classList.toggle('full', n >= sim.room);
    }

    const press = (b: HTMLElement, on: boolean) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); };
    const bar = $('#siege'), left = (sim.nextSiege - sim.time) / DAY;
    bar.classList.toggle('on', sim.attacking);
    const title = bar.querySelector('b')!, note = bar.querySelector('span')!, fill = bar.querySelector('i')!;
    if (sim.attacking) {
      const p = sim.progress;
      title.textContent = sim.nextName || `Siege ${sim.siege + 1}`;
      note.textContent = `${p.left.toLocaleString('en')} of ${p.sent.toLocaleString('en')} creatures left`;
      fill.style.width = `${(p.left / Math.max(1, p.sent)) * 100}%`;
    } else if (sim.won) {
      title.textContent = 'The hive is dead';
      note.textContent = `${sim.siege} sieges survived`;
      fill.style.width = '0';
    } else {
      title.textContent = `Siege ${sim.siege + 1} in ${left < 1 ? 'under a day' : `${Math.ceil(left)} days`}`;
      note.textContent = sim.hive.open ? `heart ${HIVE_HEARTS - sim.hive.hearts + 1} of ${HIVE_HEARTS}: ${Math.ceil((sim.hive.heart / HEART_HP) * 100)}% left` : sim.omen ? `${sim.omen.name}, about ${sim.nextSize.toLocaleString('en')}` : `about ${sim.nextSize.toLocaleString('en')} creatures`;
      fill.style.width = `${Math.max(0, Math.min(1, 1 - left / 8)) * 100}%`;
    }

    document.querySelectorAll<HTMLElement>('#speed button').forEach((b, i) => press(b, SPEEDS[i] === this.speed));
    document.querySelectorAll<HTMLElement>('#levels button').forEach((b) => press(b, b.dataset.level === world.rig.level));
    document.querySelectorAll<HTMLElement>('#tools [data-group]').forEach((b) => press(b, b.dataset.group === this.group));
    $<HTMLButtonElement>('#undo').disabled = !sim.canUndo;
    $('#city i').hidden = sim.attacking || !TECHS.some((t) => !sim.techProblem(t.id));
    if (this.structId >= 0 && sim.structs[this.structId]) this.ringOf(sim.structs[this.structId]);
    this.lead = null;
    const tip = this.group || this.structId >= 0 || this.sector >= 0 ? '' : this.advice();
    $('#advice').hidden = !tip;
    set('#advice', tip);
    $('#advice').classList.toggle('go', !!this.lead);
    this.drawTray();
    this.drawGoal();
  }

  /** Where tapping the advice takes you: a spot on the map, or a dialog. */
  private lead: [number, number] | (() => void) | null = null;
  private follow() {
    if (typeof this.lead === 'function') this.lead();
    else if (this.lead) this.host.world.rig.goTo(this.lead[0], this.lead[1], 24);
  }

  /** The goal under the siege bar. It makes way for the siege itself. */
  private drawGoal() {
    // On a short screen an open tray needs the room more.
    const { sim } = this.host, crowded = innerHeight < 800 && !$('#tray').hidden;
    const g = sim.attacking || sim.over || crowded ? null : sim.goal, bar = $('#goal');
    bar.hidden = !g;
    document.body.classList.toggle('goal', !!g);
    if (!g) return;
    const { n, of } = g.progress(sim), [name, far, text, fill] = bar.children as unknown as HTMLElement[];
    const set = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
    set(name, g.name);
    set(far, of > 1 ? `${Math.min(n, of).toLocaleString('en')} / ${of.toLocaleString('en')}` : g.reward ? money(g.reward) : '');
    set(text, g.text);
    fill.style.width = `${Math.min(1, n / of) * 100}%`;
  }

  /** Takes the player to where a goal is met. */
  private pursue({ lead }: Goal) {
    const { rig } = this.host.world;
    if (typeof lead === 'object') {
      this.offer(GROUPS.find((g) => g.tools.some((c) => c.tool === lead.tool))!.id, lead.tool)();
      if (isSite(lead.tool as Kind)) this.showSite(lead.tool as SiteKind);
    }
    else if (lead === 'trail') { this.offer('defence', 'gun')(); const at = this.trailhead(); if (at) rig.goTo(at[0], at[1], 24); }
    else if (lead === 'towers') {
      const plain = this.host.sim.goal?.id === 'refit' ? this.host.sim.structs.find((o) => o && o.kind in WEAPONS && o.level >= FORM_FROM && !o.form) : null, s = plain ?? this.weakest();
      if (s) { rig.goTo(s.x, s.z, 24); this.select(s.id); } else this.offer('defence', null)();
    } else if (lead === 'hive') this.showHive();
    else if (lead === 'city') this.showCity();
    else rig.setLevel('sector');
  }

  /** Moves the map to the best ground for a new site, and says if a road is needed first. */
  private showSite(kind: SiteKind) {
    const { sim, world } = this.host, at = sim.bestSite(kind);
    if (!at) return;
    world.rig.goTo(at.x + 1, at.z + 1, 24);
    if (sim.roadNear(at.x, at.z, 2) < 0) this.say(`This is the best place for a ${kind}. Bring a road to it first.`, 'info');
  }

  /** Where the pink trail first comes near a road, which is as far out as a tower can stand. */
  private trailhead(): [number, number] | null {
    const { sim } = this.host, i = sim.routes()[0]?.find((t) => sim.roadNear(t % N, Math.floor(t / N), 1) >= 0);
    return i === undefined ? null : [i % N, Math.floor(i / N)];
  }

  /** The tower that is cheapest to improve now, if there is one. */
  private weakest(): Struct | null {
    const { sim } = this.host;
    let weak: Struct | null = null;
    for (const s of sim.structs) if (s && s.kind in WEAPONS && s.level < MAX_TOWER && !sim.towerWait(s) && !sim.short(...sim.towerMaterial(s)) && (!weak || sim.towerCost(s) < sim.towerCost(weak))) weak = s;
    return weak;
  }

  /** Opens a tray with one tool in hand. */
  private offer(group: string, tool: Tool | null) { return () => { this.select(-1); this.group = group; this.pickTool(tool); }; }

  /** One suggestion at a time, most pressing first. */
  private advice(): string {
    const { sim } = this.host;
    let darkAt: [number, number] | null = null, dryAt: [number, number] | null = null;
    let towers = 0, dark = 0, dry = 0, walls = 0;
    const plots = [0, 0, 0, 0];
    const kinds: Partial<Record<Kind, number>> = {};
    for (const s of sim.structs) {
      if (!s) continue;
      kinds[s.kind] = (kinds[s.kind] ?? 0) + 1;
      if (s.kind in WEAPONS) { towers++; if (s.power <= 0) { dark++; darkAt = [s.x, s.z]; } if (sim.usesAmmo(s) && s.ammo < 0.1) { dry++; dryAt = [s.x, s.z]; } }
      if (s.kind === 'wall') walls++;
    }
    for (let i = 0; i < sim.zone.length; i++) if (sim.zone[i] && !sim.at[i]) plots[sim.zone[i]]++;
    this.lead = darkAt;
    if (dark) return `${dark} ${dark === 1 ? 'tower has' : 'towers have'} no power and cannot fire. Connect them by road to a plant.`;
    this.lead = dryAt;
    if (dry) return `${dry} ${dry === 1 ? 'tower is' : 'towers are'} out of ammo. ${sim.policies.curfew || sim.traffic.flow > 0.8 ? 'A depot closer to them would help.' : 'Traffic is holding up deliveries: try a siege curfew or an avenue.'}`;
    this.lead = null;
    if (sim.attacking) return sim.focus ? 'Towers in reach are firing on your mark.' : sim.focusWait > 0 ? `You can mark again in ${Math.ceil(sim.focusWait)}s, and build while you wait.` : towers ? (this.contact ? 'Tap the horde to mark a spot. Towers in reach fire much faster at it.' : 'The horde is on its way along the pink trail. There is still time to build.') : 'You have no towers. Build one beside a road, near the pink trail.';
    if (sim.money < 0) return 'You are in debt, so towers fire slowly. Clear buildings that cost too much to run.';
    const goal = sim.goal?.id;
    // The goal already says what these tips would.
    if (sim.demandPower > sim.supply - 1 && goal !== 'power') { this.lead = this.offer('power', 'turbine'); return 'The town is out of power, so it has stopped growing. Add a turbine or a coal plant.'; }
    if (sim.dark > 3 && goal !== 'power') return `${sim.dark} buildings are dark. Their roads do not reach a plant with power to spare.`;
    if (towers < 3 && goal !== 'trail' && goal !== 'power') {
      this.lead = this.trailhead();
      return 'The pink trail is the way the horde will come. Put towers beside it, near your roads.';
    }
    const rebuild = sim.rebuildCost;
    if (rebuild && rebuild <= sim.money) {
      this.lead = () => { this.say(`Rebuilt ${sim.rebuild()}.`, 'good'); this.refresh(); };
      return `Tap here to rebuild the defences you lost, for ${money(rebuild)}.`;
    }
    if (sim.charterOffer && goal !== 'charter') { this.lead = () => this.showCity(); return `Your city can adopt a charter: ${sim.charterOffer[0].name} or ${sim.charterOffer[1].name}. Tap here to choose.`; }
    if (sim.siege > 0) {
      // Money in the bank stops nothing. Speak up after a loss, or when several upgrades could be paid for.
      const weak = this.weakest();
      const hurt = (sim.report?.lost ?? 0) > 0;
      if (weak && sim.money > sim.towerCost(weak) * (hurt ? 1.5 : 4)) {
        const { id, x, z } = weak;
        this.lead = () => { this.host.world.rig.goTo(x, z, 24); this.select(id); };
        return `You have ${money(Math.floor(sim.money))} to spend. Improve your towers before siege ${sim.siege + 1}.`;
      }
      // Towers that wait only for timber or stone, with nothing to bring it in.
      const held = sim.structs.find((s) => s && s.kind in WEAPONS && s.level < MAX_TOWER && !sim.towerWait(s) && sim.short(...sim.towerMaterial(s)));
      if (!weak && held) {
        const kind = sim.towerMaterial(held)[0] > sim.timber ? 'sawmill' : 'quarry';
        if (!kinds[kind] && !sim.locked(kind) && goal !== kind && sim.money > KINDS[kind].cost) {
          this.lead = () => { this.offer('resources', kind)(); this.showSite(kind); };
          return `Your towers need ${SITES[kind].makes} to improve. Tap here to build a ${kind}.`;
        }
      }
      if (hurt && !weak && sim.money > 1500) { this.lead = this.offer('defence', null); return `You have ${money(Math.floor(sim.money))} to spend. Add more towers along the pink trail before siege ${sim.siege + 1}.`; }
    }
    if (sim.cutOff > 3) return `${sim.cutOff} homes cannot reach any work by road. Join up your streets.`;
    const idle = sim.structs.find((s) => s && isSite(s.kind) && sim.brings(s) < 0.1);
    if (idle) { this.lead = [idle.x, idle.z]; return `A ${idle.kind} is bringing nothing in. It needs power, and a road to the city hall or a warehouse.`; }
    if (sim.traffic.flow < 0.6) return 'Traffic is jammed, which costs you income. Widen the red roads into avenues.';
    if (sim.hive.climb > 0.05 && !kinds.arc) return 'Climbers go straight over walls. Arc towers behind the wall catch them.';
    if (sim.siege > 0 && walls < 5) return 'Walls make the horde bunch up. Build them inside your towers\u2019 range.';
    if (!sim.marchProblem()) { this.lead = () => this.showCity(); return 'You are ready to march on the Maw. Tap here.'; }
    if (sim.hive.open && !sim.won) {
      const [x, z] = sectorCentre(HIVE_SECTOR);
      this.lead = [x, z];
      return 'Bring towers, power and ammo within range of the heart. It heals if you leave it alone, and takes less harm during a siege.';
    }
    const lone = sim.structs.find((s) => (s?.kind === 'outpost' || s?.kind === 'camp') && sim.traffic.supplyRate(sim, s) <= 0);
    if (lone) { this.lead = [lone.x, lone.z]; return `Your ${lone.kind === 'camp' ? 'camp' : 'outpost'} in ${SECTOR_DEFS[sectorAt(lone.x, lone.z)].name} needs a road from the city.`; }
    if (sim.claims && sim.money > 2500 && goal !== 'outpost') { this.lead = () => this.host.world.rig.setLevel('sector'); return 'You can afford an outpost. Tap here for the map, then tap a neighbouring sector.'; }
    const w = sim.want;
    {
      const hungry = 12 + sim.people * 0.02, home = plots[Z.Home] < 6 && w.home > hungry && goal !== 'homes' && goal !== 'city', work = plots[Z.Work] < 6 && w.work > hungry && goal !== 'income', shop = plots[Z.Shop] < 6 && w.shop > hungry;
      // First things first: a new town needs power and towers before it needs to grow.
      if (goal === 'power' || goal === 'trail') return '';
      if (home && (w.home >= w.work || !work) && (w.home >= w.shop || !shop)) { this.lead = this.offer('zones', 'zoneHome'); return 'People want to move in. Zone more homes beside a road.'; }
      if (work && (w.work >= w.shop || !shop)) { this.lead = this.offer('zones', 'zoneWork'); return 'People need work. Zone some industry, away from homes.'; }
      if (shop) { this.lead = this.offer('zones', 'zoneShop'); return 'People want shops. Zone some beside a road.'; }
    }
    if (sim.siege > 0 && TECHS.some((t) => !sim.techProblem(t.id))) { this.lead = () => this.showCity(); return 'You can afford new research. Tap here.'; }
    if (sim.siege > 0 && sim.siege < 9 && sim.money > 700 && towers < 30) return 'Tap a tower to improve it, or add more along the pink trail.';
    if (sim.early && towers > 2) { this.lead = () => this.showHive(); return 'Feeling ready? Tap here to call the siege early. You are paid for the days you skip, and the reward is larger.'; }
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
        html += `<div class="cards ${g.tools.length > 4 ? 'many' : ''} ${g.tools.length > 6 ? 'rows' : ''}">${g.tools.map((c) => {
          const d = want[c.tool];
          const bar = d ? `<meter-bar title="Demand"><i style="--c:${d[1]};width:${Math.round(Math.max(0, Math.min(1, d[0] / (30 + sim.people * 0.15))) * 100)}%"></i></meter-bar>` : '';
          const wait = sim.locked(c.tool);
          return `<button data-tool="${c.tool}" class="${this.tool === c.tool ? 'on' : ''}" ${wait ? 'disabled' : ''}>${icon(c.icon)}${c.name}<small>${wait || c.note}</small>${bar}</button>`;
        }).join('')}</div>`;
      const c = this.tool ? cardFor(this.tool) : null;
      const line = this.planText ?? {
        text: c ? `${c.help}${this.tool === 'road' ? ` ${c.note}.` : ''}${DRAWN.has(c.tool) ? ' Two fingers move the map.' : ''}` : this.group === 'zones' ? 'The bars show what the city wants most.' : this.group === 'resources' ? this.stock() : 'Pick one, then tap the map to place it.', bad: false,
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

  /** What is in store and what comes in, in one line. */
  private stock(): string {
    const { sim } = this.host, row = (m: Material) => `${Math.floor(sim[m])} ${m}, +${sim.haul[m].toFixed(1)} a day`;
    return `${row('timber')}. ${row('stone')}. ${sim.ore >= 1 || sim.haul.ore ? `${row('ore')}. ` : ''}${sim.sales >= 1 ? `Stores are full, so the rest is sold for ${money(sim.sales)} a day` : `Room for ${sim.room} of each`}.`;
  }

  private structCard(s: Struct): string {
    const { sim } = this.host, def = KINDS[s.kind], lines: string[] = [];
    if (isZoned(s.kind)) {
      if (s.kind === 'home') lines.push(`${sim.residents(s)} people live here.`);
      const why = sim.growthBlock(s);
      lines.push(why ? `${why}.` : 'Ready to grow when there is demand.');
    }
    const make = Math.round(sim.output(s) * 10) / 10, use = Math.round(sim.usage(s) * 10) / 10;
    if (make) lines.push(`Makes ${make} power.`);
    const fires = s.kind in WEAPONS;
    if (def.power) lines.push(s.power <= 0 ? `Needs ${use} power and has none, so it cannot ${fires ? 'fire' : 'work'}.` : isService(s.kind) ? s.power > 0.5 ? `Uses ${use} power.` : `Only ${Math.round(s.power * 100)}% powered, and it needs more than half to work.` : s.power < 0.99 ? `Only ${Math.round(s.power * 100)}% powered, so it ${fires ? 'fires' : 'works'} slowly.` : `Uses ${use} power.`);
    if (sim.usesAmmo(s)) {
      lines.push(`Ammo ${Math.round(s.ammo * 100)}%.`);
      if (sim.traffic.supplyRate(sim, s) <= 0) lines.push('No depot can reach it by road.');
    }
    if (s.kind === 'shop' && s.power > 0) { const t = sim.trade(s); lines.push(`Trade ${Math.round(t * 100)}%${t < 0.7 ? ': too few shoppers can reach it' : t > 1.1 ? ': a busy spot' : ''}.`); }
    if (sim.upkeep(s) >= 1) lines.push(`Costs $${Math.round(sim.upkeep(s))} a day.`);
    const form = sim.form(s);
    if (form) lines.unshift(form.text);
    if (fires && sim.cover[s.z * N + s.x] & 16) lines.push('A watchtower helps it reach further.');
    if (s.kind === 'watch') { const n = sim.structs.filter((o) => o && o.kind in WEAPONS && sim.cover[o.z * N + o.x] & 16 && Math.hypot(o.x - s.x, o.z - s.z) <= WATCH.radius).length; lines.push(`Helps ${n} ${n === 1 ? 'tower' : 'towers'} reach ${Math.round((WATCH.range - 1) * 100)}% further.`); }
    if (s.kind === 'battery') lines.push(`${Math.round(s.ammo * 100)}% full. ${s.ammo < 1 ? 'It fills when there is power to spare. ' : ''}Lends towers up to ${BATTERY.power} power when there is too little.`);
    if (s.kind === 'barracks') { const n = sim.troops.filter((t) => t.home === s.id).length; lines.push(sim.attacking ? `${n} of its ${SQUAD.men} soldiers still stand.` : `Sends out ${SQUAD.men} soldiers in each siege. They train as better towers open.`); }
    if (s.kind === 'depot') lines.push(s.power > 0 ? 'Sends ammo to every tower it can reach by road.' : 'Closed: it has no power.');
    if (isSite(s.kind)) {
      const n = sim.landOf(s), brings = sim.brings(s);
      lines.push(brings ? `${SITES[s.kind].makes ? 'Brings in' : 'Earns'} ${yields(s.kind, brings)} a day from ${n} ${n === 1 ? 'tile' : 'tiles'} of ${TERRAIN[s.kind]}.` : n ? `Works ${n} ${n === 1 ? 'tile' : 'tiles'} of ${TERRAIN[s.kind]}, but nothing is coming in.` : `No free ${TERRAIN[s.kind]} left in reach.`);
      if (s.power > 0 && n && !brings) lines.push('No road leads from here to the city hall or a warehouse.');
    }
    if (s.kind === 'farm') {
      const homes = [...sim.around('farm', s.x, s.z)].filter((i) => sim.at[i] && sim.structs[sim.at[i] - 1]!.kind === 'home').length;
      lines.push(`Fresh food adds ${FARM.appeal * 100}% appeal to homes within reach: ${homes} so far.`);
    }
    if (s.kind === 'mine') lines.push(`You have ${Math.floor(sim.ore)} ore. A foundry or a market can use it.`);
    if (s.kind === 'foundry') {
      const hit = Math.round((sim.shot - 1) * 100), all = sim.structs.filter((o) => o?.kind === 'foundry').length;
      if (s.power > 0 && sim.traffic.haulRate(sim, s) <= 0) lines.push('No road leads from here to the city hall or a warehouse, so no ore can reach it.');
      else lines.push(`Uses ${FOUNDRY.ore} ore a day. You have ${Math.floor(sim.ore)}, with ${sim.haul.ore.toFixed(1)} coming in.`, hit ? `Guns and mortars hit ${hit}% harder${all > 1 ? ` with all your foundries, and ${FOUNDRY.most} is the most that count` : ''}.` : 'With ore and power, guns and mortars would hit harder.');
    }
    if (s.kind === 'home') {
      const near = (bit: number) => (sim.cover[s.z * N + s.x] & bit) > 0, a = Math.round(sim.appeal(s) * 100);
      const has = [sim.traffic.shopNear(sim.roadNear(s.x, s.z)) && 'shops', near(1) && 'a park', near(2) && 'a fire station', near(4) && 'a clinic', near(8) && 'a farm'].filter(Boolean) as string[];
      const dirty = sim.waste[s.z * N + s.x] * APPEAL.waste > 0.05;
      lines.push(`Appeal ${a}%${has.length ? `, thanks to ${has.join(', ').replace(/, ([^,]*)$/, ' and $1')}` : ''}${dirty ? `${has.length ? ',' : ''} but pollution lowers it` : ''}. More appeal means more income${s.level === 4 ? ', and people in landmarks pay the most' : ''}.`);
    }
    if (isService(s.kind) && SERVICES[s.kind].radius) {
      const homes = [...sim.around(s.kind, s.x, s.z)].filter((i) => sim.at[i] && sim.structs[sim.at[i] - 1]!.kind === 'home').length;
      lines.push(`Reaches ${homes} ${homes === 1 ? 'home' : 'homes'}.`);
      if (s.kind === 'fire') lines.push(`Mends ${(FIRE_MEND * 100).toFixed(1)}% a second in a siege.`);
      if (s.kind === 'clinic') lines.push('Homes lost in its reach fill up again after the siege, if it still stands.');
    }
    if (s.kind === 'school') lines.push(`Research costs ${Math.round(SCHOOL.off * 100)}% less.`);
    if (s.kind === 'market') lines.push(`Charges $${MARKET.buy} a load and pays $${MARKET.sell}. ${this.stock()}`);
    if (s.kind === 'warehouse') lines.push(`Room for ${STORE.warehouse} of each material. ${this.stock()}`);
    if (s.kind === 'wall') lines.push('Holds back anything that cannot climb.');
    if (s.kind === 'gate') lines.push('Lets traffic through. Weaker than a wall.');
    if (s.kind === 'hall') lines.push('If it falls, the city falls.');
    if (s.kind === 'camp') lines.push('Lets you build mines, farms and towers in this sector, and keeps the blight out. It becomes an outpost once you can found one. Without it, everything here stands idle.');
    if (s.kind === 'outpost') lines.push('Holds this sector for you.');
    lines.push(`Condition ${Math.ceil((s.hp / s.max) * 100)}%.`);
    const tower = s.kind in WEAPONS, cost = sim.towerCost(s);
    const wait = tower ? sim.towerWait(s) : '';
    if (wait && s.level < 5) lines.push(`${wait}.`);
    const [timber, stone] = tower && !wait ? sim.towerMaterial(s) : [0, 0], lack = sim.short(timber, stone);
    if (lack) lines.push(`${lack.replace('That needs', 'The next level needs')}. ${timber > sim.timber ? 'A sawmill' : 'A quarry'} brings in more.`);
    const improve = tower && !wait ? `<button class="btn" data-do="improve" ${sim.money < cost || lack ? 'disabled' : ''}>Improve: ${price(cost, timber, stone)}</button>` : '';
    if (tower && s.level < MAX_TOWER && !wait) lines.push(`Next level: +${Math.round((TOWER_UP.damage / (1 + (s.level - 1) * TOWER_UP.damage)) * 100)}% damage, +${(TOWER_UP.range * (s.kind === 'mortar' ? 2 : 1)).toFixed(1)} reach, a little more power.`);
    const refits = tower && s.level >= FORM_FROM ? FORMS[s.kind as keyof typeof FORMS].map((f, k) => s.form === k + 1 ? '' : `<button class="btn plain refit" data-do="form:${k + 1}" ${sim.formProblem(s, k + 1) ? 'disabled' : ''}><b>${s.form ? 'Change to' : 'Make it a'} ${f.name.toLowerCase()}, ${money(f.cost)}</b><small>${f.text}</small></button>`).join('') : '';
    if (tower && s.level < FORM_FROM) lines.push(`At level ${FORM_FROM} it can become a ${FORMS[s.kind as keyof typeof FORMS].map((f) => f.name.toLowerCase()).join(' or a ')}.`);
    const same = tower && !wait ? sim.structs.filter((o) => o && o.kind === s.kind && o.level === s.level).length : 0;
    const can = Math.floor(Math.min(sim.money / cost, timber ? sim.timber / timber : Infinity, stone ? sim.stone / stone : Infinity)), some = Math.min(same, Math.max(1, can));
    const all = same > 1 ? `<button class="btn plain" data-do="all" ${can < 1 ? 'disabled' : ''}>Improve ${same <= can ? 'all ' : ''}${some}: ${price(cost * some, timber * some, stone * some)}</button>` : '';
    const deals = s.kind === 'market' ? (['timber', 'stone', ...(sim.ore >= 1 || sim.haul.ore || sim.structs.some((o) => o?.kind === 'foundry') ? ['ore' as const] : [])] as Material[]).flatMap((m) => [1, -1].map((way) => {
      const n = MARKET.lot, off = !sim.trading || (way > 0 ? sim.money < n * MARKET.buy || sim[m] + n > sim.room : sim[m] < n);
      return `<button class="btn plain" data-do="deal:${m}:${way * n}" ${off ? 'disabled' : ''}>${way > 0 ? 'Buy' : 'Sell'} ${n} ${m}, ${money(n * (way > 0 ? MARKET.buy : MARKET.sell))}</button>`;
    })).join('') : '';
    const next = tower ? '<button class="btn plain" data-do="next">Next tower</button>' : '';
    const fixed = s.kind === 'hall' || s.kind === 'outpost';
    return `<div class="info" style="padding:2px 4px"><header><h2>${form?.name ?? def.name}${isZoned(s.kind) || tower ? `, level ${s.level}` : s.kind === 'wall' || s.kind === 'gate' ? (s.level > 1 ? ', stone' : ', timber') : ''}</h2><button data-do="close" aria-label="Close">${icon('close')}</button></header>
      <p>${lines.join(' ')}</p>${fixed ? '' : `<div class="actions${deals ? ' deals' : ''}">${deals}${improve}${refits}${all}${next}<button class="btn plain" data-do="clear">Clear it, get ${money(sim.refund(s))}</button></div>`}</div>`;
  }

  private sectorCard(s: number): string {
    const { sim } = this.host, d = SECTOR_DEFS[s], o = sim.owners[s];
    if (sim.camps.has(s) && sim.claimProblem(s)) {
      const n = sim.structs.filter((t) => t && isSite(t.kind) && sectorAt(t.x, t.z) === s).length;
      return `<div class="info" style="padding:2px 4px"><header><h2>${d.name}</h2><button data-do="close" aria-label="Close">${icon('close')}</button></header>
        <p>Your mining camp, with ${n || 'no'} ${n === 1 ? 'site' : 'sites'}. ${d.trait}. ${sim.claimProblem(s)}.</p><div class="actions"><button class="btn" data-do="visit">Go there</button></div></div>`;
    }
    // Before outposts open, small camps can go next door.
    if (o === Owner.None && !sim.camps.has(s) && !sim.claims && !sim.won && (sim.siege < BREAKOUT || sim.campRoom > 0) && sim.nextDoor(s)) {
      const no = sim.campProblem(s), { cost, road } = sim.campPlan(s);
      return `<div class="info" style="padding:2px 4px"><header><h2>${d.name}</h2><button data-do="close" aria-label="Close">${icon('close')}</button></header>
        <p>Unclaimed. ${d.trait}. ${no ? `${no}.` : `A camp here comes with ${road.length} tiles of road, and has room for sites and towers but no homes.${sectorsTouch(s, HIVE_SECTOR) ? ' It is next to the hive.' : ''}`}</p><div class="actions"><button class="btn" data-do="camp" ${no ? 'disabled' : ''}>Set up a mining camp, ${money(cost)}</button></div></div>`;
    }
    const why = sim.claimProblem(s);
    const state = o === Owner.City ? 'Yours.' : o === Owner.Hive ? (s === HIVE_SECTOR ? (sim.won ? 'Empty now.' : 'Home of the hive.') : 'Blighted: attacks also start here.') : 'Unclaimed.';
    const act = o === Owner.City ? '<button class="btn" data-do="visit">Go there</button>'
      : s === HIVE_SECTOR && !sim.won ? '' : `<button class="btn" data-do="claim" ${why ? 'disabled' : ''}>${o === Owner.Hive ? 'Burn out the blight' : 'Build an outpost'}, ${money(sim.claimCost(s))}</button>`;
    return `<div class="info" style="padding:2px 4px"><header><h2>${d.name}</h2><button data-do="close" aria-label="Close">${icon('close')}</button></header>
      <p>${state} ${d.trait}.${o !== Owner.City && why ? ` ${why}.` : ''}</p><div class="actions">${act}</div></div>`;
  }

  private drawLabels() {
    const { world, sim } = this.host, show = world.rig.sectorMix;
    const els = $('#labels').children;
    if (show < 0.05) { for (const e of els) (e as HTMLElement).hidden = true; return; }
    const labels = world.sectorLabels(), room = Math.hypot(labels[1].x - labels[0].x, labels[1].y - labels[0].y);
    // On a small screen a name wraps inside its own sector instead of running into the next one.
    $('#labels').style.setProperty('--room', `${Math.max(56, room - 4).toFixed(0)}px`);
    $('#labels').classList.toggle('tight', room < 110);
    for (const l of labels) {
      const e = els[l.s] as HTMLElement, o = sim.owners[l.s];
      e.hidden = false;
      e.style.opacity = String(show);
      e.style.transform = `translate(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px) translate(-50%, -50%)`;
      const sub = o === Owner.City ? `${sim.peopleIn(l.s).toLocaleString('en')} people` : o === Owner.Hive ? (l.s === HIVE_SECTOR ? 'hive' : 'blighted') : sim.camps.has(l.s) ? 'mining camp' : l.s === LAIR.sector ? 'sleeping lair' : sim.nextDoor(l.s) ? 'unclaimed' : '';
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
    m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Dialog">${html}</div>`;
    m.firstElementChild!.setAttribute('aria-label', m.querySelector('h2')?.textContent ?? 'Dialog');
    m.hidden = false;
    m.scrollTop = 0;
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
      <p>Hold one small zone against the hive for ${BREAKOUT} sieges. Then break out, cross the map and kill it.</p>
      <ul><li>Drag to move, pinch to zoom, twist to turn. Zoom right out to see the sectors.</li>
      <li>The pink trail shows where the horde will come. Put towers beside it, near a road.</li>
      <li>Roads carry power to your towers, and ammo from the city hall.</li>
      <li>Goals under the siege bar show you what to do next, and pay a reward.</li>
      <li>The hive answers whatever hurts it most. Mix your defences.</li></ul>
      <button class="btn" data-m="close">Start building</button>`, () => {});
  }

  private traits(now: Record<Trait, number>, was?: Record<Trait, number>): string {
    const names: [Trait, string][] = [['climb', 'Climbers'], ['shell', 'Shellbacks'], ['run', 'Runners'], ['ground', 'Grounded']];
    const rows = names.map(([t, n]) => {
      const a = Math.round(now[t] * 100), up = was && a > Math.round(was[t] * 100) ? '+' : '', d = was ? a - Math.round(was[t] * 100) : 0;
      if (!a && !d) return '';
      return `<div class="trait"><span>${n}</span><div class="gauge"><i style="width:${a}%"></i></div><b>${a}%</b></div>${d ? `<small>${up}${d} since the last siege</small>` : ''}`;
    }).join('');
    return rows && `<div class="list">${rows}</div>`;
  }

  /** Research, policies and the strike, all in one place. */
  private showCity() {
    const { sim } = this.host, next = AGES[sim.age + 1];
    const row = (id: string, name: string, text: string, right: string, off: boolean, on = false) =>
      `<button data-m="${id}" class="${on ? 'on' : ''}" ${off ? 'disabled' : ''}><span>${name}<small>${text}</small></span><em>${right}</em></button>`;
    const why = sim.marchProblem();
    this.open(`${this.head(AGES[sim.age].name)}
      <p>${next ? `Becomes a ${next.name.toLowerCase()} at ${next.people.toLocaleString('en')} people, which opens more research.` : 'All research is open.'}</p>
      ${this.charters()}
      <h3>Policies</h3><div class="list">${POLICIES.map((p) => { const no = sim.policyProblem(p.id); return row(`p:${p.id}`, p.name, no || p.text, sim.policies[p.id] ? 'On' : 'Off', !!no, sim.policies[p.id]); }).join('')}</div>
      <h3>Research</h3><div class="list">${TECHS.map((t) => {
        const has = sim.techs.has(t.id), no = sim.techProblem(t.id);
        return row(`t:${t.id}`, t.name, t.text, has ? 'Known' : sim.age < t.age || sim.siege < t.wave ? no : money(sim.techCost(t.id)), !!no, has);
      }).join('')}</div>
      <h3>The hive</h3>
      <p>${sim.won ? 'It is dead.' : sim.hive.open
        ? `${sim.hive.hearts} of ${HIVE_HEARTS} hearts still beat. The one in front has ${Math.ceil((sim.hive.heart / HEART_HP) * 100)}% left. It takes most harm between sieges, so build towers in the Maw that can reach it.`
        : `Kill it to win. March into the Maw, bring your towers up to the nest and break its ${HIVE_HEARTS} hearts. Each one that bursts sets off a furious siege.${why ? ` ${why}.` : ''}`}</p>
      ${sim.won || sim.hive.open ? '' : `<button class="btn hive" data-m="march" ${why ? 'disabled' : ''}>March on the Maw, ${money(MARCH_COST)}</button>`}`, (a) => {
      if (a === 'march') { this.closeModal(); const no = sim.march(); if (no) this.say(no, 'bad'); else this.host.world.rig.goTo(...sectorCentre(HIVE_SECTOR), 50); return; }
      const top = $('#modal').scrollTop, [kind, id] = a.split(':');
      if (kind === 'p') { const no = sim.setPolicy(id as PolicyId, !sim.policies[id as PolicyId]); if (no) this.say(no, 'bad'); }
      if (kind === 'c') { const no = sim.takeCharter(id); if (no) this.say(no, 'bad'); }
      if (kind === 't') { const no = sim.research(id as TechId); if (no) this.say(no, 'bad'); }
      this.showCity();
      $('#modal').scrollTop = top;
    });
  }

  /** The choice on offer, and those already made. */
  private charters(): string {
    const { sim } = this.host, offer = sim.charterOffer, taken = CHARTERS.flatMap((c) => c.pair).filter((c) => sim.charters.has(c.id));
    if (!offer && !taken.length) return '';
    return `<h3>Charters</h3>${offer ? `<p>Choose one. It lasts for good, and the other is gone.</p><div class="list">${offer.map((c) => `<button data-m="c:${c.id}"><span>${c.name}<small>${c.text}</small></span><em>Choose</em></button>`).join('')}</div>` : ''}
      ${taken.length ? `<p>${taken.map((c) => `<b>${c.name}.</b> ${c.text}.`).join(' ')}</p>` : ''}`;
  }

  /** In plain words: what fell, where, and what went wrong with the towers. */
  private why(): string {
    const { sim } = this.host, { fallen, worst } = this, out: string[] = [];
    if (fallen.some(([k]) => k !== 'hall')) {
      const names: Partial<Record<Kind, [string, string]>> = { home: ['home', 'homes'], shop: ['shop', 'shops'], work: ['factory', 'factories'], gun: ['gun tower', 'gun towers'], arc: ['arc tower', 'arc towers'], mortar: ['mortar', 'mortars'], turbine: ['turbine', 'turbines'], gate: ['gate', 'gates'] };
      const count = new Map<string, number>();
      let x = 0, z = 0;
      for (const [k, a, b] of fallen) { count.set(k, (count.get(k) ?? 0) + 1); x += a; z += b; }
      const hall = sim.structs.find((s) => s?.kind === 'hall'), dx = x / fallen.length - (hall?.x ?? N / 2), dz = z / fallen.length - (hall?.z ?? N / 2);
      const side = Math.hypot(dx, dz) < 5 ? 'in the middle of town' : Math.abs(dx) > Math.abs(dz) * 2 ? (dx > 0 ? 'in the east' : 'in the west') : Math.abs(dz) > Math.abs(dx) * 2 ? (dz > 0 ? 'in the south' : 'in the north') : `in the ${dz > 0 ? 'south' : 'north'}-${dx > 0 ? 'east' : 'west'}`;
      const list = [...count].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${n} ${(names[k as Kind] ?? [KINDS[k as Kind].name.toLowerCase(), KINDS[k as Kind].name.toLowerCase()])[n === 1 ? 0 : 1]}`);
      out.push(`The worst losses were ${side}: ${list.join(', ')}.`);
    }
    const towers = sim.structs.filter((s) => s && s.kind in WEAPONS).length + fallen.filter(([k]) => k in WEAPONS).length, { sent } = sim.progress;
    if (fallen.length > 5) {
      out.push(`${towers} ${towers === 1 ? 'tower' : 'towers'} faced ${sent.toLocaleString('en')} creatures.`);
      if (sim.money > 2000) out.push(`You still had ${money(Math.floor(sim.money))} to spend.`);
    }
    if (worst.dark) out.push(`At one point ${worst.dark} ${worst.dark === 1 ? 'tower' : 'towers'} had no power.`);
    if (worst.dry) out.push(`At one point ${worst.dry} ${worst.dry === 1 ? 'tower was' : 'towers were'} out of ammo.`);
    return out.join(' ');
  }

  private showWon() {
    const { sim } = this.host;
    this.open(`<h2>The hive is dead</h2>
      <p class="big">${sim.siege} sieges</p>
      <p>That is how long your city held, over ${Math.floor(sim.time / DAY) + 1} days. All ${HIVE_HEARTS} hearts are broken, the last horde has crumbled, and ${sim.people.toLocaleString('en')} people are here to see the sun come up.</p>
      <p>You hold ${sim.owners.filter((o) => o === Owner.City).length} of ${sim.owners.length} sectors. The rest of the map, the Maw included, is yours to settle.</p>
      <div class="actions"><button class="btn" data-m="close">Keep building in peace</button><button class="btn plain" data-m="new">Start a new town</button></div>`, () => { this.closeModal(); this.host.newTown(); });
  }

  private showHive() {
    const { sim } = this.host;
    const extra = Math.round(sim.wasteShare * 100);
    this.open(`${this.head('What the hive knows')}
      ${sim.nextName && !sim.won ? `<p><b>${sim.attacking ? 'Now' : 'Coming next'}: ${sim.nextName}.</b> ${sim.omen?.text ?? 'Bigger than usual.'}</p>` : ''}      <p>${sim.hive.note}</p>
      <p><b>Specially bred for the next horde</b></p>${this.traits(sim.hive) || '<p>Nothing special yet.</p>'}
      <p>Climbers cross walls. Shellbacks shrug off guns. Runners outpace mortars. Grounded ones ignore most of an arc tower. Share the work evenly and it learns nothing.</p>
      ${this.rare()}
      <p>${sim.attacking ? 'This siege brought' : 'The next siege brings'} about ${(sim.attacking ? sim.progress.sent : sim.nextSize).toLocaleString('en')} creatures. Your city\u2019s waste adds ${extra}% to that.${!sim.attacking && sim.gorged >= 0.05 ? ` It is still full from the last siege, so ${Math.round(sim.gorged * 100)}% stay home.` : ''}</p>
      <div class="actions"><button class="btn" data-m="close">Back to the city</button>
      ${sim.attacking || sim.won ? '' : `<button class="btn plain" data-m="now">Start the siege now${sim.earlyIncome ? `, get ${money(sim.earlyIncome)}` : ''}</button>`}</div>`, () => {
      this.closeModal();
      sim.callSiege();
    });
  }

  /** The kinds that come whatever the city does, counted if a watchtower can see them. */
  private rare(): string {
    const { sim } = this.host, size = sim.attacking ? sim.progress.sent : sim.nextSize;
    const rows = sim.won ? [] : RARE.map((r, k) => ({ r, n: Math.round(sim.rareShares[k] * size) })).filter((o) => o.n > 0);
    if (!rows.length) return '';
    return `<p><b>Also on the way</b></p><p>${rows.map(({ r, n }) => `<b>${sim.scouting ? `About ${n} ${r.name.toLowerCase()}` : r.name}.</b> ${r.text}`).join('</p><p>')}</p>${sim.scouting ? '' : '<p>A working watchtower would tell you how many.</p>'}`;
  }

  private showMenu() {
    const { world, sound } = this.host;
    this.open(`${this.head('Menu')}<div class="menu">
      <button class="btn plain" data-m="help">How to play</button>
      <button class="btn plain" data-m="new">Start a new town</button></div>
      <p><b>Sound</b></p><div class="pick two" role="group" aria-label="Sound">
        <button data-m="a-sound" aria-pressed="${sound.sound}">Effects ${sound.sound ? 'on' : 'off'}</button><button data-m="a-music" aria-pressed="${sound.music}">Music ${sound.music ? 'on' : 'off'}</button></div>
      <p><b>Art style</b></p><div class="pick three" role="group" aria-label="Art style">${(Object.keys(STYLES) as StyleId[]).map((k) =>
        `<button data-m="s-${k}" aria-pressed="${k === world.style}">${STYLES[k].name}</button>`).join('')}</div>
      <p><b>Graphics</b></p><div class="pick" role="group" aria-label="Graphics">${(['auto', 'high', 'medium', 'low'] as const).map((q) =>
        `<button data-m="g-${q}" aria-pressed="${q === (world.auto ? 'auto' : world.quality)}">${q[0].toUpperCase()}${q.slice(1)}</button>`).join('')}</div>
      <p>${world.auto ? `Auto is using ${world.quality} right now. It adjusts to how well your device keeps up.` : 'Lower settings run cooler and faster.'} The town saves itself in this browser between sieges.</p>
`, (a) => {
      if (a === 'a-sound') { sound.sound = !sound.sound; this.showMenu(); }
      if (a === 'a-music') { sound.music = !sound.music; this.showMenu(); }
      if (a.startsWith('s-')) { world.chooseStyle(a.slice(2) as StyleId); this.showMenu(); }
      if (a.startsWith('g-')) { world.chooseQuality(a.slice(2) as 'auto' | 'high' | 'medium' | 'low'); this.showMenu(); }
      if (a === 'help') this.showWelcome();
      if (a === 'new')
        this.open(`${this.head('Start a new town?')}<p>You will get a new map, and the current town will be lost.</p><div class="actions">
          <button class="btn hive" data-m="yes">Start again</button><button class="btn plain" data-m="close">Keep this town</button></div>`,
          () => { this.closeModal(); this.host.newTown(); });
    });
  }

  /** What surviving this siege has just made possible. */
  private opened(n: number): string {
    const names = [
      ...GROUPS.flatMap((g) => g.tools).filter((c) => UNLOCK[c.tool] === n).map((c) => `${c.name.toLowerCase()}s`.replace('rys', 'ries').replace('kss', 'ks')),
      ...TOWER_WAVE.flatMap((w, level) => (w === n && level > 1 ? [`tower level ${level}${TOWER_MATERIAL[level][1] && !TOWER_MATERIAL[level - 1][1] ? ', which needs stone' : ''}`] : [])),
      ...(CAMP_AT.includes(n) ? [n === CAMP_FROM ? 'a mining camp in a neighbouring sector' : 'another mining camp'] : []),
      ...TECHS.filter((t) => t.wave === n).map((t) => `research: ${t.name.toLowerCase()}`),
    ];
    const goal = n < BREAKOUT ? `${BREAKOUT - n} more ${BREAKOUT - n === 1 ? 'siege' : 'sieges'} until you can break out of the home zone.` : n === BREAKOUT ? 'The home zone held for 25 sieges, and the land around it is open to you. Settle a neighbouring sector, and work your way to the Maw.' : '';
    return `${names.length ? `<p><b>Now open:</b> ${names.join(', ')}.</p>` : ''}${goal ? `<p>${goal}</p>` : ''}`;
  }

  private showReport() {
    const { sim } = this.host, r = sim.report!, cost = sim.rebuildCost;
    const total = r.damage.gun + r.damage.arc + r.damage.mortar || 1, part = (n: number) => Math.round((n / total) * 100);
    const wiped = r.lost > 25 || r.lostPeople > sim.people, clean = !r.lost;
    this.open(`${this.head(r.n === BREAKOUT && !wiped ? 'You have broken out' : `${r.name || `Siege ${r.n}`}: ${clean ? r.walls ? 'held, only walls lost' : 'held, nothing lost' : wiped ? 'town overrun' : 'survived'}`)}
      <p class="${clean ? '' : 'loss'}">${r.lost ? `You lost <b>${r.lost} ${r.lost === 1 ? 'building' : 'buildings'}</b>${r.lostPeople ? `, and <b>${r.lostPeople.toLocaleString('en')} people</b> have fled` : ''}. ${this.why()}` : ''}${wiped ? ' Before the next one, put more powered towers beside the pink trail.' : ''}
      ${r.pay ? `Reward for ${r.lost ? 'a firm defence' : 'losing nothing'}: <b>${money(r.pay)}</b>${r.early ? ', raised for calling it early' : ''}.${r.lost ? ` It would have been ${money(Math.min(CLEAN_PAY.most, CLEAN_PAY.perSiege * r.n) * (r.early ? 1 + CLEAN_PAY.early : 1))} without losses.` : ''}` : ''}${r.relief ? ` Neighbouring towns sent <b>${money(r.relief)}</b> to help you recover.` : ''}${r.left ? ` ${r.left === 1 ? 'One creature was' : `${r.left.toLocaleString('en')} creatures were`} still alive at the end.` : ''}</p>${r.heart ? `<p><b>You survived its fury.</b> ${sim.hive.hearts} of ${HIVE_HEARTS} hearts still beat.</p>` : ''}${this.opened(r.n)}${sim.charterOffer ? this.charters() : ''}
      <p><b>${r.killed.toLocaleString('en')}</b> of ${r.sent.toLocaleString('en')} creatures killed. Guns did ${part(r.damage.gun)}% of the damage, arcs ${part(r.damage.arc)}% and mortars ${part(r.damage.mortar)}%.</p>
      <p><b>How the hive is changing</b></p>${this.traits(r.after, r.before)}
      <p>${sim.hive.note}</p>
      <div class="actions stay">${r.n === BREAKOUT ? '<button class="btn hive" data-m="map">See the whole map</button>' : ''}${cost ? `<button class="btn" data-m="rebuild">Rebuild ${clean && !r.walls ? 'earlier losses' : 'defences'}, ${money(cost)}</button>` : ''}
      <button class="btn ${cost ? 'plain' : ''}" data-m="close">Carry on</button></div>`, (a) => {
      if (a.startsWith('c:')) { const no = sim.takeCharter(a.slice(2)); if (no) this.say(no, 'bad'); this.showReport(); return; }
      if (a === 'map') { this.closeModal(); $('#messages').replaceChildren(); this.host.world.rig.setLevel('sector'); return; }
      const n = sim.rebuild();
      this.closeModal();
      this.say(sim.lost.length ? `Rebuilt ${n}. There was not enough money for the other ${sim.lost.length}.` : `Rebuilt ${n}.`, 'good');
    });
  }

  private showFallen() {
    const { sim } = this.host;
    this.open(`<h2>The city has fallen</h2>
      <p>You held out for ${sim.siege} ${sim.siege === 1 ? 'siege' : 'sieges'} into day ${Math.floor(sim.time / DAY) + 1}. ${this.why()}</p>
      <div class="actions"><button class="btn" data-m="back">Go back to before the siege</button><button class="btn plain" data-m="new">Start a new town</button></div>`, (a) => {
      this.closeModal();
      if (a === 'new' || !this.host.reload()) { this.host.newTown(); return; }
      this.setSpeed(0);
      this.say('Paused, right after your last siege. Change something before you carry on.', 'info');
    });
  }
}
