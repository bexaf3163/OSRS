// Slayer XP an hour at a Slayer master (owner, 2026-11-24): the Wiki's on-task melee rate of each task the master
// can give this player, weighted by how often the master gives it, each capped by the damage this player's melee
// deals an hour (Slayer XP is the damage dealt). A task the Wiki does not rate is timed by this player's own kills of
// its monster. Tasks, weights, rates and monsters come from scripts/data/build-slayer.ts.
import { questFactsJson, slayerJson } from '../../data';
import { levelOf, questOf, type PlayerState } from '../player/playerState';
import { bowRate, meleeDamagePerHour, ownMelee, taskBoost } from './combatRates';
import type { PriceView } from '../market/quotes';
import type { Market, ModelRate } from '../training/methodRates';
import type { TrainingMethod } from '../training/trainingRouter';

interface Task { monster: string; weight: number; skills: Record<string, number | undefined>; quests: string[]; anyQuest?: boolean; foe?: string }
const MASTERS: Record<string, { name: string; tasks: Task[] }> = slayerJson.masters;
const RATES: Record<string, number[]> = slayerJson.rates;
const QUESTS = questFactsJson.items as unknown as { id: string; requirements: { skills: { slayer?: number } } }[];
/** Below this share of the assignable weight rated, the mean would rest on a minority of the tasks. */
const RATED_SHARE = 0.5;

const SKILL_NEEDS = new Map(Object.values(MASTERS).flatMap((m) => m.tasks.map((t) => [t, Object.entries(t.skills)] as const)));
const assignable = (t: Task, state: PlayerState) => SKILL_NEEDS.get(t)!.every(([skill, min]) => (levelOf(state, skill) ?? 0) >= (min ?? 0))
  && (t.anyQuest ? t.quests.some((q) => questOf(state, q) === 'DONE') : t.quests.every((q) => questOf(state, q) === 'DONE'));

/** Slayer XP an hour from this player's own melee kills of a monster: its hitpoints each kill, a quarter of the melee XP, as Turael's tasks (combatRates.ts). */
function ownKills(foe: string, state: PlayerState, prices: PriceView | null): number[] | null {
  const r = ownMelee(foe, state, prices);
  return r ? r.xph.map((x) => x / 4 * taskBoost(state)) : null;
}

/** The Slayer XP of an hour with a bow against an hour in melee with a black mask, at levels 60 to 75 (route 2.306.0: 10,600 and 15,700). */
const BOW_SHARE = 2 / 3;

/** The highest Slayer level an open quest needs; 0 while the quest list is unknown. */
const openLevels = new WeakMap<object, number>();
function openSlayerLevel(state: PlayerState): number {
  let level = openLevels.get(state.quests);
  if (level === undefined) openLevels.set(state.quests, level = !state.quests.known ? 0 : Math.max(0, ...QUESTS.map((q) => questOf(state, q.id) === 'DONE' ? 0 : q.requirements.skills.slayer ?? 0)));
  return level;
}

export function slayerRate(m: TrainingMethod, skill: string, state: PlayerState, market: Market = {}): ModelRate | null {
  const master = MASTERS[m.task ?? m.id], prices = market.prices ?? null;
  if (!master || !m.skills.includes(skill) || state.mode !== 'members' || state.equipmentKnown !== true || levelOf(state, 'slayer') === undefined) return null;
  const bow = m.task ? bowRate(m, state, market) : null, cap = m.task ? bow?.damage : meleeDamagePerHour(state);
  if (!cap) return null;
  let all = 0, rated = 0, low = 0, high = 0;
  for (const t of master.tasks.filter((t) => assignable(t, state))) {
    all += t.weight;
    const wiki = RATES[t.monster.toLowerCase().replace(/s$/, '')];
    const rate = wiki?.[0] ? wiki.map((r) => Math.min(r, cap)) : !t.foe ? null : bow ? bow.kills(t.foe) : ownKills(t.foe, state, prices);
    if (!rate) continue;
    rated += t.weight;
    low += t.weight * rate[0];
    high += t.weight * rate[1];
  }
  if (!all || rated / all < RATED_SHARE) return null;
  const xph: [number, number] = [low / rated, high / rated];
  if (!bow) return { xph, costPerHour: null, basis: `${master.name}'s tasks` };
  // Every Slayer point brings 4 Ranged XP, and saves Slayer time while an open quest still needs the level.
  return { ...bow.rate, xph: [xph[0] * 4, xph[1] * 4], sideShare: openSlayerLevel(state) > levelOf(state, 'slayer')! ? BOW_SHARE : 0, basis: `${master.name}'s tasks, ${bow.rate.basis}` };
}
