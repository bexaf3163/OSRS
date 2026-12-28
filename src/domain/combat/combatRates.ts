import { bankTrip } from '../travel/bankTrip';
import { bankAccess } from '../travel/banks';
import { matchStrict } from '../travel/locations';
// What a combat training method gives this player per hour, from the same combat model the fight plans use (2.76, T10): one engine for melee, Ranged
// and Magic, so the Skills page and the route's steps never disagree about where to train.
//   melee  - combatEstimate.estimateCombat for the next few levels: the worn weapon, amulet and armour, eating, the spot's bank trips and respawns;
//   Ranged - the bow and arrows the starter kit uses (rangedLoadout), rangedAmmo.rangedHit against the opponent's ranged defence, the rapid style's
//            speed, picking the arrows up between kills; the arrows broken (one in five) are the cost;
//   Magic  - the strike spell the player will cast (magicPlan.strikeRecipe): since the wiki's tier rule every strike hits as hard as the highest one the
//            level unlocks (spells.json maxHit), accuracy against the opponent's magic level and defence, base XP per cast plus 2 per point of damage;
//            the runes the staff does not cover are the cost.
// The spot's own terms (a boss's respawn, healing, bank trips) come from the spot registry (combatRoute/spots.ts), and so does its loot: the drop worth
// selling is banked when it pays for its time (lootValue.ts, the same rule as the fight plans), and its pickups and bank trips slow the XP down. It never
// guesses: an unknown level,
// unread worn items, a weapon or bow the data does not know, an opponent without data, or a fight that is not safe - no rate, and the wiki's stays.

import { attacksToKill, combatMargin, combatRecovery, COMBAT_FOES, counterDamage, endlessFoe, estimateCombat, foeVariants, prayedFoe, swingDamage, TRAIN_STYLE, unsafe, xpPerKill, type CombatFoe } from './combatEstimate';
import { spotsOf, termsFor, TRAINER_LEVELS } from './spots';
import { coinsPerMinute, dropValue, guideDrops, guideDropValue, losing, lootSecondsPerKill } from '../market/lootValue';
import { ARROW_BREAK, goalArrows, methodFoe, rangedKitOf, rangedHit, RANGED_GEAR, trainingRangedStyle } from './rangedAmmo';
import { arrowsFor, rangedEquipment, rangedNeeds } from './rangedLoadout';
import { combatSpellsAt, spellHit, STAFFS, strikeRecipe } from './magicPlan';
import { FOODS } from '../../data/threats';
import { mergeGoalNeeds } from '../items/consumption';
import { heldOf, levelOf, questOf, wornItemsOf, type PlayerState } from '../player/playerState';
import { STYLE_GEAR, usableStyleOption } from './styleGear';
import { ARMOUR_SLOTS, EXTRA_SLOTS, GAME_SLOT, gearPieceByName, levelsOf, meleeAs, meleeValue, shootsOnly, canWear, ownedExtras, trainingWeapons, trainsWith, wornBonus, type Levels } from './gearAdvisor';
import { isTaskHead } from '../items/gearRegistry';
import { nameKey } from '../items/itemKey';
import { supplyPrice } from '../market/itemPrice';
import { xpForLevel } from '../player/xp';
import type { PriceView } from '../market/quotes';
import type { Market, ModelRate } from '../training/methodRates';
import type { MethodNeed, TrainingMethod } from '../training/trainingRouter';
import type { GearPiece } from '../../types';

const TICK = 0.6;
/** Seconds to the next target when the spot says nothing else (combatEstimate's BETWEEN_KILLS). */
const BETWEEN: [number, number] = [2, 6];
/** Picking up the arrows under a kill, seconds. */
const ARROW_PICKUP = 1.2;
/** A standard spell is cast every 5 ticks. */
const SPELL_TICKS = 5;
/** Levels ahead the melee estimate is made for: long enough to average the rolls, short enough to stay "now". */
const MELEE_LEVELS = 3;

const MELEE = new Set(['attack', 'strength', 'defence']);
export const PRAYER_POTION = 'Prayer potion(4)';

/** The food one trip needs by the fight model; optional when no fight can bring you to the eating point. */
function modelFood(recovery: { nextTrip: number; foodOptional: boolean }, name: string): MethodNeed[] {
  const count = Math.ceil(recovery.nextTrip);
  return count > 0 ? [{
    type: 'item', name, count, refill: count, anyOf: FOODS.filter((f) => f.name !== name).map((f) => f.name),
    ...(recovery.foodOptional ? { optional: true } : {}),
  }] : [];
}

/** Rate the selected trainer's eligible equipment purchases with the existing complete fight model. A Slayer master has no single foe, so
 * its own rate is passed in. */
export function combatUpgrades(m: TrainingMethod, skill: string, state: PlayerState, market: Market = {},
  rateOf = (at: PlayerState): ModelRate | null => combatRate(m, skill, at, market)): NonNullable<ModelRate['upgrades']> {
  const melee = MELEE.has(skill) || skill === 'slayer';
  if (state.equipmentKnown !== true || (!m.npcNames?.length && skill !== 'slayer') || (!melee && !(skill === 'ranged' && m.kit === 'f2p-bow') && !(skill === 'magic' && m.kit === 'strike-spell'))) return [];
  const weapon = state.equipment.weapon;
  if (weapon && skill === 'magic' && !gearPieceByName(weapon)) return [];
  if (weapon && skill === 'ranged' && state.mode === 'members' && !RANGED_GEAR.some((g) => nameKey(g.name) === nameKey(weapon) && g.speed)) return [];
  const levels = Object.fromEntries(Object.entries(state.levels).flatMap(([k, v]) => v.known ? [[k, v.value]] : []));
  if ((melee ? ['attack', 'strength', 'defence', 'hitpoints'] : [skill, 'hitpoints']).some((k) => levels[k] === undefined)) return [];
  const before = rateOf(state);
  if (!before) return [];
  const quests = state.quests.known ? new Set(state.quests.value) : undefined;
  // The style registry and bow model are the F2P starter kit's verified weapon list, shared with rangedNeeds.
  const weapons: Pick<GearPiece, 'name' | 'twoHanded'>[] = skill === 'ranged' || skill === 'magic'
    ? STYLE_GEAR[skill].weapon.filter((o) => usableStyleOption(o, (s) => levelOf(state, s), (q) => questOf(state, q) === 'DONE', state.mode))
      .flatMap((o) => o.names.flatMap((name): Pick<GearPiece, 'name' | 'twoHanded'>[] => {
        const p = gearPieceByName(name);
        // Unmodelled special staves cannot acquire a made-up zero Magic bonus.
        return skill === 'ranged' ? [{ name, twoHanded: true }] : p && !p.reqUnverified && !(p.members && state.mode === 'f2p') ? [p] : [];
      }))
    : trainingWeapons(levels as unknown as Levels, state.mode, quests);
  const clothing = skill === 'slayer' ? [gearPieceByName('Black mask')].filter((p): p is GearPiece => p !== null && !ownedTaskHead(state) && canWear(p, levels, quests))
    : skill === 'magic' && state.mode === 'f2p' ? Object.entries(STYLE_GEAR.magic).filter(([slot]) => slot !== 'weapon')
    .flatMap(([, options]) => options.filter(option => usableStyleOption(option, s => levelOf(state, s), q => questOf(state, q) === 'DONE'))
      .flatMap(option => option.names).map(gearPieceByName)
      .filter((piece): piece is GearPiece => piece !== null && !piece.reqUnverified && !piece.members)) : [];
  const candidates = [...weapons.map(p => ({ ...p, slot: 'weapon' as const })), ...clothing];
  const rateWith = (p: Pick<GearPiece, 'name' | 'slot' | 'twoHanded'>) => {
    const equipment: Record<string, string> = { ...state.equipment, [p.slot]: p.name };
    const twoHanded = p.slot === 'weapon' && p.twoHanded;
    if (twoHanded) delete equipment.shield;
    const removed = new Set([state.equipment[p.slot], ...(twoHanded ? [state.equipment.shield] : [])].filter(Boolean).map(nameKey));
    const equipmentItems = [...(wornItemsOf(state) ?? []).filter((it) => !removed.has(nameKey(it.name))), { name: p.name, count: 1 }];
    return rateOf({ ...state, equipment, equipmentItems });
  };
  const improves = (rate: ModelRate | null) => improvesCombatRate(rate, before);
  // Gear already offers free equipment changes. Do not send the player shopping before using a better owned weapon.
  if (candidates.some((p) => {
    if (p.slot !== 'weapon') return false; // Magic clothing is already accepted/rejected by magicRate's recovery comparison.
    if (nameKey(p.name) === nameKey(state.equipment[p.slot] ?? '') || (heldOf(state, p.name).total ?? 0) <= 0) return false;
    const rate = rateWith(p);
    return improves(rate);
  })) return [];
  return candidates.flatMap((p) => {
    // Unread stock must not become an instruction to buy an item that may already be in the bank.
    const held = heldOf(state, p.name);
    if (held.total === null || held.total > 0) return [];
    const price = supplyPrice(p.name, market.prices, state.mode);
    if (price === null || !Number.isFinite(price) || price <= 0) return [];
    const after = rateWith(p);
    if (!after || !improves(after)) return [];
    const replaced = new Set(before.needs?.flatMap(need => need.type === 'item' ? [nameKey(need.name)] : []) ?? []);
    const needs = skill === 'magic' && after.needs ? [...m.needs.filter(need => need.type !== 'item' || !replaced.has(nameKey(need.name))), ...after.needs] : undefined;
    return [{ tool: p.name, price, xph: after.xph, costPerHour: after.costPerHour, ...(needs ? { needs } : {}) }];
  });
}

/** The rate of one combat method for this player in this skill, or null when the model has nothing honest to say (methodRates.ts dispatches here). */
export function combatRate(m: TrainingMethod, skill: string, state: PlayerState, market: Market = {}): ModelRate | null {
  if (m.kind !== 'method' || !m.skills.includes(skill) || (m.members && state.mode !== 'members') || !m.npcNames?.length || state.equipmentKnown !== true) return null;
  const endless = endlessFoe(m.npcNames[0]);
  if (endless && skill !== 'ranged') return endlessRate(m, skill, state, market.prices, endless);
  if (MELEE.has(skill) && m.skills.includes(skill)) return withLoot(meleeRate(m.npcNames[0], skill as 'attack' | 'strength' | 'defence', state, market.prices, m.members), m.npcNames[0], market, state);
  // Slayer XP is the HP of each monster killed on task: a quarter of the melee XP of the same kills, in the best style.
  if (skill === 'slayer') {
    const foe = m.npcNames[0];
    const best = (['attack', 'strength', 'defence'] as const).map(style => meleeRate(foe, style, state, market.prices))
      .filter(rate => rate !== null).sort((a, b) => b.xph[1] - a.xph[1])[0];
    return best ? withLoot({ ...best, xph: [best.xph[0] / 4 * taskBoost(state), best.xph[1] / 4 * taskBoost(state)] }, foe, market, state) : null;
  }
  const coinRate = coinsPerMinute(market.prices, state.mode);
  if (skill === 'ranged' && m.kit === 'f2p-bow') {
    const foe = methodFoe(m)?.name ?? m.npcNames[0];
    const shoot = (arrow?: string) => endless ? endlessRate(m, skill, state, market.prices, endless, arrow) : withLoot(rangedRate(m, state, market.prices, arrow), foe, market, state);
    const [bow, arrow] = rangedNeeds(state, market.prices).filter((n) => n.type === 'item').map((n) => n.name);
    const fired = bow ? arrowsFor(bow) : [], at = arrow ? fired.indexOf(arrow) : -1;
    return keepCoins(shoot(), at < 0 ? [] : fired.slice(at + 1).map((a) => () => shoot(a)), coinRate);
  }
  if (skill === 'magic' && m.kit === 'strike-spell') {
    const foe = methodFoe(m)?.name ?? m.npcNames[0];
    const cast = (spell?: string) => withLoot(magicRate(m, state, market.prices, spell), foe, market, state);
    return keepCoins(cast(), combatSpellsAt(state).reverse().map((s) => () => cast(s.name)), coinRate);
  }
  return null;
}

/** This player's melee hit on a foe in the style that trains a skill, with the worn weapon and amulet; null when a level or the weapon is unknown. */
function wornMelee(state: PlayerState, skill: 'attack' | 'strength' | 'defence', foe: CombatFoe) {
  const lv = { attack: levelOf(state, 'attack'), strength: levelOf(state, 'strength'), defence: levelOf(state, 'defence') };
  if (lv.attack === undefined || lv.strength === undefined || lv.defence === undefined) return null;
  const gear = worn(state, skill);
  return { hit: meleeAs(lv as Levels, gear.weapon, wornBonus([gear.neck, ...gear.armour]), TRAIN_STYLE[skill], foe)!, basis: gear.weapon?.name ?? 'unarmed' };
}

/** Kills count whichever style deals them: the first of these skills that the weapon in hand can train (Attack with a whip). */
function killStyle<T extends 'attack' | 'strength' | 'defence'>(state: PlayerState, skills: readonly T[]): T | undefined {
  const held = state.equipment.weapon ? gearPieceByName(state.equipment.weapon) : null;
  return skills.find((s) => !held || shootsOnly(held) || trainsWith(held, s)) ?? skills[0];
}

export function ownedTaskHead(state: PlayerState): string | undefined {
  return [state.equipment.head ?? '', ...[...state.owned?.items ?? []].flatMap(([name, i]) => (i.carried ?? 0) + (i.bank ?? 0) > 0 ? [gearPieceByName(name)?.name ?? ''] : [])].find(isTaskHead);
}
export const taskBoost = (state: PlayerState): number => isTaskHead(state.equipment.head ?? '') ? 7 / 6 : 1;

/** The Ranged kit on Slayer tasks: its rate and damage an hour on a foe without defence, and the hitpoints an hour from own kills of one foe. */
type BowRate = { rate: ModelRate; damage: number; kills: (foe: string) => [number, number] | null };
const bowRates = new WeakMap<PlayerState, { prices: Market['prices']; out: BowRate | null }>();
export function bowRate(m: TrainingMethod, state: PlayerState, market: Market): BowRate | null {
  const kept = bowRates.get(state);
  if (kept && kept.prices === market.prices) return kept.out;
  const endless = COMBAT_FOES.find((f) => f.endless), foes = new Map<string, [number, number] | null>();
  const rate = endless ? combatRate({ ...m, npcNames: [endless.name] }, 'ranged', state, market) : null;
  const out = endless && rate ? { rate, damage: rate.xph[1] / 4 / (1 + (endless.xpBonus ?? 0) / 100), kills: (name: string) => {
    if (!foes.has(name)) { const r = rangedRate({ ...m, npcNames: [name] }, state, market.prices, rate.ammo); foes.set(name, r && [r.xph[0] / 4, r.xph[1] / 4]); }
    return foes.get(name)!;
  } } : null;
  bowRates.set(state, { prices: market.prices, out });
  return out;
}

/** The damage this player's melee deals an hour on a foe without defence (an endless one): no Slayer task gives more Slayer XP, which is damage dealt. */
export function meleeDamagePerHour(state: PlayerState): number | null {
  const foe = COMBAT_FOES.find((f) => f.endless);
  const melee = foe && wornMelee(state, killStyle(state, ['strength', 'attack'])!, foe);
  return melee ? melee.hit.dps * 3600 * taskBoost(state) : null;
}

/**
 * A foe that never dies (the Gemstone Crab): XP is the damage dealt, 4 a point plus the foe's XP modifier, at this player's own damage per
 * second with the worn melee kit or the Ranged kit; no kills, food or bank trips. Broken arrows are the cost.
 */
function endlessRate(m: TrainingMethod, skill: string, state: PlayerState, prices: PriceView | null | undefined, foe: CombatFoe, ammo?: string): ModelRate | null {
  const perHour = (dps: number) => dps * 3600 * 4 * (1 + (foe.xpBonus ?? 0) / 100);
  if (MELEE.has(skill)) {
    const melee = wornMelee(state, skill as 'attack' | 'strength' | 'defence', foe);
    if (!melee) return null;
    const xph = perHour(melee.hit.dps);
    return { xph: [xph * 0.9, xph], costPerHour: 0, basis: melee.basis };
  }
  const level = levelOf(state, 'ranged');
  if (skill !== 'ranged' || m.kit !== 'f2p-bow' || level === undefined) return null;
  const kit = rangedNeeds(state, prices).filter((n) => n.type === 'item');
  const [bow, arrow] = [kit[0]?.name, ammo ?? kit[1]?.name];
  if (!bow || !arrow) return null;
  const armour = Object.entries(rangedEquipment(state.equipment, kit)).filter(([slot]) => slot !== 'weapon' && slot !== 'ammo').map(([, name]) => name);
  const hit = rangedHit(level, bow, arrow, armour, foe, trainingRangedStyle(level));
  if (!hit) return null;
  const shots = 3600 / (hit.speedTicks * TICK), price = supplyPrice(arrow, prices, state.mode);
  const xph = perHour(swingDamage(hit.chance, hit.maxHit).mean * shots / 3600);
  return { xph: [xph * 0.9, xph], costPerHour: price === null ? null : shots * ARROW_BREAK * price, costName: 'arrows', basis: `${bow}, ${arrow}`, ...(ammo ? { ammo } : {}) };
}

/**
 * Plus or zero (owner, 2026-11-23, both modes): when the planned spell's runes or the kit's arrows lose more than the break-even share of the
 * coin rate after the drops, the strongest cheaper choice that does not (alternatives come strongest first); the planned rate when none does.
 */
function keepCoins(planned: ModelRate | null, alternatives: readonly (() => ModelRate | null)[], coinRate: number | null): ModelRate | null {
  const loses = (r: ModelRate) => r.costPerHour !== null && losing(r.marketNetPerHour ?? (r.lootPerHour ?? 0) - r.costPerHour, coinRate);
  if (planned === null || !loses(planned)) return planned;
  for (const alt of alternatives) {
    const r = alt();
    if (r !== null && r.costPerHour !== null && !loses(r)) return r;
  }
  return planned;
}

/** A rate with the spot's drop banked, when that pays for its pickups and bank trips (lootValue.ts); the rate as it was otherwise. */
function withLoot(r: (ModelRate & { secondsPerKill: number }) | null, foe: string, market: Market, state: PlayerState): ModelRate | null {
  if (!r) return null;
  const mode = state.mode;
  // At 55 Magic a drop worth more alched than sold is alched (the money guide's rune armour and weapons).
  const alch = (levelOf(state, 'magic') ?? 0) >= 55;
  const { secondsPerKill, ...rate } = r;
  // The method's own catalogue entry decides who may train there (members flag); here only the spot's facts are read.
  const spot = spotsOf().get(foe);
  const each = spot?.guide ? guideDropValue(spot.guide, market.prices, market.restriction, alch) : spot?.sell ? dropValue(spot.sell, market.prices, market.restriction) : null;
  const trip = termsOf(foe).tripMinutes;
  const extra = each !== null && spot?.sell ? lootSecondsPerKill(each, trip ? (trip[0] + trip[1]) / 2 : 4.5, coinsPerMinute(market.prices, mode)) : null;
  if (extra === null || each === null) return rate;
  const slower = secondsPerKill / (secondsPerKill + extra);
  return { ...rate, xph: [rate.xph[0] * slower, rate.xph[1] * slower], costPerHour: rate.costPerHour === null ? null : rate.costPerHour * slower,
    lootPerHour: (3600 / (secondsPerKill + extra)) * each, loot: spot!.guide ? 'Drops' : spot!.sell, drops: spot!.guide ? guideDrops(spot!.guide) : [spot!.sell!] };
}

/** A bow has no melee hit, so a bow user trains melee with the owned melee weapon that deals the most damage per second; none owned: fists. */
function meleeStandIn(state: PlayerState, skill: string): GearPiece | null {
  const levels = Object.fromEntries(Object.entries(state.levels).flatMap(([k, v]) => v.known ? [[k, v.value]] : []));
  const owned = (p: GearPiece) => { const i = state.owned?.items.get(nameKey(p.name)); return (i?.carried ?? 0) + (i?.bank ?? 0) > 0; };
  const lv = levels as unknown as Levels, quests = state.quests.known ? new Set(state.quests.value) : undefined;
  return [...trainingWeapons(lv, state.mode, quests).filter(owned), ...ownedExtras(state.owned, lv, state.mode, quests).filter((p) => p.slot === 'weapon')]
    .filter((p) => trainsWith(p, skill))
    .map((p) => ({ p, dps: meleeValue(levelsOf(levels), p, null) })).sort((a, b) => b.dps - a.dps)[0]?.p ?? null;
}

/** The worn items as gear pieces by slot. A weapon that cannot train the skill, or that the gear data does not know, gives way to an owned one. */
function worn(state: PlayerState, skill: string): { weapon: GearPiece | null; neck: GearPiece | null; armour: GearPiece[]; unknown: number } {
  const e = state.equipment;
  const held = e.weapon ? gearPieceByName(e.weapon) : null;
  const weapon = e.weapon && (!held || shootsOnly(held) || !trainsWith(held, skill)) ? meleeStandIn(state, skill) : held;
  const armour: GearPiece[] = [];
  let unknown = 0;
  for (const [game, slot] of Object.entries(GAME_SLOT)) {
    if (!e[game] || !ARMOUR_SLOTS.includes(slot)) continue;
    const p = gearPieceByName(e[game]);
    if (p) armour.push(p);
    else if (!EXTRA_SLOTS.includes(slot)) unknown++;
  }
  return { weapon, neck: e.amulet ? gearPieceByName(e.amulet) : null, armour, unknown };
}

/** The spot's terms for an opponent, from the route's spots. */
const termsOf = (foe: string) => termsFor()[foe] ?? {};
const atLevels = (f: CombatFoe) => !TRAINER_LEVELS[f.name] || TRAINER_LEVELS[f.name].includes(f.combat);

/** A training fight that a plan uses only with the model's own rate for this player; without one it is sent to a manual check. */
export const needsRate = (m: Pick<TrainingMethod, 'npcNames' | 'kit' | 'skills'>): boolean => !!m.npcNames?.length && !endlessFoe(m.npcNames[0])
  && (['f2p-bow', 'strike-spell'].includes(m.kit ?? '') || ['attack', 'strength', 'defence'].some((skill) => m.skills.includes(skill)));

/** Why a melee method's opponent is no safe training at this Hitpoints level (the same unsafe rule the melee rate filters with), or null:
 * safe, not a melee method, or not known. An unsafe opponent has no rate, which must not read as an unrated but available method. */
export function meleeUnsafe(m: TrainingMethod, state: PlayerState): string | null {
  if (m.kind !== 'method' || !m.npcNames?.length || !m.skills.length || !m.skills.every(s => MELEE.has(s))) return null;
  const hp = levelOf(state, 'hitpoints');
  const variants = foeVariants(m.npcNames[0]).filter(atLevels);
  if (hp === undefined || !variants.length) return null;
  const reasons = variants.map(f => unsafe(f, termsOf(m.npcNames![0]), hp));
  return reasons.every(Boolean) ? reasons[0] : null;
}

/** A rate with the kill it is built from: seconds and pieces of food a kill, in the named food. */
type KillRate = ModelRate & { secondsPerKill: number; fightSeconds?: number; foodPerKill?: number; food?: string };

/** One kill of the method's opponent in this style for this player, from the model the Skills page uses (the Money engine times
 * combat methods with it when its own melee estimate cannot use the worn weapon). Null when the model has no answer. */
export function killPace(m: TrainingMethod, skill: string, state: PlayerState, prices?: PriceView | null): { secondsPerKill: number; foodPerKill: number; food: string | null } | null {
  if (m.kind !== 'method' || !m.skills.includes(skill) || !m.npcNames?.length || state.equipmentKnown !== true) return null;
  const r = MELEE.has(skill) ? meleeRate(m.npcNames[0], skill as 'attack' | 'strength' | 'defence', state, prices, m.members)
    : skill === 'ranged' && m.kit === 'f2p-bow' ? rangedRate(m, state, prices) : null;
  return r ? { secondsPerKill: r.secondsPerKill, foodPerKill: r.foodPerKill ?? 0, food: r.food ?? null } : null;
}

/** Kills of a foe outside a melee method (a Slayer task, a reanimated head) in the worn kit, for a melee skill still below 99. */
export function ownMelee(foe: string, state: PlayerState, prices?: PriceView | null): KillRate | null {
  const style = killStyle(state, (['strength', 'attack', 'defence'] as const).filter((s) => (levelOf(state, s) ?? 99) < 99));
  return style ? meleeRate(foe, style, state, prices, true) : null;
}

/** Melee rates by what they read (opponent, style, mode, the melee levels and the kit worn for the fight), per price view: forecasts ask the same ones again and again. */
const meleeRates = new WeakMap<object, Map<string, KillRate | null>>();
export function meleeRate(npc: string, skill: 'attack' | 'strength' | 'defence', state: PlayerState, prices?: PriceView | null, members = false): KillRate | null {
  const gear = worn(state, skill);
  const byPrices = meleeRates.get(prices ?? meleeRates) ?? new Map<string, KillRate | null>();
  meleeRates.set(prices ?? meleeRates, byPrices);
  const kit = gear && [gear.weapon?.name, gear.neck?.name, ...gear.armour.map((p) => p.name), gear.unknown].join(',');
  const key = [npc, skill, members, state.mode, ...(['attack', 'strength', 'defence', 'hitpoints', 'prayer'] as const).map((s) => levelOf(state, s)), kit].join('|');
  if (!byPrices.has(key)) {
    if (byPrices.size >= 20_000) byPrices.clear();
    byPrices.set(key, meleeRateFresh(npc, skill, state, prices, members, gear));
  }
  const rate = byPrices.get(key)!;
  return rate && { ...rate };
}

function meleeRateFresh(npc: string, skill: 'attack' | 'strength' | 'defence', state: PlayerState, prices: PriceView | null | undefined, members: boolean,
  gear: ReturnType<typeof worn>): KillRate | null {
  const lv = { attack: levelOf(state, 'attack'), strength: levelOf(state, 'strength'), defence: levelOf(state, 'defence'), hitpoints: levelOf(state, 'hitpoints') };
  if (Object.values(lv).some((v) => v === undefined)) return null;
  const levels = lv as { attack: number; strength: number; defence: number; hitpoints: number };
  const food = FOODS.find((f) => f.name === 'Salmon') ?? FOODS[0];
  if (!gear || !food || levels[skill] >= 99) return null;
  const terms = termsOf(npc);
  const from = xpForLevel(levels[skill]);
  const to = xpForLevel(Math.min(99, levels[skill] + MELEE_LEVELS));
  // A protection prayer the player can pray turns the opponent into the style it leaves (none: no hits).
  const prayer = levelOf(state, 'prayer') ?? 1;
  const pray = terms.prayer && prayer >= terms.prayer.level ? terms.prayer : null;
  const best = foeVariants(npc, members).filter(atLevels).map((f) => prayedFoe(f, pray)).filter((f) => !unsafe(f, terms, levels.hitpoints)).flatMap((foe) => {
    const e = estimateCombat({
      foe, levels, goals: [{ skill, exp: to }], weapon: gear.weapon, neck: gear.neck, armour: gear.armour, unknownPieces: gear.unknown, food,
      xp: { [skill]: from }, ...terms,
    });
    return e ? [e] : [];
  }).sort((a, b) => a.totalMinutes.mid - b.totalMinutes.mid)[0];
  if (!best) return null;
  const xp = to - from;
  // The food eaten is the cost (owned food is used up too): none eaten is 0; eaten without a known price is unknown, never free.
  const foodPrice = supplyPrice(food.name, prices, state.mode);
  const foodCost = best.food.mid <= 0 ? 0 : foodPrice === null ? null : (best.food.mid * foodPrice * 60) / Math.max(1e-6, best.totalMinutes.mid);
  // The prayer drains a point every 3 s at prayer bonus 0 (drain effect 12, OSRS Wiki Prayer); a dose restores 7 + a quarter of the level.
  // shortcut: no prayer bonus and no flicking; the potions do not shorten the food trips.
  const potions = pray ? 1_200 / (7 + Math.floor(prayer / 4)) / 4 : 0;
  const potionPrice = potions ? supplyPrice(PRAYER_POTION, prices, state.mode) : 0;
  const costPerHour = foodCost === null || potionPrice === null ? null : foodCost + potions * potionPrice;
  return {
    xph: [(xp * 60) / best.totalMinutes.high, (xp * 60) / Math.max(1e-6, best.totalMinutes.low)], costPerHour, ...(best.food.mid > 0 || potions ? { costName: [best.food.mid > 0 ? food.name.toLowerCase() : '', potions ? 'prayer potions' : ''].filter(Boolean).join(' and ') } : {}),
    exactNeeds: true,
    needs: [
      ...[gear.weapon, gear.neck, ...gear.armour].filter((p): p is GearPiece => p !== null).map(p => ({ type: 'item' as const, name: p.name, count: 1, equip: true })),
      ...(best.nextTrip > 0 ? [{ type: 'item' as const, name: food.name, count: Math.ceil(best.nextTrip), refill: Math.ceil(best.nextTrip), anyOf: FOODS.filter(f => f.name !== food.name).map(f => f.name), ...(best.foodOptional ? { optional: true } : {}) }] : []),
      ...(potions ? [{ type: 'item' as const, name: PRAYER_POTION, count: Math.ceil(potions), refill: Math.ceil(potions) }] : []),
    ],
    basis: gear.weapon?.name ?? 'unarmed',
    secondsPerKill: (best.totalMinutes.mid * 60) / best.kills, fightSeconds: best.secondsPerKill, foodPerKill: best.food.mid / best.kills, food: food.name,
  };
}

/** All styles use the same incoming-hit, eating, free-heal and bank-trip model. A safespot is never inferred from a method's prose. */
function styleRecovery(m: TrainingMethod, level: number, state: PlayerState, foe: CombatFoe,
  hit: { maxHit: number; chance: number; speedTicks: number }, perKillXp: number, prices?: PriceView | null,
  needs: MethodNeed[] = m.needs, pickupSeconds = 0, zeroIsOne = true, goalKills?: number) {
  const hp = levelOf(state, 'hitpoints');
  const defence = levelOf(state, 'defence');
  const declared = termsOf(foe.name);
  const place = m.place ? matchStrict(m.place) : null;
  const fallbackTrip = !declared.tripMinutes && place ? bankTrip({ place }, undefined, bankAccess(state)) : null;
  const terms = { ...declared, ...(fallbackTrip ? { tripMinutes: fallbackTrip.minutes } : {}) };
  if (hp === undefined || unsafe(foe, terms, hp) || (foe.maxHit > 0 && defence === undefined)) return null;
  // The shared incoming melee roll is not a substitute for an unmodelled magic/ranged defence formula.
  if (foe.maxHit > 0 && !['stab', 'slash', 'crush'].includes(foe.attackStyle)) return null;
  const a = attacksToKill(foe.hitpoints, hit.maxHit, hit.chance, zeroIsOne);
  if (!Number.isFinite(a.mean) || !(perKillXp > 0)) return null;
  const foodNeed = needs.find((n) => n.type === 'item' && FOODS.some((f) => f.name === n.name));
  const food = FOODS.find((f) => f.name === (foodNeed?.type === 'item' ? foodNeed.name : 'Salmon'))!;
  const pieces = Object.entries(state.equipment).filter(([slot]) => slot in GAME_SLOT);
  const unknown = pieces.some(([slot, name]) => !EXTRA_SLOTS.includes(GAME_SLOT[slot]) && !gearPieceByName(name) && !(slot === 'weapon' && RANGED_GEAR.some((g) => nameKey(g.name) === nameKey(name) && g.speed)));
  const bonus = pieces.reduce((sum, [, name]) => sum + (gearPieceByName(name)?.defence[foe.attackStyle as 'stab' | 'slash' | 'crush'] ?? 0), 0);
  const incoming = counterDamage(foe, hit.maxHit, hit.chance, hit.speedTicks, defence ?? 1, bonus, zeroIsOne);
  if (!Number.isFinite(incoming.mean) || !Number.isFinite(incoming.variance)) return null;
  const kills = goalKills === undefined ? Math.max(1, Math.ceil((xpForLevel(Math.min(99, level + MELEE_LEVELS)) - xpForLevel(level)) / perKillXp)) : Math.max(1, Math.ceil(goalKills));
  const between = terms.betweenKills ?? BETWEEN;
  const recovery = combatRecovery({ ...terms, foe, hitpoints: hp, food,
    // Strike runes occupy one stack each; the declared ranged equipment is worn. Keep the food within the actual bag.
    foodSlots: Math.max(1, Math.min(26, foodNeed?.type === 'item' ? foodNeed.refill ?? foodNeed.count ?? 26 : 26, 28 - needs.filter(n => n.type === 'item' && !n.equip && !FOODS.some(f => f.name === n.name)).length)),
    kills, fightMean: kills * a.mean * hit.speedTicks * TICK, fightVar: kills * a.variance * (hit.speedTicks * TICK) ** 2,
    damageMean: kills * incoming.mean, damageVar: kills * incoming.variance,
    margin: combatMargin(unknown ? 'basic' : 'formula', Boolean(foe.aggressive || terms.groupAggro)),
    betweenKills: [between[0] + pickupSeconds, between[1] + pickupSeconds],
  });
  const price = supplyPrice(food.name, prices, state.mode);
  const foodCost = recovery.food.mid === 0 ? 0 : price === null ? null : recovery.food.mid * price;
  const hours = recovery.totalMinutes.mid / 60;
  return { recovery, kills, hours, foodCost, food: food.name,
    warning: unknown ? 'Some worn defence bonuses are unknown; food and time are approximate.' : undefined };
}

/** Complete bow-path demand using the existing arrow and recovery models; never grant a projected kit. */
export function rangedGoalNeeds(legs: readonly { method: TrainingMethod; fromLevel: number; toLevel: number; needs?: MethodNeed[] }[], state: PlayerState, xp: number, target: number, prices?: PriceView | null): MethodNeed[] | null {
  const level = levelOf(state, 'ranged');
  if (level === undefined || !Number.isInteger(target) || target <= level || target > 99 || !legs.length || !Number.isFinite(xp) || xp < xpForLevel(level) || xp >= xpForLevel(level + 1)) return null;
  type Item = Extract<MethodNeed, { type: 'item' }>;
  const materials: Item[] = [], kit: Item[] = [], buffers: Item[] = [];
  let end = level;
  for (const leg of legs) {
    if (leg.method.kit !== 'f2p-bow' || !leg.needs || leg.fromLevel !== end || !Number.isInteger(leg.toLevel) || leg.toLevel <= end || leg.toLevel > 99) return null;
    const selected = rangedKitOf(leg.needs, state.equipment), foe = methodFoe(leg.method);
    const ammo = goalArrows([leg], state, Math.max(xp, xpForLevel(leg.fromLevel)), prices);
    if (!selected || !foe || !ammo) return null;
    const hit = rangedHit(leg.fromLevel, selected.bow, selected.arrow, selected.worn, foe, trainingRangedStyle(leg.fromLevel));
    if (!hit) return null;
    // Full leg horizon: do not repeatedly give the character a fresh HP pool for every three-level rate sample.
    // An endless opponent takes no food and no kills, only arrows.
    const perKill = xpPerKill(foe);
    const kills = Math.ceil((xpForLevel(leg.toLevel) - Math.max(xp, xpForLevel(leg.fromLevel))) / perKill);
    const sustained = foe.endless ? null : styleRecovery(leg.method, leg.fromLevel, { ...state, equipment: selected.equipment }, foe, hit, perKill, prices, leg.needs, ARROW_PICKUP, true, kills);
    if (!sustained && !foe.endless) return null;
    const eaten = sustained?.recovery.food.high ?? 0;
    const food = leg.needs.find((n): n is Item => n.type === 'item' && FOODS.some(f => f.name === n.name));
    if (eaten > 0 && (!food || !Number.isFinite(food.count) || food.count! <= 0)) return null; // A missing food declaration is not a funded/safe complete kit.
    materials.push({ type: 'item', name: selected.arrow, count: Math.ceil(ammo.lostPickingUp.high) });
    if (food) materials.push({ ...food, equip: undefined, count: Math.ceil(eaten) });
    for (const n of leg.needs) {
      if (n.type !== 'item') continue;
      if (n.name === selected.arrow || FOODS.some(f => f.name === n.name)) buffers.push(n);
      else kit.push(n);
    }
    end = leg.toLevel;
  }
  return end === target ? mergeGoalNeeds(materials, kit, buffers) : null;
}

function rangedRate(m: TrainingMethod, state: PlayerState, prices?: PriceView | null, ammo?: string): KillRate | null {
  const level = levelOf(state, 'ranged');
  const foe = methodFoe(m);
  if (level === undefined || !foe || level >= 99) return null;
  const kit = rangedNeeds(state, prices).filter((n) => n.type === 'item');
  const [bow, arrow] = [kit[0]?.name, ammo ?? kit[1]?.name];
  if (!bow || !arrow) return null;
  const equipment = rangedEquipment(state.equipment, kit);
  const armour = Object.entries(equipment).filter(([slot]) => slot !== 'weapon' && slot !== 'ammo').map(([, name]) => name);
  const hit = rangedHit(level, bow, arrow, armour, foe, trainingRangedStyle(level));
  if (!hit) return null;
  const shots = attacksToKill(foe.hitpoints, hit.maxHit, hit.chance).mean;
  if (!Number.isFinite(shots)) return null;
  const perKill = xpPerKill(foe);
  const sustained = styleRecovery(m, level, { ...state, equipment }, foe, hit, perKill, prices, m.needs, ARROW_PICKUP);
  if (!sustained) return null;
  const { recovery, kills, hours, foodCost } = sustained;
  const price = supplyPrice(arrow, prices, state.mode);
  const ammoCost = price === null ? null : kills * shots * ARROW_BREAK * price;
  return {
    xph: [(kills * perKill * 60) / recovery.totalMinutes.high, (kills * perKill * 60) / recovery.totalMinutes.low],
    costPerHour: ammoCost === null || foodCost === null ? null : (ammoCost + foodCost) / hours,
    costName: recovery.food.mid > 0 ? `arrows and ${sustained.food.toLowerCase()}` : 'arrows',
    basis: `${bow}, ${arrow}`, ...(ammo ? { ammo } : {}),
    exactNeeds: true,
    needs: [...m.needs.filter((n) => n.type === 'item' && !FOODS.some((f) => f.name === n.name)), ...modelFood(recovery, sustained.food)],
    secondsPerKill: (recovery.totalMinutes.mid * 60) / kills, foodPerKill: recovery.food.mid / kills, food: sustained.food,
    ...(sustained.warning ? { warning: sustained.warning } : {}),
  };
}

function improvesCombatRate(rate: ModelRate | null, before: ModelRate): boolean {
  return rate !== null && rate.xph[0] + rate.xph[1] >= before.xph[0] + before.xph[1]
    && (rate.xph[0] + rate.xph[1] > before.xph[0] + before.xph[1]
      || rate.costPerHour !== null && before.costPerHour !== null && rate.costPerHour < before.costPerHour);
}

function magicRate(m: TrainingMethod, state: PlayerState, prices?: PriceView | null, spell?: string): KillRate | null {
  const recipe = strikeRecipe(state, undefined, spell);
  const clothing = recipe.needs.filter(need => {
    const piece = need.type === 'item' && need.equip ? gearPieceByName(need.name) : null;
    return piece !== null && piece.slot !== 'weapon';
  });
  let needs = recipe.needs.filter(need => !clothing.includes(need));
  let best = magicKitRate(m, state, prices, { ...recipe, needs });
  if (!best) return null;
  // More Magic attack is not automatically more practical XP: lost armour, food and loot banking count too.
  const remaining = new Set(clothing);
  let changed = true;
  while (changed) {
    changed = false;
    for (const item of remaining) {
      const candidate = magicKitRate(m, state, prices, { ...recipe, needs: [...needs, item] });
      if (!candidate || !improvesCombatRate(candidate, best)
        || candidate.costPerHour === null || best.costPerHour === null || candidate.costPerHour > best.costPerHour) continue;
      needs = [...needs, item]; best = candidate; remaining.delete(item); changed = true;
    }
  }
  return best;
}

function magicKitRate(m: TrainingMethod, state: PlayerState, prices: PriceView | null | undefined, { spell, needs }: ReturnType<typeof strikeRecipe>): KillRate | null {
  const level = levelOf(state, 'magic');
  const foe = methodFoe(m);
  if (level === undefined || !foe || level >= 99) return null;
  const staff = Object.entries(STAFFS).find(([, s]) => needs.some((n) => n.type === 'item' && n.equip && nameKey(n.name) === nameKey(s.name)));
  const equipment = { ...state.equipment };
  for (const need of needs) {
    const piece = need.type === 'item' && need.equip ? gearPieceByName(need.name) : null;
    if (piece) equipment[piece.slot] = piece.name;
  }
  if (equipment.weapon && !gearPieceByName(equipment.weapon)) return null;
  // The magic attack bonus of what is worn; an item the gear data does not know counts as 0.
  const bonus = () => Object.values(equipment).reduce((a, n) => a + (gearPieceByName(n)?.attack.magic ?? 0), 0);
  let hit = spellHit(spell, level, bonus(), foe);
  // Armour whose magic penalty leaves the spell no chance to hit is taken off while casting, and the step says so.
  const blocking = hit && hit.chance <= 0 ? Object.entries(equipment).filter(([slot, n]) => slot !== 'weapon' && (gearPieceByName(n)?.attack.magic ?? 0) < 0
    && !needs.some((need) => need.type === 'item' && nameKey(need.name) === nameKey(n))) : [];
  for (const [slot] of blocking) delete equipment[slot];
  if (blocking.length) hit = spellHit(spell, level, bonus(), foe);
  if (!hit) return null;
  const takeOff = blocking.length ? `Take off ${blocking.map(([, n]) => n).join(', ')} while casting: their magic penalty leaves ${spell.name} no chance to hit.` : '';
  const { maxHit, chance } = hit;
  const casts = attacksToKill(foe.hitpoints, maxHit, chance, false).mean;
  if (!Number.isFinite(casts)) return null;
  // Base XP for every cast, a splash too, and 2 per point of damage: a kill is its hit points of damage.
  const perKill = casts * spell.xp + 2 * foe.hitpoints;
  const sustained = styleRecovery(m, level, { ...state, equipment }, foe, { maxHit, chance, speedTicks: SPELL_TICKS }, perKill, prices, needs, 0, false);
  if (!sustained) return null;
  const { recovery, kills, hours, foodCost } = sustained;
  const runes = Object.entries(spell.runes).filter(([element]) => element !== staff?.[0]);
  const perCast = runes.reduce<number | null>((a, [element, qty]) => {
    const p = supplyPrice(`${element[0].toUpperCase()}${element.slice(1)} rune`, prices, state.mode);
    return a === null || p === null ? null : a + p * qty;
  }, 0);
  return {
    xph: [(kills * perKill * 60) / recovery.totalMinutes.high, (kills * perKill * 60) / recovery.totalMinutes.low],
    costPerHour: perCast === null || foodCost === null ? null : (kills * casts * perCast + foodCost) / hours,
    exactNeeds: true,
    needs: [...needs.filter(n => n.type !== 'item' || !FOODS.some(f => f.name === n.name)),
      ...modelFood(recovery, sustained.food)],
    costName: recovery.food.mid > 0 ? `runes and ${sustained.food.toLowerCase()}` : 'runes',
    basis: spell.name,
    secondsPerKill: (recovery.totalMinutes.mid * 60) / kills, foodPerKill: recovery.food.mid / kills, food: sustained.food,
    ...(sustained.warning || takeOff ? { warning: [takeOff, sustained.warning].filter(Boolean).join(' ') } : {}),
  };
}
