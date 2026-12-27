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
const QUESTS = questFactsJson.items as unknown as { id: string; requirements: { skills: Record<string, number> } }[];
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

/** The highest level of a skill that an open quest of this mode needs; 0 while the quest list is unknown. */
const openLevels = new WeakMap<object, Map<string, number>>();
function openQuestLevel(state: PlayerState, skill: string): number {
  if (!state.quests.known) return 0;
  const kept = openLevels.get(state.quests) ?? new Map<string, number>();
  openLevels.set(state.quests, kept);
  if (!kept.has(skill)) kept.set(skill, Math.max(0, ...QUESTS.map((q) => questOf(state, q.id) === 'DONE' ? 0 : q.requirements.skills[skill] ?? 0)));
  return kept.get(skill)!;
}

export function slayerRate(m: TrainingMethod, skill: string, state: PlayerState, market: Market = {}): ModelRate | null {
  const master = MASTERS[m.task ?? m.id], prices = market.prices ?? null;
  if (!master || !m.skills.includes(skill) || state.mode !== 'members' || state.equipmentKnown !== true || levelOf(state, 'slayer') === undefined) return null;
  const melee = meleeDamagePerHour(state), bow = m.task ? bowRate(m, state, market) : null;
  if (melee === null || m.task && !bow) return null;
  const mean = (cap: number): number[] | null => {
    let all = 0, rated = 0, low = 0, high = 0;
    for (const t of master.tasks.filter((t) => assignable(t, state))) {
      all += t.weight;
      const wiki = RATES[t.monster.toLowerCase().replace(/s$/, '')];
      // shortcut: a bow kills a foe without a Wiki rate at the melee pace times its share of the melee damage, until ranged defences are modelled here.
      const rate = wiki?.[0] ? wiki.map((r) => Math.min(r, cap)) : t.foe ? ownKills(t.foe, state, prices)?.map((r) => r * cap / melee) : null;
      if (!rate) continue;
      rated += t.weight;
      low += t.weight * rate[0];
      high += t.weight * rate[1];
    }
    return !all || rated / all < RATED_SHARE ? null : [low / rated, high / rated];
  };
  const own = mean(bow?.damage ?? melee);
  if (!own) return null;
  if (!bow) return { xph: [own[0], own[1]], costPerHour: null, basis: `${master.name}'s tasks` };
  // The other skill of the pair is time saved while an open quest still needs it: Slayer at the melee pace, Ranged at the bow's own.
  const other = skill === 'ranged' ? 'slayer' : 'ranged', needed = openQuestLevel(state, other) > (levelOf(state, other) ?? 99);
  const pace = other === 'slayer' ? mean(melee)![1] : bow.rate.xph[1] / 4, points = skill === 'ranged' ? 4 : 1;
  return { ...bow.rate, xph: [own[0] * points, own[1] * points], sideShare: needed ? Math.min(1, own[1] / pace) : 0, basis: `${master.name}'s tasks, ${bow.rate.basis}` };
}
