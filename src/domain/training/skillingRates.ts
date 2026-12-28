// What a gathering method (Woodcutting, Fishing, Mining) gives this player per hour, and where: one engine for every tree, rock and fishing spot, the same
// way the combat engines work (combatRates.ts). From data/skilling.json (built from the OSRS Wiki by scripts/data/build-skilling.ts):
//   - the chance per roll by the skilling success function (skillChance.ts) for the level and the best usable tool the player has (a better axe is a
//     better chance, a better pickaxe a faster roll), the fishing cascade best fish first;
//   - the time per roll (action lengths), the trees' despawn timers and the rocks' respawns shared by the rocks of the spot;
//   - a full bag: dropped, or banked at the spot's own bank (bankTrip.ts, the same walk as the combat spots) when the coins pay for the walk
//     (lootValue.bankingPays, the same rule as combat loot); bait used up is the cost;
//   - every candidate spot of the method is worked out and the best one wins: the most XP, counting the coins banked as time saved. A spot next to a
//     bank wins whenever its shorter walk makes it better, and never only because it is near.
// Nothing here names a tree, a rock, a spot or a bank: a new one, members ones too, is an entry in scripts/data/skilling.defs.json and a build.

import { skillingJson } from '../../data';
import { bankTrip } from '../travel/bankTrip';
import { cascade, skillChance } from '../player/skillChance';
import { bankingPays, coinsPerMinute, coinTimeShare, dropValue } from '../market/lootValue';
import { heldExact, levelOf, questOf, type PlayerState } from '../player/playerState';
import { toolFamilyOf, toolUse } from '../items/toolTiers';
import type { Market, ModelRate, RateSpot } from './methodRates';
import type { TrainingMethod } from './trainingRouter';
import { attacksPlayer, hostileText } from './aggression';
import { matchStrict } from '../travel/locations';
import { combatLevel } from '../player/xp';
import { supplyPrice } from '../market/itemPrice';
import { marketView } from '../market/quotes';
import { PROCESSING, type ProcessingRegistry } from './processingRates';
import { toolTierAt } from './stages';
import { TILES_PER_SECOND, type Point } from '../travel/travel';

interface Tier { item: string; level: number; wield: number; ticks?: number }
interface Product { name: string; level: number; xp: number; low?: number; high?: number; respawn?: [number, number] }
interface Resource {
  id: string; skill: string; object: string; tool: string; bait?: string; ticks?: number; cascade: boolean; products: Product[];
  byTool?: Record<string, { low: number; high: number }>; lifetime?: number | 'one';
  /** One tree stands at a time (sulliusceps): the mean cuts before it falls and the seconds to the next one. */
  fall?: { cuts: number; walk: [number, number] };
}
interface SkillSpot {
  resource: string; label: string; place: Point & { label: string }; count?: number; members: boolean; bank?: string; why?: string;
  /** One tile with three rocks around it (the wiki's iron triangle): no step between them, each ore dropped while the next is mined. */
  triangle?: boolean;
  /** Rocks respawn in half the time (the members' Mining Guild). */
  halvedRespawn?: boolean;
  /** The skill level the place needs (a guild). */
  level?: number;
  /** The quests that open the place and its bank. */
  quests?: string[];
  /** A spot under the ground: its way in (a dungeon entrance of the place data), then the spot. */
  waypoints?: (Point & { label?: string })[]; /** The real steps from the way in to the bank. */ walk?: number;
  /** The boat on the way to the bank, by its id in transport.json. */
  ferry?: string;
  /** Aggressive NPCs standing at the spot (their own wiki spawn lines), with their levels. */
  hostiles?: { npc: string; levels: number[]; count: number }[];
}
/** The gathering registry: data/skilling.json in the app; a test may pass its own (synthetic content never enters the app's data). */
export interface SkillingRegistry { tools: Record<string, { skill: string; tiers: Tier[] }>; resources: Resource[]; spots: SkillSpot[]; methods: Record<string, string[]> }

export const SKILLING = skillingJson as unknown as SkillingRegistry;

const TICK = 0.6;
const BAG = 28;
/** Walking to the next tree once one falls, seconds: the fast and the slow end. */
const TREE_MOVE: [number, number] = [2.4, 6];
/** Stepping to the next rock of a spot, seconds. */
const ROCK_MOVE: [number, number] = [0.6, 1.8];
/** A fishing spot moves after 250 to 530 ticks (OSRS Wiki, "Fishing spot"); following it costs a few seconds. */
const SPOT_LIFE: [number, number] = [530 * TICK, 250 * TICK];
const SPOT_MOVE: [number, number] = [3, 8];
/** Dropping one item of a full bag, seconds. */
const DROP: [number, number] = [0.3, 0.6];
/** The margin at the slow end: misclicks, other players on the same tree or rock, attention elsewhere. */
const MARGIN = 0.1;

/**
 * The tool tier the rate is for: the best usable tier the player is seen to have (bag, worn or bank). With none seen and the bank checked, the cheapest
 * tier (what preparation would get); while a usable tier may still be in an unread bank, null - the tool is unknown, and so is the rate (a Bronze axe
 * guessed for a player who owns a Rune axe would send a level 90 to the oaks). A tool that does not change the rate (a fishing net) is not looked up.
 */
function toolFor(r: Resource, level: number, state: PlayerState, reg: SkillingRegistry): { tier: Tier | null; name: string; owned: boolean; wielded: boolean } | null {
  const family = reg.tools[r.tool];
  if (!family) return { tier: null, name: r.tool, owned: heldExact(state, r.tool).presence === 'PRESENT', wielded: false };
  const usable = family.tiers.filter((t) => level >= t.level && !(toolUse(t.item)?.members && state.mode !== 'members') && (!r.byTool || r.byTool[t.item]));
  if (!usable.length) return null;
  const seen = usable.map((t) => heldExact(state, t.item).presence);
  const best = seen.lastIndexOf('PRESENT');
  // A held tier without rates (crystal, infernal, 3rd age, gilded) rates as the best modelled tier its level allows, a lower
  // bound: never a Bronze replacement, and the tree the plan bought it for keeps its rate.
  const proxy = (toolFamilyOf(r.tool) ?? []).reduce((top, name) => {
    const use = toolUse(name);
    if (!use || level < use.level || (use.members && state.mode !== 'members') || heldExact(state, name).presence !== 'PRESENT'
      || family.tiers.some(t => t.item.toLowerCase() === name.toLowerCase())) return top;
    const i = usable.reduce((k, t, j) => (t.level <= use.level ? j : k), -1);
    return i > top.i ? { i, name } : top;
  }, { i: -1, name: '' });
  if (proxy.i > best) return { tier: usable[proxy.i], name: proxy.name, owned: true, wielded: heldExact(state, proxy.name).equipped > 0 };
  if (best < 0 && seen.includes('UNKNOWN')) return null;
  // Nothing held: rate and buy the tier the plan buys at this level (toolTierAt, as the stages show), not the lowest usable one.
  const planned = best < 0 ? toolTierAt(toolUse(usable[0].item)?.skill ?? '', level, state.mode) : null;
  const tier = best >= 0 ? usable[best] : usable.find((t) => t.item === planned) ?? usable[0];
  return { tier, name: tier.item, owned: best >= 0, wielded: heldExact(state, tier.item).equipped > 0 };
}

interface SpotRate { rate: ModelRate; score: number; danger?: string }

/** Scores this close are a tie: the model cannot tell such spots apart. */
const TIE = 0.02;
/**
 * Whether spot a beats spot b: a spot whose NPCs would attack this player loses to any spot where none do (when every spot has them, the best is kept
 * and says so); then the better score; in a tie the spot nearer the method's own place (the guide's), so the advice does not hop between equal spots.
 */
function better(a: SpotRate, b: SpotRate, home: Point | null): boolean {
  if (Boolean(a.danger) !== Boolean(b.danger)) return !a.danger;
  if (Math.abs(a.score - b.score) > TIE * Math.min(a.score, b.score)) return a.score < b.score;
  const far = (x: SpotRate) => (home && x.rate.spot ? Math.max(Math.abs(x.rate.spot.place.x - home.x), Math.abs(x.rate.spot.place.y - home.y)) : 0);
  return far(a) < far(b);
}

type ToolUse = { tier: Tier | null; name: string; wielded: boolean };

/**
 * The chance of each product a roll and the seconds per item at the spot (the fast and the slow end): the rolls, moving on, and waiting when the spot's
 * rocks or trees are all used. Banking and dropping are not in it. null when no roll can succeed or the roll length is not known.
 */
function paceAt(r: Resource, spot: SkillSpot, level: number, tool: ToolUse): { chances: number[]; any: number; atSpot: (i: 0 | 1) => number } | null {
  const lines = r.products.map((p) => {
    const c = r.byTool && tool.tier ? r.byTool[tool.tier.item] : { low: p.low ?? 0, high: p.high ?? 0 };
    return { low: c.low, high: c.high, level: p.level };
  });
  const chances = r.cascade ? cascade(lines, level) : lines.map((l) => (level >= l.level ? skillChance(l.low, l.high, level) : 0));
  const any = chances.reduce((a, p) => a + p, 0);
  if (any <= 0) return null;
  const ticks = r.ticks ?? tool.tier?.ticks;
  if (!ticks) return null;
  const roll = ticks * TICK;
  const gather = roll / any;
  const respawn = r.products[0].respawn ? (r.products[0].respawn[0] + r.products[0].respawn[1]) / 2 : 0;
  const atSpot = (i: 0 | 1): number => {
    if (r.skill === 'woodcutting') {
      if (r.fall) return gather + r.fall.walk[i] / r.fall.cuts;
      if (r.lifetime === 'one' || r.lifetime === undefined) {
        const cap = spot.count ? (gather + respawn) / spot.count : 0;
        return Math.max(gather + TREE_MOVE[i], cap);
      }
      const life = r.lifetime * TICK;
      const perTree = life / gather + 1;
      const cap = spot.count ? (life + gather + respawn) / (spot.count * perTree) : 0;
      return Math.max(gather + TREE_MOVE[i] / perTree, cap);
    }
    if (r.skill === 'mining') {
      const move = spot.triangle ? 0 : ROCK_MOVE[i];
      const rocks = spot.triangle ? 3 : spot.count;
      const cap = rocks ? ((spot.halvedRespawn ? respawn / 2 : respawn) + gather + move) / rocks : 0;
      return Math.max(gather + move, cap);
    }
    return gather + (SPOT_MOVE[i] * gather) / SPOT_LIFE[i];
  };
  return { chances, any, atSpot };
}

function spotRate(r: Resource, spot: SkillSpot, level: number, state: PlayerState, market: Market, coinRate: number | null, reg: SkillingRegistry, forced?: ToolUse, drop?: boolean): SpotRate | null {
  const tool = forced ?? toolFor(r, level, state, reg);
  if (!tool) return null;
  const pace = paceAt(r, spot, level, tool);
  if (!pace) return null;
  const { chances, any, atSpot } = pace;
  const xpEach = r.products.reduce((a, p, i) => a + chances[i] * p.xp, 0) / any;
  const values = r.products.map((p) => dropValue(p.name, market.prices, market.restriction) ?? 0);
  const valueEach = r.products.reduce((a, _p, i) => a + chances[i] * values[i], 0) / any;
  const trip = spot.bank ? bankTrip(spot) : null, fare = trip?.fare ?? 0;
  // The coins for a boat fill a slot, and each banked item pays its share of the fare.
  const slots = BAG - (tool.wielded ? 0 : 1) - (r.bait ? 1 : 0) - (fare ? 1 : 0), fareEach = fare / slots;
  const bankPer = (i: 0 | 1) => (trip ? (trip.minutes[i] * 60) / slots : Infinity);
  const mid = (f: (i: 0 | 1) => number) => (f(0) + f(1)) / 2;
  const dropAt = (i: 0 | 1) => (spot.triangle ? 0 : DROP[i]);
  // F2P never trains at a loss (owner, 2026-11-23): bait thrown away with a dropped catch is a loss the banked catch pays back.
  const baitEach = r.bait && market.prices ? supplyPrice(r.bait, market.prices, state.mode) : null;
  const repays = state.mode === 'f2p' && baitEach !== null && baitEach > 0 && valueEach - fareEach >= baitEach;
  const banks = !drop && trip !== null && (repays || bankingPays(valueEach - fareEach, mid(bankPer) - mid(dropAt), coinRate));
  const perItem = (i: 0 | 1) => atSpot(i) + (banks ? bankPer(i) : dropAt(i));
  const perHour = (i: 0 | 1) => 3600 / perItem(i);
  const xph: [number, number] = [(xpEach * perHour(1)) / (1 + MARGIN), xpEach * perHour(0)];
  const items = mid(perHour);
  const baitPrice = r.bait ? supplyPrice(r.bait, market.prices, state.mode) : null;
  const lootPerHour = banks ? (valueEach - fareEach) * items : 0;
  const main = r.products.find((_p, i) => chances[i] > 0)!;
  const where: RateSpot = {
    label: spot.label, place: spot.place, how: banks ? 'bank' : 'drop', ...(banks && trip ? bankOf(trip) : {}), ...(spot.waypoints ? { waypoints: spot.waypoints } : {}),
  };
  const rate: ModelRate = {
    xph, costPerHour: r.bait ? (baitPrice === null ? null : items * baitPrice) : 0, basis: tool.name, selectedTool: tool.name,
    ...(r.bait ? { costName: r.bait === 'Feather' ? 'feathers' : r.bait.toLowerCase() } : {}),
    ...(lootPerHour > 0 ? { lootPerHour, loot: main.name } : {}), spot: where,
    ...(r.bait && r.products.some((p) => dropValue(p.name, market.prices, market.restriction) === null) ? { coinsUnknown: true as const } : {}),
  };
  // The time per XP, the coins banked counted as the time cows would take to earn them (lootValue.coinsPerMinute).
  // Coins net of the bait used up; an unknown bait price leaves coins out of the score rather than taking the bait as free.
  // Ranked at market prices (marketView): the planning margin stays in the shown coins only.
  const ref = market.prices && marketView(market.prices);
  const refBait = r.bait ? supplyPrice(r.bait, ref, state.mode) : 0;
  const refEach = r.products.reduce((a, p, i) => a + chances[i] * (dropValue(p.name, ref, market.restriction) ?? 0), 0) / any;
  const marketNet = refBait === null ? null : (banks ? (refEach - fareEach) * items : 0) - (r.bait ? items * refBait : 0);
  if (marketNet !== null) rate.marketNetPerHour = marketNet;
  const saved = marketNet === null ? 0 : coinTimeShare(marketNet, coinRate);
  const combat = combatLevel(Object.fromEntries(Object.keys(state.levels).map((k) => [k, levelOf(state, k)])) as never);
  const threat = spot.hostiles?.map((h) => ({ npc: h.npc, level: Math.max(...h.levels) })).find((h) => attacksPlayer(h.level, combat));
  return { rate, score: (1 - saved) / ((xph[0] + xph[1]) / 2), ...(threat ? { danger: hostileText(threat.npc, threat.level) } : {}) };
}

const opened = (spot: SkillSpot, state: PlayerState) => (spot.quests ?? []).every((q) => questOf(state, q) === 'DONE');

type Trip = NonNullable<ReturnType<typeof bankTrip>>;
const pointOf = ({ x, y, plane }: Point): Point => ({ x, y, plane });
const bankOf = ({ bank, via }: Trip): Pick<RateSpot, 'bank' | 'bankAt' | 'bankVia'> => ({ bank: bank.label, bankAt: pointOf(bank), ...(via ? { bankVia: { ...pointOf(via), label: via.label } } : {}) });

/** The rate of a gathering method for this player, at the best of its spots, or null: not a gathering method, or the level is not known. */
export function gatherRate(m: TrainingMethod, skill: string, state: PlayerState, market: Market = {}, reg: SkillingRegistry = SKILLING): ModelRate | null {
  const ids = reg.methods[m.id];
  if (!ids || m.kind !== 'method' || !m.skills.includes(skill) || (m.members && state.mode !== 'members')) return null;
  const level = levelOf(state, skill);
  if (level === undefined) return null;
  const coinRate = coinsPerMinute(market.prices, state.mode);
  const home = m.place ? matchStrict(m.place) : null;
  let best: { s: SpotRate; r: Resource; spot: SkillSpot } | null = null;
  for (const id of ids) {
    const r = reg.resources.find((x) => x.id === id);
    if (!r || r.skill !== skill) continue;
    for (const spot of reg.spots) {
      if (spot.resource !== id || (spot.members && state.mode !== 'members') || level < (spot.level ?? 0) || !opened(spot, state)) continue;
      const s = spotRate(r, spot, level, state, market, coinRate, reg, undefined, m.drop);
      if (s && (!best || better(s, best.s, home))) best = { s, r, spot };
    }
  }
  if (!best) return null;
  const upgrades = upgradesAt(best.r, best.spot, level, state, market, coinRate, reg);
  return { ...best.s.rate, ...(best.s.danger ? { warning: best.s.danger } : {}), ...(upgrades.length ? { upgrades } : {}) };
}

/**
 * The better tiers of the tool the player could buy, each with its price (supplyPrice: the exchange, else a shop this account may use) and the rate it
 * would give at the same spot: the caller weighs the hours saved against the price. A tier above the one the rate uses, usable at this level and on
 * this account, not owned; an unpriced tier is left out (never offered as free).
 */
function upgradesAt(r: Resource, spot: SkillSpot, level: number, state: PlayerState, market: Market, coinRate: number | null, reg: SkillingRegistry): NonNullable<ModelRate['upgrades']> {
  const family = reg.tools[r.tool];
  const now = toolFor(r, level, state, reg);
  if (!family || !now?.tier) return [];
  const from = family.tiers.findIndex((t) => t.item === now.tier!.item);
  return family.tiers.slice(from + 1).flatMap((tier) => {
    if (level < tier.level || (toolUse(tier.item)?.members && state.mode !== 'members') || (r.byTool && !r.byTool[tier.item])) return [];
    if (heldExact(state, tier.item).presence === 'PRESENT') return [];
    const price = supplyPrice(tier.item, market.prices, state.mode);
    if (price === null) return [];
    // A purchase prepares a carried tool; it does not observe or require a weapon-slot change.
    const s = spotRate(r, spot, level, state, market, coinRate, reg, { tier, name: tier.item, wielded: false });
    return s ? [{ tool: tier.item, price, xph: s.rate.xph, costPerHour: s.rate.costPerHour }] : [];
  });
}

/**
 * A Wiki rate of a mine without a model (Motherlode Mine, Volcanic Mine) assumes the best pickaxe of the level.
 * The player's own rolls less often: at 66 a Bronze pickaxe was promised the Dragon pickaxe's 45,000 XP an hour.
 */
export function withOwnPickaxe(m: TrainingMethod, skill: string, state: PlayerState, market: Market, reg: SkillingRegistry = SKILLING): TrainingMethod {
  const level = levelOf(state, skill), tiers = reg.tools.pickaxe?.tiers ?? [];
  if (skill !== 'mining' || !m.xph || m.upgrades || level === undefined || !m.needs.some(n => n.type === 'tool')) return m;
  const best = tiers.find(t => t.item === toolTierAt(skill, level, state.mode)), own = toolFor({ tool: 'pickaxe' } as Resource, level, state, reg);
  if (!best?.ticks || !own?.tier?.ticks) return m;
  const at = (ticks: number, amount: number) => Math.round(amount * Math.min(1, best.ticks! / ticks)), share = own.tier.ticks;
  const upgrades = tiers.flatMap(t => {
    const price = t.ticks && t.ticks < share && t.level <= level && !(toolUse(t.item)?.members && state.mode !== 'members') ? supplyPrice(t.item, market.prices, state.mode) : null;
    return price === null ? [] : [{ tool: t.item, price, xph: [at(t.ticks!, m.xph![0]), at(t.ticks!, m.xph![1])] as [number, number], costPerHour: 0 }];
  });
  return { ...m, xph: [at(share, m.xph[0]), at(share, m.xph[1])], selectedTool: own.name, rateBasis: own.name,
    ...(m.perHour?.makes ? { perHour: { ...m.perHour, makes: m.perHour.makes.map(made => ({ ...made, qty: at(share, made.qty) })) } } : {}),
    ...(upgrades.length ? { upgrades } : {}) };
}

/** A spot further than this from the place another engine names is not that place's spot, tiles. */
const SAME_PLACE = 30;

/**
 * The pace of one product at the registry spot of the place another engine names (the money methods: "Chop yew logs" at the Edgeville yews), for this
 * player's level and the tool that engine plans to use (null: the tool the training advice would use), so the Money and Skills pages time the same work
 * the same way. Seconds per unit of the product at the spot, without banking (the caller has its own trips). null when the registry has no spot of that
 * product there, the account may not use it, its count is unknown for a resource that runs out, the level is not known or too low, or the tool is unknown.
 */
export function gatherPace(product: string, near: Point & { plane?: number }, state: PlayerState, toolName: string | null = null, reg: SkillingRegistry = SKILLING):
  { seconds: { fast: number; typical: number; slow: number }; tool: string; spot: string } | null {
  const key = product.toLowerCase();
  let found: { r: Resource; spot: SkillSpot; far: number } | null = null;
  for (const r of reg.resources) {
    if (!r.products.some((p) => p.name.toLowerCase() === key)) continue;
    for (const spot of reg.spots) {
      // A method in a cave names the spot or its way in.
      const ends = [spot.place, spot.waypoints?.[0] ?? spot.place];
      if (spot.resource !== r.id || (spot.members && state.mode !== 'members') || !opened(spot, state) || !ends.some((p) => (p.plane ?? 0) === (near.plane ?? 0))) continue;
      const far = Math.min(...ends.map((p) => Math.max(Math.abs(p.x - near.x), Math.abs(p.y - near.y))));
      if (far <= SAME_PLACE && (!found || far < found.far)) found = { r, spot, far };
    }
  }
  if (!found) return null;
  const { r, spot } = found;
  // A resource that runs out (a tree falls, a rock empties) is capped by how many the spot has; a spot without a count would be timed as endless.
  if (r.products[0].respawn && !spot.count) return null;
  const level = levelOf(state, r.skill);
  if (level === undefined || level < (spot.level ?? 0)) return null;
  const family = reg.tools[r.tool];
  const named = family && toolName ? family.tiers.find((t) => t.item.toLowerCase() === toolName.toLowerCase() && level >= t.level && !(toolUse(t.item)?.members && state.mode !== 'members')) : undefined;
  // An evaluator explicitly planned this tool: do not substitute another tool or use an unavailable tier.
  if (family && toolName && !named) return null;
  const tool = named ? { tier: named, name: named.item, wielded: heldExact(state, named.item).equipped > 0 } : toolFor(r, level, state, reg);
  if (!tool) return null;
  const pace = paceAt(r, spot, level, tool);
  const share = pace ? pace.chances[r.products.findIndex((p) => p.name.toLowerCase() === key)] / pace.any : 0;
  if (!pace || share <= 0) return null;
  const fast = pace.atSpot(0) / share;
  const slow = (pace.atSpot(1) * (1 + MARGIN)) / share;
  return { seconds: { fast, typical: (fast + slow) / 2, slow }, tool: tool.name, spot: spot.label };
}

/** A station this close to a gathering spot is used without leaving it (the fire beside the Barbarian Village fishing spots), tiles. */
const ALONG_REACH = 15;

/** Gathering and processing the same catches at once: the XP of both skills an hour, the spot, the station beside it and what is done with the result. */
export interface AlongRate {
  /** XP an hour in the gathering skill and in the processing skill, from the same catches: the slow and the fast end. */
  gather: [number, number];
  process: [number, number];
  spot: RateSpot;
  station: Point & { label: string };
  /** The products made there ("Trout", "Salmon"). */
  products: string[];
}

/**
 * The gathering method with each catch processed at a station beside its spot (fish cooked on the fire by the fishing spots), when the processing
 * registry has a recipe of that skill for a product and a station of its kind within ALONG_REACH tiles: per catch the gathering time, the recipe's
 * ticks, the walk to the station once a bag, and the bank trip or the drop of the result (the shared keep rule, at the processed product's value; a
 * failed one is worth nothing). null when there is no such station, or a level is not known.
 */
export function alongRate(m: TrainingMethod, gatherSkill: string, processSkill: string, state: PlayerState, market: Market = {},
  reg: SkillingRegistry = SKILLING, preg: ProcessingRegistry = PROCESSING): AlongRate | null {
  const ids = reg.methods[m.id];
  if (!ids || m.kind !== 'method' || !m.skills.includes(gatherSkill)) return null;
  const level = levelOf(state, gatherSkill);
  const plevel = levelOf(state, processSkill);
  if (level === undefined || plevel === undefined) return null;
  const coinRate = coinsPerMinute(market.prices, state.mode);
  const usable = <T extends { members?: boolean }>(x: T) => !(x.members && state.mode !== 'members');
  let best: AlongRate | null = null;
  for (const id of ids) {
    const r = reg.resources.find((x) => x.id === id);
    if (!r || r.skill !== gatherSkill) continue;
    const recipes = r.products.map((p) => preg.recipes.find((x) => x.skill === processSkill && x.facility && x.output && usable(x) && plevel >= x.level
      && x.inputs.length === 1 && x.inputs[0].qty === 1 && x.inputs[0].name === p.name) ?? null);
    if (!recipes.some(Boolean)) continue;
    const kinds = new Set(recipes.flatMap((x) => (x ? [x.facility] : [])));
    for (const spot of reg.spots) {
      if (spot.resource !== id || !usable(spot) || level < (spot.level ?? 0) || !opened(spot, state)) continue;
      const near = preg.stations.filter((s) => kinds.has(s.kind) && usable(s) && s.place.plane === spot.place.plane)
        .map((s) => ({ s, far: Math.max(Math.abs(s.place.x - spot.place.x), Math.abs(s.place.y - spot.place.y)) }))
        .filter((x) => x.far <= ALONG_REACH).sort((a, b) => a.far - b.far)[0];
      const tool = near ? toolFor(r, level, state, reg) : null;
      const pace = tool ? paceAt(r, spot, level, tool) : null;
      if (!near || !tool || !pace) continue;
      const share = pace.chances.map((c) => c / pace.any);
      const success = recipes.map((x) => (!x ? 0 : x.success ? skillChance(x.success.low, x.success.high, plevel) : x.chance ?? 1));
      const sum = (f: (k: number) => number) => r.products.reduce((a, _p, k) => a + share[k] * f(k), 0);
      const gatherXp = sum((k) => r.products[k].xp);
      const processXp = sum((k) => (recipes[k] ? success[k] * recipes[k]!.xp : 0));
      const work = sum((k) => (recipes[k] ? recipes[k]!.ticks * TICK : 0));
      const valueEach = sum((k) => (recipes[k] ? success[k] * (dropValue(recipes[k]!.output!.name, market.prices, market.restriction) ?? 0)
        : dropValue(r.products[k].name, market.prices, market.restriction) ?? 0));
      const trip = spot.bank ? bankTrip(spot) : null, fare = trip?.fare ?? 0;
      const slots = BAG - (tool.wielded ? 0 : 1) - (r.bait ? 1 : 0) - (fare ? 1 : 0);
      const walk = (2 * near.far) / TILES_PER_SECOND / slots;
      const bankPer = (i: 0 | 1) => (trip ? (trip.minutes[i] * 60) / slots : Infinity);
      const banks = trip !== null && bankingPays(valueEach - fare / slots, (bankPer(0) + bankPer(1)) / 2 - (DROP[0] + DROP[1]) / 2, coinRate);
      const perItem = (i: 0 | 1) => pace.atSpot(i) + work + walk + (banks ? bankPer(i) : DROP[i]);
      const rate = (xp: number): [number, number] => [(xp * 3600) / perItem(1) / (1 + MARGIN), (xp * 3600) / perItem(0)];
      const option: AlongRate = {
        gather: rate(gatherXp), process: rate(processXp),
        spot: { label: spot.label, place: spot.place, how: banks ? 'bank' : 'drop', ...(banks && trip ? bankOf(trip) : {}), ...(spot.waypoints ? { waypoints: spot.waypoints } : {}) },
        station: near.s.place, products: recipes.flatMap((x) => (x?.output ? [x.output.name] : [])),
      };
      if (!best || option.gather[0] + option.gather[1] > best.gather[0] + best.gather[1]) best = option;
    }
  }
  return best;
}
