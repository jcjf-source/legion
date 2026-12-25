import { LAIR, CAMP_FROM, SERVICES, BREAKOUT, HIVE_HEARTS, HOME_SECTOR, MARCH_COST, Owner, TECHS } from './config';
import type { Sim, Struct, Tool } from './sim';

/** Things a player has done that leave no other trace in the town. */
export type Feat = 'focus' | 'clean' | 'lair';

/** Where tapping a goal leads: a tool in hand, the start of the pink trail, a dialog, or the map of sectors. */
export type Lead = { tool: Tool } | 'trail' | 'towers' | 'hive' | 'city' | 'map';

export interface Goal {
  id: string;
  name: string;
  /** What to do, in a few words. */
  text: string;
  /** How far along the town is. The goal is met when `n` reaches `of`. */
  progress(sim: Sim): { n: number; of: number };
  reward: number;
  lead: Lead;
  /** Sieges survived before this goal is offered, and after which it is dropped if it was never met. */
  from?: number;
  /** People the city must once have had before this goal is offered. */
  people?: number;
  until?: number;
}

const flag = (yes: boolean) => ({ n: yes ? 1 : 0, of: 1 });
const doneBy = (sim: Sim, kind: string) => count(sim, 1, (s) => s.kind === kind);
const count = (sim: Sim, of: number, want: (s: Struct) => boolean) => ({ n: sim.structs.filter((s) => s !== null && want(s)).length, of });
const isTower = (s: Struct) => s.kind === 'gun' || s.kind === 'arc' || s.kind === 'mortar';

/**
 * The guided path through the campaign. The player sees the first goal on offer that is not yet met, so a new one can
 * be slotted in anywhere. Ids are kept in saves: never reuse one.
 */
export const GOALS: Goal[] = [
  { id: 'power', name: 'Turn the lights on', text: 'Build turbines or a coal plant beside a road.', reward: 200, lead: { tool: 'turbine' }, until: 3,
    progress: (g) => flag(g.supply >= g.demandPower + 4) },
  { id: 'trail', name: 'Guard the pink trail', text: 'The horde will come this way. Have 3 towers.', reward: 300, lead: 'trail', until: 3,
    progress: (g) => count(g, 3, isTower) },
  { id: 'homes', name: 'Make room for people', text: 'Zone homes beside your roads. Grow to 250 people.', reward: 250, lead: { tool: 'zoneHome' }, until: 6,
    progress: (g) => ({ n: g.people, of: 250 }) },
  { id: 'first', name: 'Survive the first siege', text: 'Tap here to see what is coming, or to start it early.', reward: 200, lead: 'hive', until: 2,
    progress: (g) => flag(g.siege >= 1) },
  { id: 'improve', name: 'Improve two towers', text: 'Tap a tower to raise it to level 2.', reward: 300, lead: 'towers', from: 1, until: 8,
    progress: (g) => count(g, 2, (s) => isTower(s) && s.level >= 2) },
  { id: 'sawmill', name: 'Cut some timber', text: 'Build a sawmill beside the woods, near a road.', reward: 300, lead: { tool: 'sawmill' }, from: 1, until: 10,
    progress: (g) => count(g, 1, (s) => s.kind === 'sawmill') },
  { id: 'park', name: 'Plant a park', text: 'Homes near a park pay more. Put it among them.', reward: 200, lead: { tool: 'park' }, from: 1, until: 12, people: SERVICES.park.people,
    progress: (g) => count(g, 1, (s) => s.kind === 'park') },
  { id: 'income', name: 'Earn $300 a day', text: 'Zone industry and shops. Keep industry away from homes.', reward: 300, lead: { tool: 'zoneWork' }, until: 8,
    progress: (g) => ({ n: Math.max(0, Math.round(g.income)), of: 300 }) },
  { id: 'focus', name: 'Aim your towers', text: 'In the next siege, tap the horde to mark it.', reward: 300, lead: 'hive', from: 1, until: 8,
    progress: (g) => flag(g.feats.has('focus')) },
  { id: 'arc', name: 'Build 2 arc towers', text: 'Leaning on one weapon teaches the hive to resist it.', reward: 400, lead: { tool: 'arc' }, from: 2, until: 10,
    progress: (g) => count(g, 2, (s) => s.kind === 'arc') },
  { id: 'walls', name: 'Hold them back', text: 'Build 8 walls across the trail, within reach of towers.', reward: 300, lead: { tool: 'wall' }, from: 2, until: 8,
    progress: (g) => count(g, 8, (s) => s.kind === 'wall' || s.kind === 'gate') },
  { id: 'quarry', name: 'Break some stone', text: 'Build a quarry by the rocks. Level 3 towers need stone.', reward: 500, lead: { tool: 'quarry' }, from: 3, until: 14,
    progress: (g) => count(g, 1, (s) => s.kind === 'quarry') },
  { id: 'farm', name: 'Plant a farm', text: 'Dark, fertile ground earns steady money, and feeds nearby homes.', reward: 400, lead: { tool: 'farm' }, from: 3, until: 16,
    progress: (g) => count(g, 1, (s) => s.kind === 'farm') },
  { id: 'fire', name: 'Call the fire crews', text: 'A fire station mends what is near it, even in a siege.', reward: 400, lead: { tool: 'fire' }, from: 3, until: 16, people: SERVICES.fire.people,
    progress: (g) => count(g, 1, (s) => s.kind === 'fire') },
  { id: 'research', name: 'Learn something new', text: 'Finish one piece of research.', reward: 400, lead: 'city', from: 2, until: 12,
    progress: (g) => flag(g.techs.size > 0) },
  { id: 'clean', name: 'Lose nothing', text: 'Get through a siege without losing a building.', reward: 500, lead: 'towers', from: 2, until: 15,
    progress: (g) => flag(g.feats.has('clean')) },
  { id: 'mortar', name: 'Build a mortar', text: 'It hits crowds from far off. Put it behind other towers.', reward: 500, lead: { tool: 'mortar' }, from: 4, until: 12,
    progress: (g) => count(g, 1, (s) => s.kind === 'mortar') },
  { id: 'stonewall', name: 'Build in stone', text: 'Draw 10 stone walls. They go over timber ones too.', reward: 500, lead: { tool: 'stonewall' }, from: 5, until: 18,
    progress: (g) => count(g, 10, (s) => (s.kind === 'wall' || s.kind === 'gate') && s.level > 1) },
  { id: 'warehouse', name: 'Store more', text: 'Build a warehouse, so there is room for what you need next.', reward: 500, lead: { tool: 'warehouse' }, from: 7, until: 22,
    progress: (g) => count(g, 1, (s) => s.kind === 'warehouse') },
  { id: 'camp', name: 'Set up a mining camp', text: 'Tap a neighbouring sector on the map. Small camps can go in early.', reward: 800, lead: 'map', from: CAMP_FROM, until: BREAKOUT,
    progress: (g) => flag(g.camps.size > 0 || g.owners.some((o, s) => o === Owner.City && s !== HOME_SECTOR)) },
  { id: 'mine', name: 'Strike ore', text: 'Build a mine on a rust-red seam. A foundry can use it.', reward: 600, lead: { tool: 'mine' }, from: 8, until: 24,
    progress: (g) => count(g, 1, (s) => s.kind === 'mine') },
  { id: 'foundry', name: 'Cast better shells', text: 'A foundry uses ore to make guns and mortars hit harder.', reward: 800, lead: { tool: 'foundry' }, from: 8, until: 28,
    progress: (g) => count(g, 1, (s) => s.kind === 'foundry') },
  { id: 'refit', name: 'Refit a tower', text: 'Tap a level 3 tower and choose what it becomes.', reward: 600, lead: 'towers', from: 7, until: 24,
    progress: (g) => count(g, 1, (s) => s.form > 0) },
  { id: 'watch', name: 'Keep a lookout', text: 'A watchtower lets the towers around it reach further.', reward: 500, lead: { tool: 'watch' }, from: 9, until: 24,
    progress: (g) => doneBy(g, 'watch') },
  { id: 'barracks', name: 'Raise a militia', text: 'A barracks sends out soldiers in every siege. Put it where the horde gets in.', reward: 800, lead: { tool: 'barracks' }, from: 12, until: 30,
    progress: (g) => doneBy(g, 'barracks') },
  { id: 'city', name: 'Become a city', text: 'Grow to 900 people. It opens more research.', reward: 600, lead: { tool: 'zoneHome' }, from: 1, until: 20,
    progress: (g) => ({ n: g.people, of: 900 }) },
  { id: 'clinic', name: 'Look after people', text: 'Homes lost near a clinic fill up again after a siege.', reward: 500, lead: { tool: 'clinic' }, from: 5, until: 20, people: SERVICES.clinic.people,
    progress: (g) => count(g, 1, (s) => s.kind === 'clinic') },
  { id: 'charter', name: 'Adopt a charter', text: 'Choose one of two lasting bonuses.', reward: 400, lead: 'city', from: 5, until: 25,
    progress: (g) => flag(g.charters.size > 0) },
  { id: 'ten', name: 'Survive 10 sieges', text: 'Keep adding and improving towers as the hive grows.', reward: 1000, lead: 'towers', from: 5,
    progress: (g) => ({ n: g.siege, of: 10 }) },
  { id: 'school', name: 'Open a school', text: 'Research costs less with a school in the city.', reward: 600, lead: { tool: 'school' }, from: 7, until: 25, people: SERVICES.school.people,
    progress: (g) => count(g, 1, (s) => s.kind === 'school') },
  { id: 'landmark', name: 'Grow a landmark', text: 'With 2,400 people, your best buildings can grow again.', reward: 1500, lead: 'city', from: 10, until: 35,
    progress: (g) => count(g, 1, (s) => s.level >= 4 && !isTower(s)) },
  { id: 'breakout', name: 'Break out', text: `Survive ${BREAKOUT} sieges to open the rest of the map.`, reward: 3000, lead: 'towers', from: 10,
    progress: (g) => ({ n: g.siege, of: BREAKOUT }) },
  { id: 'outpost', name: 'Settle a new sector', text: 'Tap a neighbouring sector on the map.', reward: 2000, lead: 'map', from: BREAKOUT,
    progress: (g) => flag(g.owners.some((o, s) => o === Owner.City && s !== HOME_SECTOR)) },
  { id: 'lair', name: 'Burn out the old lair', text: `The Hollow lies in the far corner. Settle it for $${LAIR.pay.toLocaleString('en')}, ideally before siege ${LAIR.wakes}.`, reward: 0, lead: 'map', from: BREAKOUT + 4, until: 50,
    progress: (g) => flag(g.feats.has('lair')) },
  { id: 'march', name: 'March on the Maw', text: `Needs the expedition force, and $${MARCH_COST.toLocaleString('en')}.`, reward: 0, lead: 'city', from: BREAKOUT,
    progress: (g) => flag(g.hive.open) },
  { id: 'hearts', name: 'Kill the hive', text: 'Bring towers up to the nest and break every heart.', reward: 0, lead: 'map', from: TECHS.find((t) => t.id === 'expedition')!.wave,
    progress: (g) => ({ n: HIVE_HEARTS - g.hive.hearts, of: HIVE_HEARTS }) },
];
