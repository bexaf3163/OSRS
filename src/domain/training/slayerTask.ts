// The Slayer task the game has given (plugin 2.320.0 and later): the step of a Slayer method leads to its monsters. Before, it stood
// at the master and only told to kill what he assigned.
import { slayerJson } from '../../data';
import type { GearPiece, Step } from '../../types';
import { levelsOf, trainingWeapons } from '../combat/gearAdvisor';
import { gearPieceByName } from '../items/gearRegistry';
import { supplyPrice } from '../market/itemPrice';
import { heldOf, levelOf, questOf, type PlayerState } from '../player/playerState';
import type { Market } from './methodRates';
import { requirement } from './methodStep';

/** left goes up to the next ten: one kill is no news for the plan. */
export interface SlayerTask { task: string; left: number; /** Konar's tasks count only there. */ area?: string }

interface Place { label: string; x: number; y: number; plane: number; npcs: string[]; level: number; quests?: string[]; skills?: Record<string, number>; items?: string[][]; note?: string }
interface Task { places: Place[]; /** One row per need, any name of it does. */ items?: string[][]; /** Kills one item lasts for; absent means all of them. */ per?: number }

/** "Flesh Crawlers" of the Wiki are "Fleshcrawlers" in the game, "Kalphite" is "Kalphites". */
const key = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '').replace(/s$/, '');
const TASKS = new Map(Object.entries(slayerJson.tasks as Record<string, Task>).map(([name, task]) => [key(name), task]));
/** He gives an easier task in place of another master's (OSRS Wiki, Turael). */
const TURAEL = { label: 'Turael, Burthorpe', x: 2931, y: 3536, plane: 0, npcs: ['Turael'] };

export const slayerTitle = (given: SlayerTask) => `Slayer task, ${given.task}`;

/** With a shield the kit's two-handed weapon stays away: the best one-handed weapon the player has, or one for the same money. */
function oneHanded(name: string, player: PlayerState, market: Market): string | null {
  const cost = (weapon: string) => supplyPrice(weapon, market.prices, player.mode) ?? Infinity, most = cost(name);
  const force = (p: GearPiece) => ((p.strength ?? 0) + Math.max(p.attack?.stab ?? 0, p.attack?.slash ?? 0, p.attack?.crush ?? 0)) / (p.speed ?? 4);
  return trainingWeapons(levelsOf(Object.fromEntries(['attack', 'strength', 'defence'].map(skill => [skill, levelOf(player, skill)]))), player.mode, new Set(player.quests.known ? player.quests.value : []))
    .filter(p => !p.twoHanded && ((heldOf(player, p.name).total ?? 0) > 0 || cost(p.name) <= most)).sort((a, b) => force(b) - force(a))[0]?.name ?? null;
}

export function withSlayerTask(step: Step, given: SlayerTask, player: PlayerState, market: Market): Step {
  const task = TASKS.get(key(given.task)), open = (p: Place) => (p.quests ?? []).every(q => questOf(player, q) === 'DONE')
    && Object.entries(p.skills ?? {}).every(([skill, level]) => (levelOf(player, skill) ?? 0) >= level);
  // A master names an area only when it is open to the player.
  const place = task?.places.find(p => (given.area ? key(p.label) === key(given.area) : open(p)));
  const title = slayerTitle(given), line = `Train ${step.followsMethod} to ${step.trains?.level}: ${title}. ` + (place
    ? `${place.label}, level ${place.level}.${place.note ? ` ${place.note}` : ''}`
    : `${given.area ? `It counts only in ${given.area}. ` : ''}No open place for it is known: kill them where you can, or ask Turael in Burthorpe for an easier task.`);
  const rows = place ? [...(task!.items ?? []).map(names => ({ names, count: task!.per ? Math.ceil(given.left / task!.per) : 1, tool: false })), ...(place.items ?? []).map(names => ({ names, count: 1, tool: gearPieceByName(names[0])?.slot === 'weapon' }))] : [];
  const needs = rows.filter((row, i) => rows.findIndex(r => r.names[0] === row.names[0]) === i)
    .map(({ names: [name, ...anyOf], count, tool }) => ({ ...requirement({ type: 'item', name, anyOf, count, ...(!tool && gearPieceByName(name) ? { equip: true } : {}) }, { name: title })!, howToGet: 'Your Slayer task cannot be done without it.' }));
  const at = place ?? TURAEL, point = { x: at.x, y: at.y, plane: at.plane, label: at.label };
  // What the task wears takes the place of the kit's own piece: a helmet and the Nose peg were put on in turns for good.
  const taken = new Set(needs.filter(n => n.equip).map(n => gearPieceByName(n.nameEn)?.slot));
  const kit = (step.itemsRequired ?? []).filter(i => !needs.some(n => n.nameEn === i.nameEn)).flatMap(i => {
    const piece = i.equip ? gearPieceByName(i.nameEn) : null;
    if (!piece || (!taken.has(piece.slot) && !(taken.has('shield') && piece.twoHanded))) return [i];
    const instead = taken.has(piece.slot) ? null : oneHanded(i.nameEn, player, market);
    return instead ? [requirement({ type: 'item', name: instead, equip: true }, { name: title })!] : [];
  });
  const itemsRequired = [...kit, ...needs];
  return {
    ...step, itemsRequired, trainingPhase: JSON.stringify([...JSON.parse(step.trainingPhase ?? '[]') as unknown[], given.task, at.label]), where: at.label, how: line, quickSteps: [line], mapLocation: point, resourceSpots: [point],
    foes: undefined,
    ...(step.inGame ? { inGame: { ...step.inGame, goal: title, worldPoint: point, groundTiles: [point], pathWaypoints: undefined, npcNames: at.npcs, npcIds: [], objectNames: [], objectIds: [], highlightItems: itemsRequired.map(i => i.nameEn) } } : {}),
  };
}
