// Slayer XP an hour at a Slayer master (owner, 2026-11-24): the Wiki's on-task melee rate of each task the master
// can give this player, weighted by how often the master gives it, each capped by the damage this player's melee
// deals an hour (Slayer XP is the damage dealt). A task the Wiki does not rate is timed by this player's own kills of
// its monster. Tasks, weights, rates and monsters come from scripts/data/build-slayer.ts.
import { slayerJson } from '../../data';
import { levelOf, questOf, type PlayerState } from '../player/playerState';
import { meleeDamagePerHour, meleeRate } from './combatRates';
import type { PriceView } from '../market/quotes';
import type { ModelRate } from '../training/methodRates';
import type { TrainingMethod } from '../training/trainingRouter';

interface Task { monster: string; weight: number; skills: Record<string, number | undefined>; quests: string[]; anyQuest?: boolean; foe?: string }
const MASTERS: Record<string, { name: string; tasks: Task[] }> = slayerJson.masters;
const RATES: Record<string, number[]> = slayerJson.rates;
/** Below this share of the assignable weight rated, the mean would rest on a minority of the tasks. */
const RATED_SHARE = 0.5;

const assignable = (t: Task, state: PlayerState) => Object.entries(t.skills).every(([skill, min]) => (levelOf(state, skill) ?? 0) >= (min ?? 0))
  && (t.anyQuest ? t.quests.some((q) => questOf(state, q) === 'DONE') : t.quests.every((q) => questOf(state, q) === 'DONE'));

/** Kill rates by what meleeRate reads (the melee levels and the worn kit), per price view: the same few recur on every forecast. */
const kills = new WeakMap<object, Map<string, number[] | null>>();

/** Slayer XP an hour from this player's own melee kills of a monster: its hitpoints each kill, a quarter of the melee XP, as Turael's tasks (combatRates.ts). */
function ownKills(foe: string, state: PlayerState, prices: PriceView | null): number[] | null {
  const style = (['strength', 'attack', 'defence'] as const).find((s) => (levelOf(state, s) ?? 99) < 99);
  if (!style) return null;
  const byPrices = kills.get(prices ?? kills) ?? new Map<string, number[] | null>();
  kills.set(prices ?? kills, byPrices);
  const key = [foe, style, ...(['attack', 'strength', 'defence', 'hitpoints'] as const).map((s) => levelOf(state, s)), JSON.stringify(state.equipment)].join('|');
  if (!byPrices.has(key)) {
    if (byPrices.size >= 20_000) byPrices.clear();
    const r = meleeRate(foe, style, state, prices, true);
    byPrices.set(key, r ? r.xph.map((x) => x / 4) : null);
  }
  return byPrices.get(key)!;
}

export function slayerRate(m: TrainingMethod, skill: string, state: PlayerState, prices: PriceView | null = null): ModelRate | null {
  const master = MASTERS[m.id];
  if (!master || skill !== 'slayer' || state.mode !== 'members' || state.equipmentKnown !== true || levelOf(state, 'slayer') === undefined) return null;
  const cap = meleeDamagePerHour(state);
  if (cap === null) return null;
  let all = 0, rated = 0, low = 0, high = 0;
  for (const t of master.tasks.filter((t) => assignable(t, state))) {
    all += t.weight;
    const wiki = RATES[t.monster.toLowerCase().replace(/s$/, '')];
    const rate = wiki?.[0] ? wiki.map((r) => Math.min(r, cap)) : t.foe ? ownKills(t.foe, state, prices) : null;
    if (!rate) continue;
    rated += t.weight;
    low += t.weight * rate[0];
    high += t.weight * rate[1];
  }
  if (!all || rated / all < RATED_SHARE) return null;
  return { xph: [low / rated, high / rated], costPerHour: null, basis: `${master.name}'s tasks` };
}
