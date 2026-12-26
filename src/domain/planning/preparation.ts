import { levelOf, withYou } from '../player/playerState';
import { meleeTargets } from '../player/xp';
import type { Step } from '../../types';
import { takenNames } from '../player/materialStock';
import { boughtFirst, type PrepLine, type PrepPlan } from '../prep/prepPlan';
import type { StepReadiness } from '../readiness/readiness';
import type { Budget } from '../economy/funding/budget';
import { purchaseCost, purchaseFees } from '../items/purchaseCost';
import { nameKey } from '../items/itemKey';
import { questPrerequisites } from './catalogue';
import { doseKind } from '../items/doses';
import type { PurchaseFee } from '../items/purchaseCost';
import type { CandidateAction, Minutes, PlanningSnapshot } from './contracts';
import { perSpot } from './earn';

export interface PreparationInput {
  snapshot: PlanningSnapshot;
  goalId: string;
  step: Step;
  plan: PrepPlan;
  readiness: StepReadiness;
  budget: Pick<Budget, 'liquid' | 'reserve' | 'spendable'>;
  /** Unknown account mode cannot establish Grand Exchange eligibility. Shops remain available to Ironmen. */
  ironman: boolean | null;
  /** Acquisition fees already inside budget.reserve. A selected purchase must not charge its own reserved fee again. */
  reservedPurchases?: readonly { fee?: PurchaseFee }[];
  /** Carried payments for the current action; future reserved payments stay in the bank. */
  coinsRequired?: number;
  /** Owned model defines real minimum versus suggested supply range; never inferred from arbitrary item names. */
  minimum?: ReadonlyMap<string, number>;
  train: (skill: string, target: number) => CandidateAction | null;
  earn: (requiredGp: number) => CandidateAction | null;
  /** Minutes to gather these pieces yourself (the Money engine's supply mode); null when no method yields them. */
  gather?: (name: string, count: number, goalId?: string) => Minutes | null;
  /** The step's fights are prepared by the encounter strategy, which puts the protection on after any training: not asked for here. */
  encounter?: boolean;
}

/** Project existing physical allocations into one subaction. Never select another overall goal here. */
/** A free source usable now: placed, open, and its quest gate (a giver's "during or after") met by the observed quest state. */
export function freePickup(source: NonNullable<PrepLine['action']>['acquisition'], quests: PlanningSnapshot['quests'], goalId?: string): boolean {
  const requirement = source?.questAccess;
  const quest = requirement && Object.entries(quests).find(([name]) => nameKey(name) === nameKey(requirement.quest))?.[1];
  // A later goal is reached only after its prerequisites, so a gate one of them opens is met by then (Duke Horacio's shield for Sir Amik Varze).
  const questAccess = !requirement || quest?.state === 'COMPLETED' || (requirement.state === 'started' && quest?.state === 'IN_PROGRESS')
    || (goalId !== undefined && questPrerequisites(goalId).has(nameKey(requirement.quest)));
  return source?.kind === 'free' && !!source.point && questAccess && (source.access === undefined || source.access === 'open');
}

/** A made item's time: the recipe's seconds for every make it takes (5 Ecto-tokens a worship); no faster or slower bound is known. */
export const madeTime = (make: { seconds: number; yield: number }, count: number): Minutes => {
  const typical = (make.seconds * Math.ceil(count / make.yield)) / 60;
  return { fast: typical, typical, slow: typical, source: 'Recipe time per make' };
};

/** Coins to buy what a line still misses, fee included; null when the price is unknown. */
function buyCost(line: PrepLine, count: number, held: number): number | null {
  return purchaseCost({ price: line.action?.price ?? line.marketPrice?.unit, fee: line.action?.purchase?.fee }, piecesToBuy(line, count, held));
}
// Missing doses are bought as whole potions of the named size.
function piecesToBuy(line: PrepLine, count: number, held: number): number {
  const missing = Math.max(0, count - held);
  return line.unit === 'dose' ? Math.ceil(missing / (doseKind(line.name)?.per ?? 1)) : missing;
}

export function resolvePreparation(input: PreparationInput): CandidateAction | null {
  const { snapshot, goalId, step, plan } = input;
  function action(kind: CandidateAction['kind'], key: string, title: string, predicate: string, line?: PrepLine): CandidateAction {
    const destination = line?.action?.nav;
    return { id: `${goalId}:${kind}:${key}`, goalId, kind, title, stepId: step.id,
      feasibility: kind === 'VERIFY' ? 'UNKNOWN' : kind === 'MANUAL_WAIT' ? 'PREP_REQUIRED' : 'READY',
      prerequisites: [], completionEvidence: [{ source: 'Shared readiness and physical stock allocation', snapshotRevision: snapshot.scope.snapshotRevision, predicate }],
      expectedEffects: [], time: null, gpCost: null, sourceIds: ['readinessEngine', 'prepPlan'],
      reasons: [line?.why ?? 'Resolve a prerequisite of the selected objective'],
      ...(destination ? { destination: { x: destination.x, y: destination.y, plane: destination.plane ?? 0 } } : {}) };
  }
  if (!snapshot.player.connected) return action('VERIFY', 'connection', 'Connect RuneLite to check the current preparation', 'RuneLite shows your character and items');
  // Quest points and prerequisite quests are the planner's order (questModel, over its projection), not physical preparation: a later
  // quest's kit is priced as when it is reached.
  const structural = input.readiness.requirements.filter(req => req.hard && !['item', 'coins', 'qp', 'quest'].includes(req.kind) && req.state !== 'OK');
  const unknown = structural.find(req => req.state === 'UNKNOWN');
  if (unknown) return action('VERIFY', unknown.kind + unknown.label, `Check ${unknown.label}`, `${unknown.label} verified`);
  const skill = structural.find(req => req.kind === 'skill' && req.stat);
  // Combat and Hitpoints levels are reached through the melee levels (questModel's viaMelee): the first one below its target trains.
  const levels = Object.fromEntries(['attack', 'strength', 'defence', 'hitpoints', 'prayer', 'ranged', 'magic'].map(s => [s, levelOf(snapshot.player, s)]));
  const melee = skill?.stat && ['combat', 'hitpoints'].includes(skill.stat.skill)
    ? Object.entries((skill.stat.skill === 'combat' ? meleeTargets(levels, skill.stat.min) : meleeTargets(levels, 0, skill.stat.min)) ?? {}).find(([s, lv]) => (levels[s] ?? 0) < lv) : undefined;
  if (skill?.stat) return input.train(melee?.[0] ?? skill.stat.skill, melee?.[1] ?? skill.stat.min)
    ?? action('VERIFY', skill.label, `Choose a supported method for ${skill.label}`, 'Training prerequisites and method verified');
  const blocked = structural.find(req => req.kind !== 'skill');
  if (blocked) return action('MANUAL_WAIT', blocked.label, blocked.label, `${blocked.label} resolved`);
  if (plan.slots.over > 0) return action('WITHDRAW', 'bag-space', `Bank extras to free ${plan.slots.over} inventory slots`, 'Required free inventory slots observed');

  const required = plan.lines.filter(line => boughtFirst(line) && (line.priority === 'CRITICAL' || line.priority === 'IMPORTANT'));
  const banked = (line: PrepLine) => line.where === 'BANK' || !!line.unnote || (line.have.bank !== null && line.have.bank > 0);
  const missing = (line: PrepLine) => (input.minimum?.get(line.key) ?? line.count) > (withYou(line.have) ?? 0);
  for (const line of required) {
    const count = input.minimum?.get(line.key) ?? line.count;
    if (!Number.isFinite(count) || count < 0) return action('VERIFY', line.key, `Check the requirement for ${line.name}`, 'Valid required quantity');
    if (count === 0) continue; // A routine supply recommendation cannot become a hard prerequisite.
    const bag = line.have.bag, equipped = line.have.equipped, held = withYou(line.have);
    if (line.equip && equipped >= count) continue;
    if (!line.equip && bag !== null && held >= count) continue;
    // A stack (arrows) joins the worn one: the bag tops the quiver up.
    if (line.equip && bag !== null && held >= count) return action('EQUIP', line.key, `Equip ${line.name}`, `${line.name} worn`, line);
    // A noted item is not usable stock. A bank visit/withdrawal never means that it has already happened.
    if (banked(line)) {
      // The items the bank really holds: Swordfish there read "Withdraw Trout", a step that could never be done. One visit takes them all.
      const along = line.equip ? [] : required.filter(other => other !== line && !other.equip && banked(other) && missing(other));
      const names = [...new Set([line, ...along].flatMap(takenNames))].join(', ');
      return action('WITHDRAW', line.key, `Withdraw ${names}`, `${names} in your bag${line.equip ? ', then worn' : ''}`, line);
    }
    if (line.where === 'UNKNOWN' || bag === null) return action('VERIFY', line.key, `Check your bank for ${line.name}`, `${line.name} ownership verified`, line);
    if (line.action?.kind === 'GATHER') {
      if (!freePickup(line.action.acquisition, snapshot.quests, goalId)) {
        // No usable free pickup: gathering it yourself is a real action when a method yields it, with its own time.
        const time = line.action.acquisition?.make ? madeTime(line.action.acquisition.make, Math.max(1, line.count - held)) : input.gather?.(line.name, Math.max(1, line.count - held), goalId) ?? null;
        if (time) {
          // What the same spot also yields is named and timed with it.
          const along = time.spot ? required.flatMap(other => {
            const more = other.count - (withYou(other.have) ?? 0), also = other !== line && other.where === 'MISSING' && other.action?.kind === 'GATHER' && !other.action.acquisition?.make && more > 0
              ? input.gather?.(other.name, more, goalId) : null;
            return also?.spot === time.spot ? [{ name: other.name, time: also! }] : [];
          }) : [];
          const names = [line.name, ...along.map(other => other.name)].join(', ');
          return { ...action('GATHER', line.key, `Gather ${names}`, `${names} in your bag`, line), time: perSpot([time, ...along.map(other => other.time)])[0] };
        }
        return action('VERIFY', `source:${line.key}`, `Check how to gather ${line.name}`, 'Acquisition access, method, kit and protection verified', line);
      }
      // The place alone ("Free: Duke Horacio, Lumbridge Castle") never said what to get there.
      const { label } = line.action, title = label.startsWith('Free: ') ? `Get ${line.name} for free: ${label.slice(6)}`
        : label.includes(line.name) ? label : `Get ${line.name}: ${label}`;
      return action('GATHER', line.key, title, `${line.name} in your bag`, line);
    }
    if (line.action?.kind !== 'BUY' && line.action?.kind !== 'EARN') return action('VERIFY', line.key, `Check how to obtain ${line.name}`, 'Available acquisition source verified', line);
    if (line.action.purchase?.source !== 'shop' && input.ironman !== false) {
      return action('VERIFY', `trade:${line.key}`, input.ironman === true ? `Choose a self-supply source for ${line.name}` : 'Check whether this account can trade',
        input.ironman === true ? 'Accessible non-exchange acquisition method verified' : 'Observed account trading mode', line);
    }
    const price = buyCost(line, count, held);
    const cash = input.budget.spendable;
    const fee = line.action.purchase?.fee;
    const reservedFee = fee ? Math.min(fee.coins, input.budget.reserve,
      purchaseFees((input.reservedPurchases ?? []).filter(purchase => purchase.fee?.key === fee.key))) : 0;
    if (price !== null && cash !== null && cash + reservedFee < price) {
      if (!input.budget.liquid.complete) return action('VERIFY', 'bank-coins', 'Check your bank balance before earning more', 'Spendable liquid GP verified');
      // One earning trip pays for every purchase still ahead in this preparation, not one piece at a time.
      const ahead = required.slice(required.indexOf(line) + 1).reduce((sum, l) => (l.action?.kind === 'BUY' || l.action?.kind === 'EARN') && l.where !== 'BANK' && l.have.bag !== null
        ? sum + (buyCost(l, input.minimum?.get(l.key) ?? l.count, withYou(l.have)) ?? 0) : sum, 0);
      return input.earn(price + ahead + input.budget.reserve - reservedFee) ?? action('VERIFY', 'funding', 'Check a feasible funding method', 'Funding method and working capital verified');
    }
    if (price === null || cash === null) {
      const check = action('VERIFY', `offer:${line.key}`, `Check the offer and coins for ${line.name}`, 'Acquisition price and sufficient available liquid GP verified', line);
      check.reasons = [...check.reasons, 'Confirm the offer and available coins before buying'];
      return check;
    }
    // A single piece to wear is bought and put on in one step, not a second "Equip" step for the same piece.
    const wear = line.equip && count === 1;
    const buy = action('BUY', line.key, `Get ${wear ? 'and equip ' : ''}${line.name}`, `${line.name} ${wear ? 'worn' : 'in your bag'}`, line);
    buy.gpCost = price === null ? null : { amount: price, pieces: piecesToBuy(line, count, held), confidence: line.marketPrice?.state === 'current' ? 'MEDIUM' : 'LOW', source: line.action.purchase?.source ?? 'Shared acquisition quote' };
    return buy;
  }
  for (const rule of input.encounter ? [] : plan.safety ?? []) if (rule.worn && rule.equipped !== true) {
    if (rule.equipped == null) return action('VERIFY', `protection:${rule.label}`, 'Check your worn protection', 'the protective equipment is worn');
    const carried = plan.lines.find(line => rule.names.some(name => nameKey(name) === nameKey(line.name)) && (line.have.bag ?? 0) > 0);
    if (carried) return action('EQUIP', carried.key, `Equip ${carried.name} before the fight`, `${carried.name} worn`, carried);
    return action('VERIFY', `protection:${rule.label}`, `Check how to equip ${rule.names[0]}`, 'the protective equipment is worn');
  }
  const coinsRequired = input.coinsRequired ?? plan.coins.need;
  if (coinsRequired > 0) {
    const bag = snapshot.player.coins.bag;
    if (!bag.known) return action('VERIFY', 'coins', 'Read your carried coins', 'Carried coin balance verified');
    if (bag.value < coinsRequired) {
      const bank = snapshot.player.coins.bank;
      if (!bank.known) return action('VERIFY', 'bank-coins', 'Check your bank for the required coins', 'Bank balance verified');
      if (bag.value + bank.value >= coinsRequired) return action('WITHDRAW', 'coins', 'Withdraw the required coins', `Carried coins >= ${coinsRequired}`);
      return input.earn(Math.max(coinsRequired, input.budget.reserve)) ?? action('VERIFY', 'funding', 'Check a feasible funding method', 'Funding method verified');
    }
  }
  return null;
}

/** How far from the player a counter is still "here" (the Grand Exchange is 30 tiles across). */
export const HERE_TILES = 20;
/**
 * What a later goal needs and this place sells: no trip of its own. Worn kit and food follow the levels of the day, so they wait. `coins`:
 * what the current goal leaves free; the rest must cover as much again, so that nothing nearer goes short.
 */
export function purchaseHere(plan: PrepPlan, coins: number, at: { x: number; y: number; plane?: number }): { line: PrepLine; price: number; pieces: number } | null {
  for (const line of plan.lines) {
    const nav = line.action?.nav, held = withYou(line.have);
    if (!boughtFirst(line) || line.where !== 'MISSING' || line.action?.kind !== 'BUY' || line.equip || line.food || !nav || held === null) continue;
    if ((nav.plane ?? 0) !== (at.plane ?? 0) || Math.max(Math.abs(nav.x - at.x), Math.abs(nav.y - at.y)) > HERE_TILES) continue;
    const price = buyCost(line, line.count, held), pieces = piecesToBuy(line, line.count, held);
    if (price !== null && pieces > 0 && price * 2 <= coins) return { line, price, pieces };
  }
  return null;
}
