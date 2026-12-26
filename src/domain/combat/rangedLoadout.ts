import { ARROW_BREAK_RATE, rangedMaximumHit, trainingRangedStyleBonus } from './combatEstimate';
import { coinsPerMinute } from '../market/lootValue';
// One level-appropriate ranged kit for preparation and forecasts; unlocks and arrow compatibility reuse StyleGear.
import { gearPieceByName, shootsOnly } from './gearAdvisor';
import { pickKit } from './kitPick';
import { STYLE_GEAR, ammoFits, usableStyleOption, type StyleOption } from './styleGear';
import { heldOf, levelOf, questOf, wornItemsOf, type PlayerState } from '../player/playerState';
import { countWorn } from '../items/equipmentCount';
import { nameKey } from '../items/itemKey';
import type { MethodNeed } from '../training/trainingRouter';
import { coinsOf } from '../player/playerState';
import { supplyPrice } from '../market/itemPrice';
import type { PriceView } from '../market/quotes';
import { rangedGearJson } from '../../data';

// Ordinary F2P longbows share their corresponding shortbow's unlock and arrow cap (OSRS Wiki: Bow).
const LONG: Readonly<Record<string, string>> = { Shortbow: 'Longbow', 'Oak shortbow': 'Oak longbow', 'Willow shortbow': 'Willow longbow', 'Maple shortbow': 'Maple longbow' };
const bows = STYLE_GEAR.ranged.weapon.map(o => ({ ...o, names: [...o.names, ...o.names.flatMap(n => LONG[n] ? [LONG[n]] : [])] }));
const ammo = STYLE_GEAR.ranged.ammo;
// shortcut: members bows and the arrows only they fire are watched only as the picked kit (the step's own items), because the plugin
// watch list holds 40 names and the free kit fills most of it; watch them all once the in-game target knows the account's mode.
const MEMBERS_ONLY = new Set(bows.filter(o => o.members).flatMap(o => [...o.names, ...(o.upTo ? [o.upTo] : [])]));
export const RANGED_WATCH = [...new Set([...bows.flatMap(o => o.names), ...Object.values(STYLE_GEAR.ranged).flatMap(options => options.flatMap(o => o.names))])]
  .filter(n => !MEMBERS_ONLY.has(n));
const stats = rangedGearJson.items;
const SLOTS = new Map(stats.map(g => [nameKey(g.name), g.slot]));
const armourSlots = ['head', 'body', 'legs', 'hands', 'neck', 'feet', 'cape'] as const;
const starter = (options: readonly StyleOption[]) => options.filter(o => !o.reqs.length && !o.quests.length).flatMap(o => o.names)
  .filter(name => stats.some(g => g.name === name && g.rangedAttack >= 0))
  .sort((a, b) => (stats.find(g => g.name === b)?.rangedAttack ?? 0) - (stats.find(g => g.name === a)?.rangedAttack ?? 0))[0];

/** The worn ranged weapon that is none of the table's bows (a crossbow, a blowpipe): no bow is bought in its place. */
export function otherRanged(state: PlayerState): string | undefined {
  const weapon = state.equipment.weapon;
  return weapon && shootsOnly(gearPieceByName(weapon)) && !bows.some(o => o.names.includes(weapon)) ? weapon : undefined;
}

/** The arrows a bow fires (styleGear notes), strongest first; none for a bow the table does not know. */
export function arrowsFor(bowName: string): string[] {
  const canonical = bows.find(o => o.names.includes(bowName))?.names[0];
  return canonical ? ammo.filter(o => !ammoFits(o, canonical, STYLE_GEAR.ranged.weapon)).flatMap(o => o.names) : [];
}

/** The kit with other arrows in the ammunition slot: a method that fires cheaper ones to stay at plus or zero (ModelRate.ammo). */
export function withArrow(kit: readonly MethodNeed[], arrow?: string): readonly MethodNeed[] {
  return arrow ? kit.map((n) => (n.type === 'item' && ammo.some((o) => o.names.includes(n.name)) ? { ...n, name: arrow } : n)) : kit;
}

/** Project exactly the equipped kit requested by preparation, rather than forecasting in the old melee armour. */
export function rangedEquipment(worn: Readonly<Record<string, string>>, needs: readonly MethodNeed[]): Record<string, string> {
  const equipment = { ...worn };
  for (const n of needs) {
    if (n.type !== 'item' || !n.equip) continue;
    const declaredSlot = SLOTS.get(nameKey(n.name))
      ?? Object.entries(STYLE_GEAR.ranged).find(([, options]) => options.some(o => o.names.includes(n.name)))?.[0];
    // Melee pieces from the Gear advisor take their slot from the gear table.
    const slot = declaredSlot === '2h' ? 'weapon' : declaredSlot ?? gearPieceByName(n.name)?.slot;
    if (slot) equipment[slot] = n.name;
  }
  if (gearPieceByName(equipment.weapon ?? '')?.twoHanded) delete equipment.shield;
  return equipment;
}

// App preparation thresholds, not predicted consumption: refill a low stack, but do not interrupt after every shot.
const STARTER_ARROWS = 100;
const LOW_ARROWS = 20;

// The kit depends only on the state and prices, but the training advice asks once per method viewed (~40 per advice).
const rangedCache = new WeakMap<PlayerState, Map<PriceView | null | undefined, readonly MethodNeed[]>>();
export function rangedNeeds(state: PlayerState, prices?: PriceView | null): readonly MethodNeed[] {
  let byPrices = rangedCache.get(state);
  if (!byPrices) rangedCache.set(state, byPrices = new Map());
  let hit = byPrices.get(prices);
  if (!hit) byPrices.set(prices, hit = computeRangedNeeds(state, prices));
  return hit;
}

function computeRangedNeeds(state: PlayerState, prices?: PriceView | null): MethodNeed[] {
  const usable = bows.filter(o => usableStyleOption(o, (s) => levelOf(state, s), (q) => questOf(state, q) === 'DONE', state.mode));
  const options = usable.flatMap(o => o.names);
  const worn = new Set(Object.values(state.equipment).map(nameKey));
  let bow = options.find(name => worn.has(nameKey(name))) ?? options.find(name => (heldOf(state, name).total ?? 0) > 0) ?? 'Shortbow';
  const owned = (name: string) => { const h = heldOf(state, name); return worn.has(nameKey(name)) || h.presence === 'PRESENT' || h.equipped > 0; };
  const price = (name: string) => supplyPrice(name, prices, state.mode);
  const cash = coinsOf(state).total;
  const arrowReserve = price('Bronze arrow');
  const foodReserve = price('Salmon');
  const armourReserve = armourSlots.filter(slot => !['neck', 'cape'].includes(slot)).reduce<number | null>((total, slot) => {
    const allowed = (STYLE_GEAR.ranged[slot] ?? []).filter(o => usableStyleOption(o, s => levelOf(state, s), q => questOf(state, q) === 'DONE', state.mode));
    if (allowed.some(o => o.names.some(owned))) return total;
    const name = starter(allowed);
    const cost = name ? price(name) : 0;
    return total === null || cost === null ? null : total + cost;
  }, 0);
  // Reserve one starter stack, food and cheap armour before optional upgrades; unknown cash/prices justify no purchases.
  let budget = cash !== null && arrowReserve !== null && foodReserve !== null && armourReserve !== null ? Math.max(0, cash - 100 * arrowReserve - 10 * foodReserve - armourReserve) : null;
  const canBuy = (name: string) => {
    const p = price(name);
    return heldOf(state, name).presence === 'MISSING' && p !== null && budget !== null && p <= budget;
  };
  // The normal unlocked bow is a progression need; preparation/funding disclose a shortfall instead of hiding the upgrade.
  const unlocked = usable[0];
  if (unlocked && !unlocked.names.includes(bow)) {
    const name = unlocked.names.find(owned) ?? unlocked.names[0];
    if (!owned(name) && budget !== null) budget = Math.max(0, budget - (price(name) ?? budget));
    bow = name;
  }
  const candidates = arrowsFor(bow).map(name => {
    const held = heldOf(state, name);
    const equipped = countWorn(wornItemsOf(state), n => nameKey(n) === nameKey(name)).count;
    return { name, held, equipped };
  });
  // Reuse an adequate worn/owned stack. Unread compatible stock must settle before an absent stack can justify a purchase.
  // Among unread stacks worth decides too: the strongest gave a player with 0 gp and 71 Bronze arrows the rate of Amethyst.
  const unread = candidates.filter(o => o.held.bank === null), pool = unread.length ? unread : candidates;
  let arrow = candidates.find(o => o.equipped >= LOW_ARROWS || (o.held.total ?? 0) >= STARTER_ARROWS)
    ?? [...pool].sort((a, b) => (b.held.total ?? 0) - (a.held.total ?? 0)).find(o => (o.held.total ?? 0) > 0)
    ?? candidates.find(o => o.name === 'Bronze arrow')!;
  const adequate = candidates.filter(o => o.equipped >= LOW_ARROWS || (o.held.total ?? 0) >= STARTER_ARROWS);
  const ammoBudget = cash !== null && budget !== null && arrowReserve !== null ? Math.min(cash, budget + STARTER_ARROWS * arrowReserve) : 0;
  // Review paid ammunition with a bow purchase or a needed refill, not an extra trip for every unlock.
  const buy = !adequate.length || (!unread.length && !owned(bow)) ? pool.filter(o =>
    o.held.presence !== 'PRESENT' && price(o.name) !== null && STARTER_ARROWS * price(o.name)! <= ammoBudget) : [];
  const minute = coinsPerMinute(prices, state.mode);
  const speed = Math.max(1, (stats.find(g => g.name === bow)?.speed ?? 4) - 1);
  const timeValue = minute === null ? 0 : minute * speed * 0.6 / 60;
  const efficiency = (name: string) => {
    const p = price(name), strength = stats.find(g => g.name === name)?.rangedStrength;
    return p === null || strength === undefined ? null : rangedMaximumHit(levelOf(state, 'ranged') ?? 1, strength, trainingRangedStyleBonus(levelOf(state, 'ranged') ?? 1)) / Math.max(0.001, timeValue + p * ARROW_BREAK_RATE);
  };
  const optionsByValue = [...adequate, ...buy].filter(o => efficiency(o.name) !== null)
    .sort((a, b) => efficiency(b.name)! - efficiency(a.name)! || price(a.name)! - price(b.name)!);
  const currentStack = candidates.find(o => o.equipped >= LOW_ARROWS);
  const bestValue = optionsByValue[0];
  const keepCurrent = currentStack && worn.has(nameKey(bow)) && (!bestValue || efficiency(currentStack.name) === null || efficiency(bestValue.name)! <= efficiency(currentStack.name)! * 1.1);
  if (keepCurrent) arrow = currentStack;
  else if (optionsByValue.length) arrow = optionsByValue[0];
  if (buy.includes(arrow) && budget !== null && arrowReserve !== null) budget = Math.max(0, budget - STARTER_ARROWS * Math.max(0, price(arrow.name)! - arrowReserve));
  if (!adequate.length && !buy.length && pool.every(o => (o.held.total ?? 0) === 0 && o.equipped === 0)) {
    const priced = pool.filter(o => price(o.name) !== null).sort((a, b) => price(a.name)! - price(b.name)!);
    arrow = priced[0] ?? unread.at(-1) ?? arrow;
  }
  // Armour through the one kit rule of every style: Ranged attack first, then total defence (studded beats hardleather at +8).
  const armour: MethodNeed[] = pickKit({
    mode: state.mode,
    slots: armourSlots.map(slot => {
      const allowed = (STYLE_GEAR.ranged[slot] ?? []).filter(o => usableStyleOption(o, s => levelOf(state, s), q => questOf(state, q) === 'DONE', state.mode));
      return { slot, names: allowed.flatMap(o => o.names), wearOnly: ['feet', 'cape'].includes(slot), starter: ['neck', 'cape'].includes(slot) ? null : starter(allowed) };
    }),
    rank: name => { const g = stats.find(x => x.name === name); return [g?.rangedAttack ?? 0, g?.defence ?? 0]; },
    owned,
    price: name => (stats.some(g => g.name === name) && canBuy(name) ? price(name) : null),
    budget,
  }).map(k => ({ type: 'item', name: k.name, count: 1, equip: true }));
  return [
    ...(levelOf(state, 'ranged') === undefined ? [{ type: 'skill' as const, skill: 'ranged', min: 1 }] : []),
    { type: 'item', name: bow, equip: true },
    { type: 'item', name: arrow.name, count: arrow.equipped >= LOW_ARROWS ? LOW_ARROWS : STARTER_ARROWS, equip: true },
    ...armour,
  ];
}
