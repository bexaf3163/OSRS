// "Food for combat": how hard the step's opponent hits and when to eat. The numbers come from the wiki (threats.json, build-threats): max hit,
// speed, food healing. The only thing of our own is the threshold rule: eat while HP has not dropped below two max hits.

import type { GameMode, Step } from '../../types';
import type { PriceView } from '../market/quotes';
import { supplyPrice } from '../market/itemPrice';
import { type Hit, type Threat, type Food, THREATS, FOODS } from '../../data/threats';
import { effectiveHeal } from '../player/foodStock';
import { stepFightFoes } from './fightEstimate';

/** An opponent's hits: the table with labelled ones first, else the max hit of its infobox; none for a cow or a goblin. */
function threatOf(name: string): Threat | null {
  const foe = THREATS[name] ? undefined : stepFightFoes({ foes: [name] }).sort((a, b) => b.maxHit - a.maxHit)[0];
  return THREATS[name] ?? (foe && foe.maxHit > 2 ? { page: name, hits: [{ n: foe.maxHit, label: '' }], speedTicks: foe.speedTicks, hitpoints: foe.hitpoints, combat: foe.combat } : null);
}

/** The names of the step's opponents: foes and threats; those with no wiki data or no hit are skipped. */
export function threatKeys(step: Pick<Step, 'foes' | 'threats'>): string[] {
  return [...new Set([...(step.foes ?? []), ...(step.threats ?? [])])].filter(threatOf);
}

/**
 * The usual max hit: "unprotected" hits (dragonfire without a shield) are not counted in the threshold, they are
 * warned about separately in text. It also returns the strongest hit and a flag that it was excluded.
 */
export function typicalHit(t: Threat): { typical: number; worst: number; excluded: Hit | null } {
  const isUnprotected = (h: Hit) => /dragonfire/i.test(h.label) && !/with/i.test(h.label);
  const kept = t.hits.filter((h) => !isUnprotected(h));
  const typical = Math.max(...(kept.length ? kept : t.hits).map((h) => h.n));
  const worst = Math.max(...t.hits.map((h) => h.n));
  return { typical, worst, excluded: t.hits.find(isUnprotected) ?? null };
}

/** The strongest usual hit of these opponents, for the game's eat warning on their quest line; undefined without one. */
export const maxHitOf = (names: readonly string[]) => (names.length ? Math.max(...names.map((k) => typicalHit(threatOf(k)!).typical)) : undefined);

/** The same for a whole step, only from the table: a quest of 40 lines is not warned about its last boss all the way. 0 means none. */
export function stepMaxHit(step: Pick<Step, 'foes' | 'threats'>): number {
  return Math.max(0, ...threatKeys(step).filter((k) => THREATS[k]).map((k) => typicalHit(THREATS[k]).typical));
}

export interface FoodView {
  key: string;
  threat: Threat;
  typical: number;
  worst: number;
  excluded: Hit | null;
  /** Seconds between hits. */
  everySeconds: number;
  /** Eat when health is below this. */
  eatBelow: number;
  /** How many max hits in a row the current health will take; null means health is unknown. */
  survives: number | null;
}

export function viewThreat(key: string, hp: number | undefined): FoodView {
  const threat = threatOf(key)!;
  const { typical, worst, excluded } = typicalHit(threat);
  return {
    key, threat, typical, worst, excluded,
    everySeconds: Math.round(threat.speedTicks * 0.6 * 10) / 10,
    // A boss that takes most of the health in one hit: from half a hit missing, not from more health than there is.
    eatBelow: hp ? Math.min(typical * 2, Math.max(1, Math.ceil(hp - typical / 2))) : typical * 2,
    survives: hp ? Math.max(0, Math.ceil(hp / typical) - 1) : null,
  };
}

/** Food from the bag by name (counting the quantity), the best healing on top. */
export function foodInBag(items: readonly { name: string; count?: number }[] | null, mode?: GameMode): { food: Food; count: number }[] {
  if (!items) return [];
  return FOODS.flatMap((f) => {
    if (mode && !foodAllowed(f, mode)) return [];
    const count = items.filter((i) => i.name === f.name).reduce((s, i) => s + (i.count ?? 1), 0);
    return count > 0 ? [{ food: f, count }] : [];
  }).sort((a, b) => b.food.heals - a.food.heals);
}

/** Unknown membership is never evidence that a food is usable. */
export function foodAllowed(food: Food, mode: GameMode): boolean {
  return food.members === false || (food.members === true && mode === 'members');
}

/** Eligible food that covers one max hit; priced choices rank by cost per effective HP, never by an invented free price. */
export function foodsCovering(hit: number, mode: GameMode = 'f2p', hitpoints?: number, prices?: PriceView | null): Food[] {
  return FOODS.filter((f) => foodAllowed(f, mode) && effectiveHeal(f, hitpoints) >= hit)
    .map((food) => ({ food, price: supplyPrice(food.name, prices, mode) }))
    .sort((a, b) => {
      if (a.price === null || b.price === null) return (a.price === null ? 1 : 0) - (b.price === null ? 1 : 0) || a.food.heals - b.food.heals;
      return a.price / effectiveHeal(a.food, hitpoints) - b.price / effectiveHeal(b.food, hitpoints) || a.food.heals - b.food.heals;
    }).map(({ food }) => food);
}
