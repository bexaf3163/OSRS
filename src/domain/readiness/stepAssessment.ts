import { inFightTrip } from '../quests/loadoutPhase';
import { stepFood } from '../player/foodStock';
import type { PlayerStats, Step } from '../../types';
import type { GearState } from '../../services/runeliteBridge';
import type { OwnedState } from '../items/checklist';
import type { PrepPlan } from '../prep/prepPlan';
import type { CombatPlanView } from '../combat/combatPlan';
import { ownedFood } from '../combat/combatPlan';
import { combatReadiness } from '../combat/combatReadiness';
import { COMBAT_FOES, foeLabel, healsOf } from '../combat/combatEstimate';
import { foodBags, prayerPotions, tripBrews, tripRoom, estimateStepFights, type FightEstimate, fightLine, stepFightCount, stepFightFoes, stepFightNames } from '../combat/fightEstimate';
import { BAG_SLOTS } from '../prep/prepPlan';
import { equippedBySlot, gearData } from '../combat/gearAdvisor';
import { readinessVerdict } from './readinessVerdict';
import { coherentSkillXp, levelForXp, sideXp, xpForLevel } from '../player/xp';

/** One composition of the existing kit, fight and readiness calculators for both UI and planning. */
export function assessStepReadiness(input: {
  step: Step; plan: PrepPlan; connected: boolean; owned: OwnedState | null; stats: PlayerStats | null;
  gear: GearState | null; view: CombatPlanView | null; quests?: ReadonlySet<string>;
}) {
  const { step, plan, connected, owned, stats, gear, view, quests } = input;
  const food = new Set((step.itemsRequired ?? []).filter(item => typeof item.heals === 'number')
    .flatMap(item => [item.nameEn, ...item.anyOf ?? []]).map(name => name.toLowerCase()));
  const isFood = (name: string) => food.has(name.toLowerCase()) || healsOf(name) !== null;
  const combat = combatReadiness(step, view, gear, owned?.bankSeen === true);
  const weapon = gear?.equipment ? equippedBySlot(gear, gearData).weapon : undefined;
  const worn = weapon ? { weapon: weapon.name, twoHanded: Boolean(weapon.piece?.twoHanded) } : null;
  const estimates = estimateStepFights(step, stats, gear, undefined, quests);
  const fights = estimates.map(fight => ({ line: fightLine(fight), foodHigh: fight.food.high,
    foodMid: fight.food.mid, foodName: fight.foodName, foe: foeLabel(fight.foe), name: fight.foe.name }));
  const fightNames = stepFightNames(step).map(name => ({ name, known: COMBAT_FOES.some(foe => foe.name === name) }));
  const carriedFood = ownedFood(step, owned)?.carriedEq ?? null;
  const assessed = new Set(fights.map(fight => fight.name));
  const allFoes = [...new Set([...(step.foes ?? []), ...(step.threats ?? [])])];
  const gaps = estimates.filter(fight => fight.unmodelled.length).map(fight => ({ name: fight.foe.name, reason: fight.unmodelled.join('; ') }));
  const unassessedFights = [...new Set([...fightNames.filter(foe => !assessed.has(foe.name)).map(foe => foe.name),
    ...gaps.map(gap => gap.name), ...(step.pacing && !view ? allFoes : [])])];
  return { verdict: readinessVerdict({ plan, connected, owned, isFood, combat, worn, fights, fightNames, carriedFood, fightGaps: gaps }), combat, unassessedFights };
}

const MELEE = ['attack', 'strength', 'defence'];
/** The skills a fight's training forecast can raise: melee, and Ranged for a bow user's fight. */
const FIGHT_SKILLS = [...MELEE, 'ranged', 'magic'];

/** Search-only ordinary melee XP: one trained skill, plus its conservative Hitpoints gain. Never observed state.
 * OSRS Wiki /Hitpoints and /Strength: 1.33 HP XP and 4 selected-skill XP per damage; quest/non-combat XP must not use this. */
export function trainedCombatStats(stats: PlayerStats, skill: string, level: number, xp: Readonly<Record<string, number>> = {}): PlayerStats {
  const start = coherentSkillXp(xp[skill], stats[skill]) ? xp[skill] : xpForLevel(Math.min(99, stats[skill] + 1)) - 1;
  const hpStart = coherentSkillXp(xp.hitpoints, stats.hitpoints) ? xp.hitpoints : xpForLevel(stats.hitpoints);
  // Magic from enchanting gives no Hitpoints: While Guthix Sleeps asked for Magic 84, then 87, then 89, 30 h in all.
  const hpXp = Math.floor(sideXp(skill, xpForLevel(level) - start).hitpoints ?? 0);
  return { ...stats, [skill]: level, hitpoints: Math.max(stats.hitpoints, levelForXp(Math.min(200_000_000, hpStart + hpXp))) };
}

/** First safe target for ONE skill, with the other melee skills unchanged. Compare these targets using trainingRouter times.
 * An unmodelled encounter never becomes safe by increasing its ordinary damage-roll inputs. */
export function fightTrainingTarget(step: Step, stats: PlayerStats | null, gear: GearState | null,
  skill = 'attack', xp: Readonly<Record<string, number>> = {}, members = false, quests?: ReadonlySet<string>): { skill: string; level: number } | null {
  const level = safeTrainingLevel(step, stats, gear, [skill], xp, members, quests);
  return level === null ? null : { skill, level };
}

/** The same search-only forecast for several skills raised together; each adds only its own damage-earned Hitpoints. */
export function evenlyTrainedStats(stats: PlayerStats, skills: readonly string[], level: number, xp: Readonly<Record<string, number>> = {}): PlayerStats {
  return skills.reduce((raised, skill) => raised[skill] >= level ? raised : trainedCombatStats(raised, skill, level, xp), stats);
}

/** First level at which the fight is safe once every listed melee skill below it has reached it; null when it is safe now or never. */
export function safeTrainingLevel(step: Step, stats: PlayerStats | null, gear: GearState | null,
  skills: readonly string[], xp: Readonly<Record<string, number>> = {}, members = false, quests?: ReadonlySet<string>): number | null {
  const count = stepFightFoes(step).length;
  if (!count || count !== stepFightCount(step) || !stats || !skills.length || skills.some(skill => !FIGHT_SKILLS.includes(skill))
    || ['hitpoints', ...MELEE, ...skills].some(s => !Number.isInteger(stats[s]) || stats[s] < 1 || stats[s] > 99)) return null;
  // The step's other items that go on the fight's trip, as the encounter setups count them.
  const inTrip = inFightTrip(step, (stepFood(step) ?? { nameEn: 'Trout' }).nameEn);
  const otherSlots = (step.itemsRequired ?? []).filter(item => !item.heals && !item.equip && inTrip(item.nameEn) && !gear?.equipment?.some(piece => piece.name === item.nameEn)).length;
  const fits = (levels: PlayerStats) => {
    // A fight on a trip of its own packs a whole bag; the step's other items share the rest's (encounter setups' forecast).
    const room = Math.min(26, BAG_SLOTS - otherSlots);
    const fit = (bags: Iterable<[string, number]>) => [...bags].every(([key, n]) => n <= (key ? tripRoom(key) : room));
    const safe = (fights: FightEstimate[]) => fights.length === count && fights.every(f => !f.unmodelled.length && !f.cannot && f.worstHit < levels.hitpoints);
    const fights = estimateStepFights(step, levels, gear, undefined, quests);
    if (!safe(fights)) return false;
    const prayers = prayerPotions(step, fights, levels.prayer);
    if (fit([...foodBags(fights)].map(([key, n]) => [key, n + prayers(key)]))) return true;
    // A members fight whose food does not fit heals with brews and restores instead (encounter setups' forecast).
    const heals = stepFood(step)?.heals;
    const brewed = members && heals ? estimateStepFights(step, levels, gear, undefined, quests, true) : [];
    return safe(brewed) && fit([...tripBrews(brewed, heals!, levels.hitpoints, prayerPotions(step, brewed, levels.prayer))].map(([key, [b, r]]) => [key, b + r]));
  };
  if (fits(stats)) return null;
  if (!fits(evenlyTrainedStats(stats, skills, 99, xp))) return null;
  let low = Math.min(...skills.map(skill => stats[skill])) + 1, high = 99;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (fits(evenlyTrainedStats(stats, skills, mid, xp))) high = mid;
    else low = mid + 1;
  }
  return low;
}
