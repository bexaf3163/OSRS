import { nameKey } from '../items/itemKey';
// "What to train with": shared selection by level, goal, mode, stock, equipment, budget and preference.
// It returns the current method and phased path; catalogue entries live in src/data/trainingMethods.json.
//
// The rules everything rests on:
//  — only what is open is chosen: the level fits, the mode (F2P/Members) fits, the quest is done. What is missing
//    in items is named ("a pickaxe is needed", "feathers are needed"), but the method stays — it is preparation, not a ban;
//  — "unknown" is not "no": an item that cannot be checked does not remove a method from the choice;
//  — measured, modelled and reference rates are distinct; estimates are not promises.
//    Supported action-XP and remaining-work calculations use the shared models, not a second UI formula.

import type { GameMode, MapLocation, Progress, Step, TrainingGoal } from '../../types';
import { questFactsJson, trainingMethodsJson as methodsJson, toolProgressionJson, gearJson, wornGearJson, styleGearJson, transportJson, trainersJson, spellsJson, processingJson, skillingJson, slayerJson } from '../../data';
import { ACCESS_RULE_QUESTS, ACCESS_RULE_SKILLS } from '../market/shopAccess';
import { withPlannedKit } from './stages';
import { reasonFor } from './trainingText';
import { atExchange, purchaseTripHours, toolUpgrade, upgradeXp, type ToolUpgrade } from './toolUpgrade';
import { toolFamilyOf, toolUse } from '../items/toolTiers';
import { doseNames } from '../items/doseKind';
import { SKILLING, withOwnPickaxe } from './skillingRates';
import { evaluate, itemRequirement, type ReqState, type Requirement } from '../player/requirements';
import { coinsOf, heldExact, heldOf, levelOf, questOf, type PlayerState } from '../player/playerState';
import { isClosed } from '../quests/next-step';
import { xpForLevel } from '../player/xp';
import { atLevel, withSideLevels } from './levelCopies';
import { otherRanged, rangedNeeds, RANGED_WATCH, withArrow } from '../combat/rangedLoadout';
import { endlessFoe } from '../combat/combatEstimate';
import { forecastEquipment, withEarned } from './forecastState';
import { SPELLS, STAFFS, isCombatSpell, strikeRecipe, superheatNeeds } from '../combat/magicPlan';
import { STYLE_GEAR } from '../combat/styleGear';
import { heldProducts, PROCESSING } from './processingRates';
import { canWear, gearData, gearPieceByName, levelsOf, meleeValue, ownedExtras, shootsOnly, trainsWith, type Levels } from '../combat/gearAdvisor';
import { gearByName, isTaskHead } from '../items/gearRegistry';
import { meleeUnlocks, plannedMeleeKit, withTaskHead } from './meleeKit';
import { EARN_CAP, pickKit } from '../combat/kitPick';
import { methodRate, rateKeyOf, scopedMemo, scopedRateKeyOf, TIERS, type ItemScope, type RateSpot, type ModelRate, type Market } from './methodRates';
import { combatUpgrades, meleeUnsafe, needsRate, PRAYER_POTION, rangedGoalNeeds } from '../combat/combatRates';
import type { PriceView } from '../market/quotes';
import { coinsPerMinute, coinTimeShare } from '../market/lootValue';
import type { TradeRestriction } from '../market/tradeRestriction';
import { requirementCost } from '../market/needPrice';
import { allocateMaterialStock } from '../player/materialStock';
import { actionsForQuantity, quantityForActions } from '../items/consumption';
import type { HeldUnits } from '../player/heldUnits';
import { processingGoalNeeds } from './processingGoal';
import { mergeGoalNeeds } from '../items/consumption';
import { isReusable } from '../items/reusable';
import { heldFood } from '../player/foodStock';
import { FOODS } from '../../data/threats';
import { fasterBehindQuests, GOALS, goalOf, losesTo, netCoinsPerHour, opensLater, practicalRate, rateLow, stays, withHourlyCoins, withinGoalPace } from './trainingGoal';
export type Effort = 'afk' | 'low' | 'medium' | 'high';
export type MethodCost = 'free' | 'profit' | 'cost';
export type Risk = 'none' | 'low' | 'high';

export type MethodNeed =
  | { type: 'item'; name: string; count?: number; anyOf?: string[]; equip?: boolean; refill?: number;
    /** Not needed to start: the fight model found no fight that brings you to the eating point; food only saves resting time. */
    optional?: boolean }
  /** Any axe / pickaxe of at least the suitable tier — taken from toolProgression.json. */
  | { type: 'tool'; skill: 'woodcutting' | 'mining' }
  | { type: 'quest'; quest: string }
  | { type: 'skill'; skill: string; min: number };

export interface TrainingMethod {
  id: string;
  /** The skills the method trains (combat — all three). */
  skills: string[];
  from: number;
  /** Suggested training bracket; unlike from, this does not invent a game unlock requirement. */
  suggestedFrom?: number;
  /** Starter-only recommendation ends at to; older efficient methods otherwise remain valid. */
  introductory?: boolean;
  /** Up to which level (exclusive) the method is the best; null — to the end. */
  to: number | null;
  name: string;
  members: boolean;
  /** The skill this copy was rated for (personalize): its kit needs a weapon that trains it. */
  trained?: string;
  needs: MethodNeed[];
  kit?: 'f2p-bow' | 'superheat-iron' | 'strike-spell';
  /** The Slayer master's method whose tasks this one kills with a bow, for Ranged and Slayer XP together. */
  task?: string;
  /** See ModelRate.sideShare. */
  sideShare?: number;
  /** Visible manual alternative; never an automatic default until this setup is modelled/verified. */
  manualSetup?: string;
  /** XP per hour per the wiki: [from, to] — a guide; for a combat method the model's figure for this player when it has one (rateSource). */
  xph: [number, number] | null;
  /** model - xph is the model's for this player's levels and gear (methodRates.ts: the combat or the gathering engine), not the wiki's guide. */
  rateSource?: 'model';
  /** Physical tool/recipe/loadout used by the rate, for useful progression milestones. */
  rateBasis?: string; makes?: string;
  selectedTool?: string;
  /** The arrows the model fires here when the kit's would lose coins (ModelRate.ammo); the kit's needs carry them instead. */
  ammo?: string;
  /** What an activity no rate model covers uses and makes in an hour at its Wiki rate, priced at the exchange (trainingGoal withHourlyCoins). */
  perHour?: { coins?: number; makes?: { name: string; qty: number }[]; uses?: { name: string; qty: number }[] };
  /** Initial processing batch; subsequent replenishment is not guaranteed. */
  batchActions?: number;
  /** See ModelRate.walletCapped. */
  walletCapped?: true;
  /** A method the owner allows at a loss (Scurrius, owner 2026-12-20): the plus-or-zero rule does not set it aside. */
  paid?: true;
  consumables?: ModelRate['consumables'];
  /** The spot the gathering engine picked among the method's candidates, and whether a full bag is banked or dropped there. */
  spot?: RateSpot;
  /** One safety line from the model: aggressive NPCs at the picked spot. */
  rateWarning?: string;
  /** What the model's cost is spent on: "feathers"; absent - arrows, or runes for Magic. */
  costName?: string;
  /** Coins an hour the model's method uses up (arrows, runes) at exchange prices; null - not known. */
  costPerHour?: number | null;
  /** Coins an hour the model's method banks from its drop when that pays for its time, and the drop. */
  lootPerHour?: number;
  /** Power training: catches are dropped, never banked, so the rate and the spot are the drop ones ("Iron, dropping the ore"). */
  drop?: boolean;
  /** Coins an hour at market prices, without the planning margin: what methods are ranked by. */
  marketNetPerHour?: number;
  /** The same with every material bought (methodRates.ts). */ refillNetPerHour?: number;
  coinsUnknown?: true;
  lootName?: string; drops?: string[];
  /** Better tools the player could buy, priced, with the rate each would give (the gathering engine). */
  upgrades?: ModelRate['upgrades'];
  /** XP per single action — the game's exact value. */
  xpa: number | null;
  /** The word forms "log|logs" for "how many more". */
  act: string | null;
  effort: Effort;
  cost: MethodCost;
  risk: Risk;
  where: string;
  /** The key of the place in the place dictionary (majorLocations.json); `at` is the exact tile where that is a town: the in-game arrow. None: words only. */
  place?: string; at?: MapLocation;
  /** Verified in-game scenery names for this method only; no future-resource highlights. */
  objectNames?: string[]; npcNames?: string[];
  /** What to click that is no foe (a fishing spot, a rooftop gap): the game outlines it, and no fight is planned. */
  clicks?: { npcs?: string[]; objects?: string[] };
  note?: string; url: string;
  /** A quest with a one-time XP reward: it does not become the "best method", it is shown separately. */
  kind: 'method' | 'quest';
  xpTotal: number | null;
  /** Existing full quest guide for this declared one-time checkpoint reward. */
  questGuide?: { name: string; stepId: string };
}

interface Raw {
  id: string; skill: string | string[]; from: number; suggestedFrom?: number; introductory?: boolean; to: number | null; name: string; members: boolean;
  needs?: MethodNeed[]; kit?: TrainingMethod['kit']; task?: string; manualSetup?: string; xph?: [number, number]; xpa?: number; act?: string; effort: Effort; cost: MethodCost; risk: Risk;
  where: string; place?: string; at?: MapLocation; objectNames?: string[]; npcNames?: string[]; clicks?: TrainingMethod['clicks']; note?: string; url: string; kind?: 'method' | 'quest'; xpTotal?: number; questGuide?: TrainingMethod['questGuide'];
  drop?: boolean; perHour?: TrainingMethod['perHour'];
}
// The weapon's own level: Strength was trained with Hallowfell (75 Attack) at 65 Attack.
const wieldNeeds = ({ needs = [] }: Raw): MethodNeed[] => needs.flatMap((n) => (n.type !== 'item' || !n.equip || n.anyOf ? [] : Object.entries(gearPieceByName(n.name)?.req ?? {}).flatMap(([skill, min]) =>
  (typeof min === 'number' && !needs.some((o) => o.type === 'skill' && o.skill === skill && o.min >= min) ? [{ type: 'skill' as const, skill, min }] : []))));
export const trainingMethods: TrainingMethod[] = (methodsJson as unknown as { methods: Raw[] }).methods.map((m) => ({
  id: m.id,
  skills: Array.isArray(m.skill) ? m.skill : [m.skill],
  from: m.from, to: m.to ?? null, name: m.name, members: m.members,
  needs: [...m.needs ?? [], ...wieldNeeds(m)], xph: m.xph ?? null, xpa: m.xpa ?? null, act: m.act ?? null,
  effort: m.effort, cost: m.cost, risk: m.risk, where: m.where, ...(m.drop ? { drop: true } : {}), ...(m.place ? { place: m.place } : {}), ...(m.at ? { at: m.at } : {}), ...(m.note ? { note: m.note } : {}), url: m.url,
  kind: m.kind ?? 'method', xpTotal: m.xpTotal ?? null,
  ...(m.questGuide ? { questGuide: m.questGuide } : {}),
  ...(m.objectNames ? { objectNames: m.objectNames } : {}),
  ...(m.npcNames ? { npcNames: m.npcNames } : {}), ...(m.clicks ? { clicks: m.clicks } : {}),
  ...(m.introductory ? { introductory: true } : {}),
  ...(m.perHour ? { perHour: m.perHour } : {}),
  ...(m.suggestedFrom !== undefined ? { suggestedFrom: m.suggestedFrom } : {}),
  ...(m.kit ? { kit: m.kit } : {}), ...(m.task ? { task: m.task } : {}),
  ...(m.manualSetup ? { manualSetup: m.manualSetup } : {}),
}));

interface Tier { tier: string; levelReq: number }
const tools = toolProgressionJson as unknown as Record<'woodcutting' | 'mining', Tier[]>;

// ---------------------------------------------------------------------------
// The method's requirements

export interface NeedStatus {
  kind: MethodNeed['type'];
  label: string;
  state: ReqState;
  detail: string;
}

/** The same declarative requirement drives readiness and the optional-purchase kit reserve. */
function methodRequirement(n: MethodNeed, state: PlayerState): Requirement {
  if (n.type === 'skill' || n.type === 'quest') return n;
  if (n.type === 'tool') {
    const lv = levelOf(state, n.skill);
    return { type: 'alternative', requiredCount: 1, alternatives: tools[n.skill].filter((t) => lv === undefined || t.levelReq <= lv).map((t) => ({ name: t.tier })) };
  }
  return itemRequirement(n);
}

function needStatus(n: MethodNeed, state: PlayerState, allocated?: HeldUnits): NeedStatus {
  const requirement: Requirement = allocated && n.type === 'item'
    ? { type: 'item', name: n.name, count: n.count ?? 1 } : methodRequirement(n, state);
  const r = evaluate(requirement, state, allocated);
  const label = n.type === 'skill' ? `${n.skill.charAt(0).toUpperCase()}${n.skill.slice(1)} ${n.min}`
    : n.type === 'quest' ? n.quest
    : n.type === 'tool' ? n.skill === 'woodcutting' ? 'Axe' : 'Pickaxe'
    : `${n.name}${(n.count ?? 1) > 1 ? ` ×${n.count}` : ''}`;
  return { kind: n.type, label, state: r.state, detail: r.detail };
}

export type MethodStatus = 'READY' | 'PREP' | 'LOCKED';

export interface MethodView {
  method: TrainingMethod;
  status: MethodStatus;
  /** One phrase for this player (rate, coins, what to get first): set by adviseTraining for every method it shows, one formatter for all. */
  reason?: string;
  /** What is missing (items, a tool) or what closes the method (a quest, a skill level). */
  missing: NeedStatus[];
  /** What cannot be checked: not "no" but "I don't know". */
  unchecked: NeedStatus[];
  /** Confirmed missing next-trip kit cost above known available coins; unknown stock/prices never imply a deficit. */
  fundingShortfall?: number;
  /** A profit method whose prices are unknown: it waits behind ordinary methods, as a manual setup does. */
  unpriced?: boolean;
  /** Current kit is covered or its missing purchases are confirmed affordable. Unknown prices/cash are not funding. */
  fundingReady?: boolean;
  /** With no cash, an unpriced processing batch needs verification before replacing usable supplies. */
  needsFundingCheck?: boolean;
}

// The path re-views the same methods for every level copy of one state; the view reads only what rateKeyOf keys, plus the connection.
const viewCache = new WeakMap<TrainingMethod, Map<string, MethodView>>();
export function viewMethod(m: TrainingMethod, state: PlayerState, prices?: PriceView | null, restriction?: Market['restriction']): MethodView {
  const cache = viewCache.get(m) ?? new Map<string, MethodView>();
  if (!viewCache.has(m)) viewCache.set(m, cache);
  const key = `${rateKeyOf(state)}|${state.connected ? 1 : 0}|${priceKeyOf(prices)}|${restriction ?? '-'}`;
  let out = cache.get(key);
  if (!out) {
    if (cache.size > 2000) cache.clear();
    cache.set(key, out = viewFresh(m, state, prices, restriction));
  }
  return out;
}

function viewFresh(m: TrainingMethod, state: PlayerState, prices?: PriceView | null, restriction?: Market['restriction']): MethodView {
  if (m.kit === 'strike-spell' && m.npcNames?.length) m = { ...m, name: `${strikeRecipe(state).spell.name} on ${m.npcNames.join(' / ')}` };
  const declared = methodNeeds(m, state, prices);
  const materials = allocateMaterialStock(state, declared.flatMap((n, index) => n.type === 'item'
    ? [{ key: `method:${index}`, nameEn: n.name, count: n.count ?? 1, anyOf: n.anyOf, equip: n.equip }] : []));
  const needs = declared.map((n, index) => needStatus(n, state, materials.get(`method:${index}`)));
  if (m.manualSetup) needs.push({ kind: 'item', label: m.manualSetup, state: 'UNKNOWN', detail: 'Manual setup has not been verified.' });
  // A profit method (enchanting, alchemy, jewellery) is a profit only when today's prices show it; unpriced, it waits as an alternative.
  const ownStock = m.rateSource === 'model' && declared.every((n, i) => n.type !== 'item' || needs[i].state === 'OK' || needs[i].state === 'BANK');
  const unpriced = m.cost === 'profit' && PROCESSING.methods[m.id] !== undefined && m.costPerHour == null && !ownStock;
  if (unpriced) needs.push({ kind: 'item', label: 'Current exchange prices', state: 'UNKNOWN', detail: 'Its margin is unknown without prices.' });
  const unsafeFoe = meleeUnsafe(m, state);
  if (unsafeFoe) needs.push({ kind: 'skill', label: `More Hitpoints: ${unsafeFoe}`, state: 'MISSING', detail: 'Not safe training at this level.' });
  const other = m.kit === 'f2p-bow' ? otherRanged(state) : undefined;
  if (other) needs.push({ kind: 'item', label: `your ${other}, because the rate counts on a bow`, state: 'UNKNOWN', detail: 'Only bows have a modelled Ranged rate.' });
  const locked = needs.filter((n) => (n.kind === 'quest' || n.kind === 'skill') && n.state === 'MISSING');
  const prep = needs.filter((n) => (n.kind === 'item' || n.kind === 'tool') && (n.state === 'MISSING' || n.state === 'PARTIAL' || n.state === 'BANK'));
  const unchecked = needs.filter((n) => n.state === 'UNKNOWN');
  // A processing loop is funded by selling what it made: its own products held count as coins for its next batch.
  const coins = coinsOf(state).total;
  const cash = coins === null ? null : coins + heldProducts(m.id, state, prices, restriction).reduce((sum, p) => sum + p.value, 0);
  // Reuse the allocated readiness result; unpriced forecasts do not need a second ownership pass.
  const covered = needs.every(n => (n.kind !== 'item' && n.kind !== 'tool') || n.state === 'OK' || n.state === 'BANK');
  const kit = covered ? 0 : cash !== null && prices ? requirementCost(declared.map(n => methodRequirement(n, state)), state, prices) : null;
  const fundingReady = kit === 0 || (kit !== null && cash !== null && kit <= cash);
  const fundingShortfall = cash !== null && kit !== null && kit > cash ? Math.ceil(kit - cash) : 0;
  return { method: m, status: locked.length ? 'LOCKED' : prep.length || m.manualSetup || unpriced ? 'PREP' : 'READY', missing: [...locked, ...prep], unchecked, fundingReady, ...(m.consumables?.length && cash === 0 && kit === null ? { needsFundingCheck: true } : {}), ...(fundingShortfall ? { fundingShortfall } : {}), ...(unpriced ? { unpriced } : {}) };
}

export function methodNeeds(m: TrainingMethod, state: PlayerState, prices?: PriceView | null): MethodNeed[] {
  // A model-resolved recipe also carries its actual batch size and recovery food. Do not replace it with a generic starter kit.
  if (m.rateSource === 'model' && (m.kit === 'strike-spell' || m.kit === 'superheat-iron')) return m.needs;
  if (m.kit === 'strike-spell') return strikeRecipe(state).needs;
  if (m.kit === 'superheat-iron') return superheatNeeds(state);
  if (m.kit === 'f2p-bow' && otherRanged(state)) return m.needs.filter(n => n.type !== 'item' || !RANGED_WATCH.includes(n.name));
  if (m.kit === 'f2p-bow' && m.kind === 'method') return [...m.needs.filter(n => n.type !== 'item' || !RANGED_WATCH.includes(n.name)), ...withArrow(rangedNeeds(state, prices), m.ammo)];
  return m.kind === 'method' && m.skills.some(skill => MELEE_SKILLS.includes(skill) || skill === 'slayer') ? meleeNeeds(m, state, prices) : m.needs;
}

const MELEE_SKILLS = ['attack', 'strength', 'defence'];

// What a skill's training can read: the owned items its methods' needs, recipes, gathering tools and products name (for a fight
// or kit, every gear, food, ammunition, rune and staff), its own, combat and required levels, and the quests any engine checks.
// A gate run with TRAINING_SCOPE_VERIFY=1 proves it.
const MELEE_ITEMS = new Set<string>(), STYLE_ITEMS = new Set<string>();
const collectNames = (o: unknown): void => {
  if (Array.isArray(o)) o.forEach(collectNames);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) {
    if (k === 'name' || k === 'nameEn') { if (typeof v === 'string') STYLE_ITEMS.add(nameKey(v)); } else if (k === 'names' && Array.isArray(v)) v.forEach(n => typeof n === 'string' && STYLE_ITEMS.add(nameKey(n))); else collectNames(v);
  }
};
// Every quest one skill's training can check (its methods' unlocks, gear, spells, stations, transport, trainers, shop and spawn rules;
// a Slayer master's tasks for Slayer alone): a quest outside it never changes a forecast.
const questsRead = (skill: string, all: boolean): Set<string> => {
  const own = methodsFor(skill), out = new Set<string>([...(all ? [nameKey('Prince Ali Rescue'), ...ACCESS_RULE_QUESTS.map(nameKey)] : []),
    ...own.flatMap(m => (m.kind === 'quest' || m.questGuide ? [nameKey(m.questGuide?.name ?? m.name)] : []))]);
  const walk = (o: unknown): void => {
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) {
      if ((k === 'quest' || k === 'quests') && (typeof v === 'string' || Array.isArray(v))) [v].flat().forEach(q => typeof q === 'string' && out.add(nameKey(q)));
      else walk(v);
    }
  };
  [own, skillingJson, ...(all ? [gearJson, wornGearJson, styleGearJson, transportJson, trainersJson, spellsJson, processingJson, skill === 'slayer' || own.some(m => m.task) ? slayerJson : null] : [])].forEach(walk);
  // Slayer XP of bow tasks counts while an open quest needs it (slayerRates.ts openSlayerLevel).
  if (own.some(m => m.task)) questFactsJson.items.forEach(q => { if ('slayer' in q.requirements.skills) out.add(nameKey(q.id)); });
  return out;
};
const KIT_ITEM = / rune$|staff|arrows?$|bolts?$|darts?$|knife$|knives$|javelin|thrownaxe|bow$|bow \(u\)$| ore$|^coal$/;
const itemScopes = new Map<string, ItemScope>();
const COMBAT_STATS = ['attack', 'strength', 'defence', 'hitpoints', 'ranged', 'magic', 'prayer'];
// A style's own fights read these stats exactly, other combat stats by tier (spot danger, worn gear); a skill that does not fight tiers them all, and Defence, Hitpoints, Prayer, Slayer and fighting methods (any style) none.
const FIGHT_STATS: Record<string, string[]> = { attack: ['strength', 'defence', 'hitpoints', 'prayer'], strength: ['attack', 'defence', 'hitpoints', 'prayer'], ranged: ['defence', 'hitpoints'], magic: ['defence', 'hitpoints'] };
/** With `rates`, only what rates and views of the skill's methods read: a forecast needs no shop, transport or trainer rules. */
export function trainingItemScope(skill: string, rates = false): ItemScope {
  const id = rates ? `${skill}:rates` : skill; let scope = itemScopes.get(id); if (scope) return scope;
  if (!STYLE_ITEMS.size) [FOODS, STYLE_GEAR, STAFFS, RANGED_WATCH.map(name => ({ name }))].forEach(collectNames);
  if (!MELEE_ITEMS.size) [...[...gearData.items, ...FOODS].map(x => x.name), ...doseNames(PRAYER_POTION), ...[...gearByName.keys()].filter(isTaskHead)].forEach(n => MELEE_ITEMS.add(nameKey(n)));
  const names = new Set<string>(['coins']);
  const add = (...list: (string | undefined)[]) => list.forEach(n => n && names.add(nameKey(n)));
  let fights = ['attack', 'strength', 'defence', 'hitpoints', 'ranged', 'magic', 'prayer', 'slayer'].includes(skill);
  // Forecasts read a method's own requirement only as reached or not: a Smithing level renewed every Magic forecast for Superheat Item.
  const minimums = new Map<string, number[]>(), reach = (s: string, level: number) => (rates ? minimums.set(s, [...minimums.get(s) ?? [], level]) : exact.add(s));
  const combat = new Set<number>();
  const exact = new Set<string>([skill, ...(rates ? [] : COMBAT_STATS)]); // Combat levels decide danger and worn gear; shop and spawn rules ask for a few skills.
  for (const m of methodsFor(skill)) {
    // Pickpocketing names people too, but its rate reads no fight.
    if (m.kit || m.npcNames?.length && !(rates && skill === 'thieving')) fights = true;
    for (const n of m.needs) {
      if (n.type === 'skill' && n.skill === 'combat') combat.add(n.min); else if (n.type === 'skill') reach(n.skill, n.min); else if (n.type === 'tool') exact.add(n.skill);
      if (n.type === 'item') add(n.name, ...n.anyOf ?? []);
      if (n.type === 'tool') add(...tools[n.skill].map(t => t.tier), ...toolFamilyOf(n.skill === 'woodcutting' ? 'axe' : 'pickaxe') ?? []);
    }
    for (const id of PROCESSING.methods[m.id] ?? []) {
      const r = PROCESSING.recipes.find(x => x.id === id);
      // A fire is lit with a held tinderbox, logs and the Firemaking level for them; an input may be a staff, and a station may need a carried or worn item.
      if (r) add(...r.inputs.flatMap(i => [i.name, i.staff, ...i.anyOf ?? []]), r.output?.name, ...r.tools ?? [], r.access?.carried, r.access?.equipped,
        ...r.facility === 'fire' ? ['Tinderbox', 'Logs'] : []);
      r?.requires?.forEach(q => reach(q.skill, q.level));
      if (r?.foe) fights = true;
      if (r?.inputs.some(i => i.staff)) COMBAT_STATS.forEach(s => exact.add(s));
      if (r?.facility === 'fire') exact.add('firemaking');
    }
    for (const t of (slayerJson.masters as Record<string, { tasks: { skills: object }[] }>)[m.task ?? m.id]?.tasks ?? []) Object.entries(t.skills).forEach(([s, level]) => s === 'combat' ? combat.add(level as number) : reach(s, level as number)); // Slayer tasks' levels (slayerRates.ts)
    for (const id of SKILLING.methods[m.id] ?? []) {
      const r = SKILLING.resources.find(x => x.id === id);
      if (r) add(r.tool, ...SKILLING.tools[r.tool]?.tiers.map(t => t.item) ?? [], ...toolFamilyOf(r.tool) ?? [], ...r.products.map(p => p.name));
    }
  }
  // Melee rates read no runes, arrows or ores, and Magic and Ranged rates no armour that is only owned.
  const shoots = ['magic', 'ranged'].includes(skill), melee = fights && !(rates && shoots), style = fights && (!rates || shoots);
  const has = (k: string) => names.has(k) || melee && (MELEE_ITEMS.has(k) || gearPieceByName(k) !== null) || style && (STYLE_ITEMS.has(k) || KIT_ITEM.test(k));
  if (fights) COMBAT_STATS.forEach(s => exact.add(s));
  const own = FIGHT_STATS[skill] ?? (fights ? COMBAT_STATS : []);
  // Shop and spawn rules read a few more skills.
  if (!rates) ACCESS_RULE_SKILLS.forEach(s => exact.add(s));
  itemScopes.set(id, scope = { id: `scope:${id}`, has, worn: fights, levels: new Set([...exact, ...minimums.keys()]), quests: questsRead(skill, !rates || fights), danger: [...[...combat].map((min) => min - 0.01), ...new Set(methodsFor(skill).flatMap((m) => (SKILLING.methods[m.id] ?? []).flatMap((id) => SKILLING.spots.filter((spot) => spot.resource === id))).flatMap((spot) => (spot.hostiles ?? []).map((h) => 2 * Math.max(...h.levels))))], tiers: new Map([...exact, ...minimums.keys()].filter((s) => s !== skill && !own.includes(s) && (COMBAT_STATS.includes(s) || !exact.has(s))).map((s) => [s, [...(COMBAT_STATS.includes(s) ? TIERS : []), ...minimums.get(s) ?? []]])) });
  return scope;
}

// Gear names per slot this mode, these levels and this quest list can wear: every method view of every level copy asked again.
const wearableCache = new WeakMap<object, Map<string, Map<string, string[]>>>();
function wearable(state: PlayerState, lv: Levels, quests: Set<string> | undefined): Map<string, string[]> {
  let byLevels = wearableCache.get(state.quests);
  if (!byLevels) wearableCache.set(state.quests, byLevels = new Map());
  const key = `${state.mode}|${JSON.stringify(lv)}`;
  let out = byLevels.get(key);
  if (!out) {
    byLevels.set(key, out = new Map());
    for (const p of gearData.items) {
      if ((state.mode !== 'members' && p.members) || p.reqUnverified || shootsOnly(p) || !canWear(p, lv, quests)) continue;
      const names = out.get(p.slot);
      if (names) names.push(p.name); else out.set(p.slot, [p.name]);
    }
  }
  return out;
}

/**
 * The melee kit of a trainer through the one kit rule of every style (pickKit): per slot the best owned piece is worn and, with
 * known coins and prices, a better amulet or armour piece is bought after the method's own supplies. Weapons rank by damage
 * per second, as on the Gear page (by strength alone a slow Rune 2h sword beat a scimitar), then pieces by melee strength,
 * then attack, then total defence. Weapons are only worn here; buying one is the shared upgrade evaluator's job.
 * Unknown levels or worn gear leave the authored needs.
 */
const meleeKits = new WeakMap<object, WeakMap<PlayerState, Map<string, ReturnType<typeof pickKit>>>>();
function meleeNeeds(m: TrainingMethod, state: PlayerState, prices?: PriceView | null): MethodNeed[] {
  if (!m.npcNames?.length && !m.skills.includes('slayer') || !state.equipmentItems || !MELEE_SKILLS.every(skill => levelOf(state, skill) !== undefined)) return m.needs;
  // The method's own supplies at full price come first, as the bow's arrows and food do: unknown stock never frees coins.
  const supplies = m.needs.reduce<number | null>((sum, n) => { if (sum === null || n.type !== 'item' || n.equip) return sum; const p = prices?.buy(n.name)?.price; return p == null ? null : sum + p * (n.count ?? 1); }, 0);
  const cash = coinsOf(state).total;
  // pickKit reads the budget only up to EARN_CAP, so the melee methods of one state share a kit: building it per method was a fifth of an F2P gate turn.
  const budget = cash === null || supplies === null || !prices ? null : Math.max(EARN_CAP[state.mode], cash - supplies);
  const byState = meleeKits.get(prices ?? meleeKits) ?? new WeakMap<PlayerState, Map<string, ReturnType<typeof pickKit>>>();
  meleeKits.set(prices ?? meleeKits, byState);
  const kits = byState.get(state) ?? new Map<string, ReturnType<typeof pickKit>>(), harmless = !!endlessFoe(m.npcNames?.[0] ?? ''), onTask = m.skills.includes('slayer'), kitKey = `${budget} ${m.trained} ${harmless} ${onTask}`;
  byState.set(state, kits);
  if (!kits.has(kitKey)) {
    const lv = levelsOf(Object.fromEntries(Object.entries(state.levels).flatMap(([skill, value]) => value.known ? [[skill, value.value]] : [])));
    const quests = state.quests.known ? new Set(state.quests.value) : undefined, usable = wearable(state, lv, quests);
    const extras = ownedExtras(state.owned, lv, state.mode, quests).filter(p => p.slot !== 'weapon' || !MELEE_SKILLS.includes(m.trained ?? '') || trainsWith(p, m.trained!));
    const kitOf = (slots: readonly string[]) => pickKit({
      mode: state.mode,
      slots: slots.map(slot => ({ slot, names: [...usable.get(slot) ?? [], ...extras.flatMap(p => p.slot === slot ? [p.name] : [])], wearOnly: ['weapon', 'hands', 'feet'].includes(slot) })),
      rank: name => { const p = gearPieceByName(name)!; return [p.slot === 'weapon' ? meleeValue(lv, p, null) : Number(onTask && isTaskHead(name)), p.strength, Math.max(p.attack.stab, p.attack.slash, p.attack.crush), p.defence.stab + p.defence.slash + p.defence.crush]; },
      // A worn piece is owned: total counts the bag and bank only, and is 0 rather than unknown once the bank was read.
      owned: name => { const h = heldExact(state, name); return (h.total ?? 0) + h.equipped > 0; },
      // Once the bank was opened, a piece it did not report is not owned, as the Gear advisor reads it.
      // A black mask pays off or not by the Slayer XP left: the shared upgrade evaluator decides that.
      price: name => (!isTaskHead(name) && state.owned?.bankSeen && heldOf(state, name).presence !== 'PRESENT' ? prices?.buy(name)?.price ?? null : null),
      budget,
    });
    const weapon = kitOf(['weapon']), hand = weapon[0]?.name ?? state.equipment.weapon ?? '';
    // The Gemstone Crab never dies and hits 1: 100,000 gp of Rune armour adds nothing there.
    const armour = harmless ? [] : ['head', 'body', 'legs', ...(gearPieceByName(hand)?.twoHanded ? [] : ['shield'])];
    kits.set(kitKey, [...weapon, ...kitOf(['neck', ...armour, 'hands', 'feet'])]);
  }
  const kit = kits.get(kitKey)!;
  return [
    ...m.needs.filter(n => n.type !== 'item' || !n.equip || !gearPieceByName(n.name)),
    ...kit.map(k => ({ type: 'item' as const, name: k.name, count: 1, equip: true })),
  ];
}

/** A worthwhile gathering upgrade uses the same preparation pipeline as the rest of the selected kit. */
export function preparationNeeds(advice: Pick<TrainingAdvice, 'best' | 'upgrade'>, state: PlayerState, prices?: PriceView | null): MethodNeed[] {
  if (!advice.best) return [];
  const method = advice.best.method;
  let needs = advice.upgrade?.needs ?? methodNeeds(method, state, prices);
  const upgradePiece = advice.upgrade?.tool ? gearPieceByName(advice.upgrade.tool) : null;
  if (method.kit === 'strike-spell' && upgradePiece?.slot === 'weapon' && !advice.upgrade?.needs) {
    const supplies = new Set([
      ...SPELLS.filter(isCombatSpell).flatMap(spell => Object.keys(spell.runes).map(element => `${element} rune`)),
      ...Object.values(STAFFS).map(staff => nameKey(staff.name)),
    ]);
    const isSupply = (need: MethodNeed) => need.type === 'item' && supplies.has(nameKey(need.name));
    // Keep access items, food and gates; only the evaluated staff's physical casting supplies change.
    needs = [...needs.filter(need => !isSupply(need)), ...strikeRecipe(state, upgradePiece.name).needs.filter(isSupply)];
  }
  // Finish a usable partial processing batch; do not send the player to the bank after every action.
  if (method.consumables?.length) {
    const lines = needs.flatMap((n, index) => n.type === 'item' && !n.equip ? [{ key: String(index), nameEn: n.name, count: n.count ?? 1, anyOf: n.anyOf }] : []);
    const stock = allocateMaterialStock(state, lines);
    const inputs = method.consumables.map(input => {
      const index = needs.findIndex(n => n.type === 'item' && nameKey(n.name) === nameKey(input.name));
      const key = String(index);
      const bag = index < 0 ? null : stock.has(key) ? stock.get(key)!.bag : heldExact(state, input.name).bag;
      return { ...input, index, actions: bag === null ? 0 : actionsForQuantity(input, bag) };
    });
    const actions = Math.min(...inputs.map(input => input.actions));
    if (actions > 0) needs = needs.map((n, index) => {
      const input = inputs.find(input => input.index === index);
      return n.type === 'item' && input ? { ...n, count: Math.min(n.count ?? 1, quantityForActions(input, actions)) } : n;
    });
  }
  // A low-watermark/refill policy for trainer food, using the canonical healing-equivalent stock allocator.
  if (method.npcNames?.length) needs = needs.map(n => {
    if (n.type !== 'item' || n.equip) return n;
    const food = FOODS.find(food => food.name === n.name);
    if (!food) return n;
    const target = n.refill ?? n.count ?? 1;
    const carried = heldFood(state, { nameEn: n.name, heals: food.heals, anyOf: n.anyOf }, undefined, levelOf(state, 'hitpoints')).bag;
    return { ...n, count: carried !== null && carried >= Math.max(1, Math.floor(target / 5)) ? Math.min(target, Math.floor(carried)) : target };
  });
  const melee = method.skills.some(skill => MELEE_SKILLS.includes(skill) || skill === 'slayer');
  const tool = advice.upgrade?.tool;
  const piece = melee || method.kit === 'strike-spell' || method.kit === 'f2p-bow' ? upgradePiece : null;
  if (piece) return [...needs.filter(n => n.type !== 'item' || !n.equip || ![piece.slot, ...(piece.slot === 'weapon' && piece.twoHanded ? ['shield'] : [])].includes(gearPieceByName(n.name)?.slot ?? '')),
    { type: 'item', name: piece.name, count: 1, equip: true }];
  return needs.map(n => {
    const selected = tool ?? method.selectedTool;
    return n.type === 'tool' && selected && toolUse(selected)?.skill === n.skill
      ? { type: 'item', name: selected, count: 1 } : n;
  });
}

// ---------------------------------------------------------------------------
// The choice

const EFFORT_RANK: Record<Effort, number> = { afk: 0, low: 1, medium: 2, high: 3 };
const COST_RANK: Record<MethodCost, number> = { profit: 0, free: 0, cost: 1 };
const STATUS_RANK: Record<MethodStatus, number> = { READY: 0, PREP: 1, LOCKED: 2 };

/** How much faster a new method must be before a running one is dropped; the same margin as the planner (decide). */
const SWITCH_MARGIN = 0.12;
/** Hours a method whose items are missing loses to getting them: the trip to a shop or the exchange and the wait for the offers. */
export const SETUP_HOURS = 0.25;
/**
 * Hours a method loses when everything it lacks is in the bank: a bank stop, shorter than buying (a model assumption, the acquisition detour of the
 * hardening brief), so supplies the player owns are used before new purchases when the speeds are close.
 */
export const BANK_SETUP_HOURS = 0.1;
const setupHours = (v: MethodView): number =>
  v.status !== 'PREP' ? 0 : v.missing.every((n) => n.state === 'BANK') ? BANK_SETUP_HOURS : SETUP_HOURS;
/** A later method replaces the one in hand on the path only when it is this much better in practice. */
export const SWITCH_GAIN = 1.1;

/**
 * The order of methods: the practical hours to the goal, a method whose items are missing paying its setup; locked
 * ones last.
 */
function compare(xpLeft?: number, level?: number, coinRate: number | null = null, goal: TrainingGoal = 'balanced') {
  return (a: MethodView, b: MethodView): number => {
    // A kit short of coins costs the hours to earn the gap at the coin rate (48k Sulphur blades against hours saved at the Naguas); a short
    // method without a pace or a coin rate waits behind funded ones. Judged per method, not per pair, so the order stays transitive.
    const waits = (v: MethodView) => Boolean(v.fundingShortfall) && !(coinRate && xpLeft && xpLeft > 0 && practicalRate(v.method));
    if (Boolean(a.fundingShortfall) !== Boolean(b.fundingShortfall) && (waits(a) || waits(b))) return Number(Boolean(a.fundingShortfall)) - Number(Boolean(b.fundingShortfall));
    if (Boolean(a.unpriced) !== Boolean(b.unpriced)) return Number(Boolean(a.unpriced)) - Number(Boolean(b.unpriced));
    if (Boolean(a.method.manualSetup) !== Boolean(b.method.manualSetup)) return Number(Boolean(a.method.manualSetup)) - Number(Boolean(b.method.manualSetup));
    const uncheckedEntry = (v: MethodView) => v.unchecked.some(n => n.kind === 'skill' || n.kind === 'quest');
    if (uncheckedEntry(a) !== uncheckedEntry(b)) return Number(uncheckedEntry(a)) - Number(uncheckedEntry(b));
    // A player with no cash can finish a usable batch instead of assuming an unpriced processing recipe is funded.
    // A funded purchase still competes by time; ordinary tool/spot investment keeps its existing setup comparison.
    // A plan cannot use a fight without a rate: with a bow in hand Brutus came before Giant frogs, and Ranged had no plan.
    const unrated = (v: MethodView) => Number(v.method.rateSource !== 'model' && needsRate(v.method));
    if (a.status !== 'LOCKED' && b.status !== 'LOCKED' && unrated(a) !== unrated(b)) return unrated(a) - unrated(b);
    if (a.fundingReady && b.needsFundingCheck) return -1; else if (b.fundingReady && a.needsFundingCheck) return 1;
    // A method the level has outgrown (cows at Attack 45, seagulls at Ranged 60) does not beat a ready method made for this level just because the
    // newer one's supplies are unread or it is riskier. Where speed ranks, known speeds still decide; an outgrown method with
    // its supplies at hand still beats a new one that needs buying first.
    const outgrown = (v: MethodView) => level !== undefined && v.method.to !== null && level >= v.method.to;
    const bySpeed = rateLow(a.method) !== null && rateLow(b.method) !== null;
    if (outgrown(a) !== outgrown(b) && (outgrown(a) ? b : a).status === 'READY' && !bySpeed) {
      return Number(outgrown(a)) - Number(outgrown(b));
    }
    // Unchecked supplies must not beat a confirmed preparation step merely by being labelled READY.
    // Keep them available and disclose their uncertainty; do not invent missing quantities.
    // A method should not drop back to an earlier one merely because owned supplies need withdrawal (first seen with the ranged kit and its food).
    // Missing/unread supplies still lose to a supplied safer method; this only covers confirmed bank/wear preparation.
    // Everything missing is confirmed in the bank (a bank stop, BANK_SETUP_HOURS): ranked with the ready ones, for every method, not one kit.
    const banked = (v: MethodView) => v.status === 'PREP' && v.missing.length > 0 && v.missing.every(n => n.state === 'BANK');
    const rank = (v: MethodView) => (banked(v) ? 0 : STATUS_RANK[v.status]) + (v.status === 'READY' && v.unchecked.length ? 1 : 0)
      + (v.unchecked.some(n => n.kind === 'skill' || n.kind === 'quest') ? 2 : 0);
    const s = rank(a) - rank(b);
    const ra = rateLow(a.method), rb = rateLow(b.method);
    // Without comparable rates, retain the authored bracket as a preference, never as an availability ban.
    const suggested = (m: TrainingMethod) => level === undefined || ((m.suggestedFrom ?? m.from) <= level && (m.to === null || level < m.to));
    const byBracket = Number(suggested(b.method)) - Number(suggested(a.method));
    const byRate = ((ra === null || rb === null) ? byBracket : 0) || (rb ?? -1) - (ra ?? -1);
    const preferredEntry = (m: TrainingMethod) => m.suggestedFrom !== undefined && level !== undefined && m.suggestedFrom <= level ? m.suggestedFrom : m.from;
    const byEntry = preferredEntry(b.method) - preferredEntry(a.method);
    if (a.status === 'LOCKED' || b.status === 'LOCKED') { if (s) return s; }
    // No plan trains at a loss while a free or earning method is open (owner, 2026-11-23, Members too); among losing ones the balance below decides.
    if (losesTo(a.method, b.method, coinRate)) return 1;
    if (losesTo(b.method, a.method, coinRate)) return -1;
    const pa = practicalRate(a.method), pb = practicalRate(b.method);
    if (pa && pb && xpLeft && xpLeft > 0) {
      // The hours to the goal, less what the banked drops are worth in hours (lootValue.ts: the same rule as the fight plans).
      const hours = (v: MethodView, p: number) => xpLeft / p + setupHours(v) + (coinRate ? (v.fundingShortfall ?? 0) / (coinRate * 60) : 0);
      // Methods are ranked at market prices; the planning margin would make every expensive recipe lose to the cheapest one.
      const coinsA = a.method.marketNetPerHour ?? netCoinsPerHour(a.method);
      const coinsB = b.method.marketNetPerHour ?? netCoinsPerHour(b.method);
      // Coins on both sides or on neither: a method whose cost is not known is never compared as free.
      const known = coinsA !== null && coinsB !== null;
      const worth = (v: MethodView, h: number) => (known ? h * coinTimeShare(v === a ? coinsA! : coinsB!, coinRate) : 0);
      const ra0 = hours(a, pa);
      const rb0 = hours(b, pb);
      const sa = GOALS[goal].score(ra0, worth(a, ra0), known ? coinsA : null);
      const sb = GOALS[goal].score(rb0, worth(b, rb0), known ? coinsB : null);
      if (Math.abs(sa.score - sb.score) > Math.min(sa.scale, sb.scale) * 0.05) return sa.score - sb.score;
    } else {
      if (s) return s;
      // Without comparable pace evidence, do not buy a new recipe merely because its suggested bracket is newer.
      const supplied = (v: MethodView) => ![...v.missing, ...v.unchecked].some(n =>
        (n.kind === 'item' || n.kind === 'tool') && n.state !== 'BANK' && n.state !== 'OK');
      if ((pa === null || pb === null) && supplied(a) !== supplied(b)) return Number(supplied(b)) - Number(supplied(a));
      if ((pa === null || pb === null) && byBracket) return byBracket;
      if (pa === null && pb === null && a.method.kit === 'f2p-bow' && b.method.kit === 'f2p-bow' && byEntry) return byEntry;
      if ((pa ?? -1) !== (pb ?? -1)) return (pb ?? -1) - (pa ?? -1);
    }
    // Within a few percent the method made for this level wins (the wiki's bracket), then the easier and cheaper one.
    return s || byBracket || EFFORT_RANK[a.method.effort] - EFFORT_RANK[b.method.effort] || COST_RANK[a.method.cost] - COST_RANK[b.method.cost] || byRate || byEntry;
  };
}

// Every stage of a path asks for the same skill of the same list.
const bySkill = new WeakMap<readonly TrainingMethod[], Map<string, readonly TrainingMethod[]>>();
export function methodsFor(skill: string, methods: readonly TrainingMethod[] = trainingMethods): readonly TrainingMethod[] {
  const lists = bySkill.get(methods) ?? new Map<string, readonly TrainingMethod[]>();
  if (!bySkill.has(methods)) bySkill.set(methods, lists);
  if (!lists.has(skill)) lists.set(skill, methods.filter((m) => m.skills.includes(skill)));
  return lists.get(skill)!;
}

const availableAt = (m: TrainingMethod, level: number, mode: GameMode): boolean =>
  m.kind === 'method' && m.from <= level && (mode === 'members' || !m.members);

const recommendedAt = (m: TrainingMethod, level: number, mode: GameMode): boolean =>
  // The authored bracket (suggestedFrom) is only a tie-break in compare(); hiding a valid target below it forced monks over
  // giant frogs at Ranged 24 (acceptance S05).
  availableAt(m, level, mode) && (!m.introductory || m.to === null || level < m.to);

/** The Plan's ladder: the level-1 forecast for the levels already passed, then the player's own path from the level on, so the
 * current stage is the method the Train card recommends (a cheaper method unlocked since is not hidden by an old leg). */
export function ladderFrom(fromOne: readonly PathLeg[], ahead: readonly PathLeg[], level: number): PathLeg[] {
  const passed = fromOne.filter((l) => l.fromLevel < level).map((l) => (l.toLevel > level ? { ...l, toLevel: level } : l));
  return [...passed, ...ahead];
}

export interface PathLeg {
  method: TrainingMethod;
  fromLevel: number;
  toLevel: number;
  /** Resolved future preparation, not a claim that these supplies are owned or already funded. */
  needs?: MethodNeed[];
  /** Expected processing actions integrated at the existing forecast samples. */
  processingActions?: number;
  /** The method before this leg began to lose coins here, so the plus-or-zero rule left it even for a slower one. */
  leftLoss?: true;
}

export interface TimeEstimate {
  /** measured — from the player's measurements, model — the combat model for this player, wiki — from the wiki speed (a range, a guide). */
  source: 'measured' | 'model' | 'wiki' | 'forecast';
  minHours: number;
  maxHours: number;
}

/** Offer a declared quest checkpoint through its real guide, never award or infer its XP. */
export function questTrainingStep(advice: TrainingAdvice, state: PlayerState, steps: readonly Step[], progress: Progress): Step | null {
  if (advice.level === null || advice.level >= advice.target || advice.xpLeft === null) return null;
  for (const method of advice.quests) {
    const guide = method.questGuide;
    if (!guide || method.kind !== 'quest' || !method.skills.includes(advice.skill) || (method.members && state.mode !== 'members')
      || method.to !== advice.target || !method.xpTotal || method.xpTotal < advice.xpLeft
      || questOf(state, guide.name) === 'DONE' || isClosed(progress, guide.stepId)) continue;
    const step = steps.find(s => s.id === guide.stepId);
    const trigger = step?.inGame?.completionTrigger;
    if (step && trigger?.type === 'QUEST_COMPLETED' && trigger.questName && nameKey(trigger.questName) === nameKey(guide.name)) return step;
  }
  return null;
}

export interface TrainingAdvice {
  skill: string;
  /** null — the level is unknown: there is nothing to advise. */
  level: number | null;
  target: number;
  best: MethodView | null;
  /** A clearly faster method of this level that only undone quests keep locked, and those quests. */
  unlock?: { method: TrainingMethod; quests: string[] } | null;
  /** The whole plan from level 1 to the goal (the guide), when the player is past level 1; the path is the part still ahead. */
  ladder?: PathLeg[];
  /** Up to three other methods of this level. */
  others: MethodView[];
  /** Quests with an XP reward in this range — separately from the methods. */
  quests: TrainingMethod[];
  /** The path from the level to the goal: which method on which leg. */
  path: PathLeg[];
  /** Conditional whole-goal materials/kit, separate from current-batch readiness. */
  goalNeeds?: MethodNeed[];
  /** Optional bank-stock forecast for the current and next two stages; never carrying readiness. */
  stockNeeds?: MethodNeed[];
  xpLeft: number | null;
  /** How many more actions with the best method to the end of its leg; null — the XP per action is unknown. */
  actionsLeft: number | null;
  /** The end of the actual selected first leg, not the authored method's suggested upper bracket. */
  actionTarget: number | null;
  time: TimeEstimate | null;
  /** The coins the plan earns (+) or spends (-) to the goal at the fast and the slow pace, at market prices; null when a leg's coins are unknown. */
  coins?: [number, number] | null;
  /** One phrase "why this method". */
  reason: string;
  /** The better tool worth buying for the XP left (toolUpgrade), when there is one. */
  upgrade?: ToolUpgrade | null;
  /** The method the game follows (input followed), when it is open at this level and is not the pick itself. */
  followed?: MethodView | null;
  /** untilChange: the method that takes over at the target; null when none does before it. */
  next?: string | null;
}

export interface AdviceInput {
  skill: string;
  target: number;
  state: PlayerState;
  mode: GameMode;
  /** The skill's current XP (if known): otherwise counted from the start of the level. */
  xp?: number | null;
  /** XP per hour from the player's measurements. */
  measuredXph?: number | null;
  /** The goal is the first method change (the Skills goal without a planner need): the forecast stops there, and the
   * advice's target, XP, time and supplies run to it; `next` names the method that takes over. */
  untilChange?: boolean;
  timeOnly?: boolean; // stops after the path: a forecast reads no upgrades or shopping
  methods?: readonly TrainingMethod[];
  /** The method the game follows now (a followed training plan): shown with this player's figures beside the pick. */
  followed?: string | null;
  /** The exchange, for what arrows and runes cost and the drops bring an hour; without it neither is said nor counted. */
  prices?: PriceView | null;
  /** Whether the account may sell yet: a drop it cannot sell is not counted. */
  restriction?: TradeRestriction['state'];
}

// Per method object (a custom list may reuse an id with other figures), then per state, prices and rules.
const rateCache = new WeakMap<TrainingMethod, Map<string, TrainingMethod>>();
/** Each price snapshot by its own identity: two views that share a timestamp but not their prices are never confused. */
const priceIds = new WeakMap<PriceView, number>();
let nextPriceId = 1;
export function priceKeyOf(prices: PriceView | null | undefined): string {
  if (!prices) return '-';
  let id = priceIds.get(prices);
  if (id === undefined) priceIds.set(prices, (id = nextPriceId++));
  return String(id);
}
/**
 * The methods of a skill with the combat model's own rate for this player where it has one (combatRates.ts): melee, Ranged and Magic training is then
 * ranked by what it gives this character, not by the wiki's guide for everyone. Other methods stay as they are.
 */
export function personalize(methods: readonly TrainingMethod[], skill: string, state: PlayerState, prices?: PriceView | null, restriction?: TradeRestriction['state']): TrainingMethod[] {
  const stateKey = rateKeyOf(state);
  return methods.map((m) => {
    if (!m.skills.includes(skill) || m.kind !== 'method') return m;
    const key = `${m.id}|${skill}|${stateKey}|${priceKeyOf(prices)}|${restriction ?? '-'}`;
    const cache = rateCache.get(m) ?? new Map<string, TrainingMethod>();
    if (!rateCache.has(m)) rateCache.set(m, cache);
    const hit = cache.get(key);
    if (hit) return hit;
    const r = methodRate(m, skill, state, { prices, restriction });
    const out: TrainingMethod = r ? {
      ...m, xph: [Math.round(r.xph[0]), Math.round(r.xph[1])], rateSource: 'model', trained: skill, rateBasis: r.basis, ...(r.batchActions !== undefined ? { batchActions: r.batchActions } : {}), ...(r.walletCapped ? { walletCapped: r.walletCapped } : {}), ...(r.consumables ? { consumables: r.consumables } : {}), costPerHour: r.costPerHour,
      ...(r.methodName ? { name: r.methodName } : {}), ...(r.makes ? { makes: r.makes } : {}),
      ...(r.selectedTool ? { selectedTool: r.selectedTool } : {}),
      ...(r.ammo ? { ammo: r.ammo } : {}), ...(r.sideShare ? { sideShare: r.sideShare } : {}),
      ...(r.xpPerAction !== undefined ? { xpa: r.xpPerAction } : {}),
      ...(r.needs ? { needs: [...m.needs.filter((n) => n.type === 'skill' || n.type === 'quest'), ...r.needs.map((n) => {
        if (n.type !== 'item' || r.exactNeeds) return n;
        if (n.equip) return n;
        const authored = m.needs.find((old) => old.type === 'item' && (old.name === n.name || old.anyOf?.includes(n.name) || n.anyOf?.includes(old.name)));
        if (authored?.type !== 'item') return n;
        const anyOf = [...new Set([...(authored.anyOf ?? []), ...(n.anyOf ?? []), n.name])].filter((name) => name !== authored.name);
        return { ...authored, count: n.count, ...(anyOf.length ? { anyOf } : {}) };
      })] } : {}),
      ...(r.lootPerHour ? { lootPerHour: r.lootPerHour, lootName: r.loot, ...(r.drops ? { drops: r.drops } : {}) } : {}),
      ...(r.marketNetPerHour !== undefined ? { marketNetPerHour: r.marketNetPerHour } : {}), ...(r.refillNetPerHour !== undefined ? { refillNetPerHour: r.refillNetPerHour } : {}),
      ...(r.coinsUnknown ? { coinsUnknown: true as const } : {}),
      ...(r.costName ? { costName: r.costName } : {}),
      ...(r.warning ? { rateWarning: r.warning } : {}),
      ...(r.upgrades?.length ? { upgrades: r.upgrades } : {}),
      ...(r.spot ? { spot: r.spot, where: r.spot.how === 'bank' && r.spot.bank ? `${r.spot.label} (bank at ${r.spot.bank})` : r.spot.label } : {}),
    } : withHourlyCoins(withOwnPickaxe(m, skill, state, { prices, restriction }), prices, state.mode, restriction);
    if (cache.size > 2000) cache.clear();
    cache.set(key, out);
    return out;
  });
}

/**
 * The best method on each leg of the path to the goal; useful gear/recipe milestones remain separate review stages. A new unlock replaces the method in hand
 * only when it is clearly better in practice (SWITCH_GAIN): changing method for a sliver costs a trip and a new setup.
 */
// Quest forecasts ask for the same path from many equal states each turn; rateKeyOf gives equal states one key.
// shortcut: callers must not change a returned path in place; copy legs before editing them if that is ever needed.
const pathCache = new WeakMap<readonly TrainingMethod[], Map<string, ReturnType<typeof pathFresh>>>();
function buildPath(skill: string, level: number, target: number, input: AdviceInput, first: TrainingMethod | null, raw: readonly TrainingMethod[]): ReturnType<typeof pathFresh> {
  const cache = pathCache.get(raw) ?? new Map<string, ReturnType<typeof pathFresh>>();
  if (!pathCache.has(raw)) pathCache.set(raw, cache);
  const key = [skill, level, target, rateKeyOf(input.state), input.state.connected ? 1 : 0, input.mode, input.xp ?? '-', input.measuredXph ?? '-',
    input.untilChange ? 1 : 0, input.followed ?? '-', priceKeyOf(input.prices), input.restriction ?? '-', first?.id ?? '-', goalOf(input.state, skill)].join('|');
  let out = cache.get(key);
  if (!out) {
    // A Members gate turn asks for about 800 new paths; a 2,000 cap emptied the cache every turn (99% misses).
    // shortcut: whole-cache reset at 100,000 paths, replace with an LRU if app memory ever matters.
    if (cache.size > 100_000) cache.clear();
    cache.set(key, out = pathFresh(skill, level, target, input, first, raw));
  }
  return out;
}

interface PathStage { views: MethodView[]; projected: PlayerState; state: PlayerState; kits: Map<string, { needs: MethodNeed[]; setup: string; after: PlayerState | null }> }
const stageCache = new WeakMap<readonly TrainingMethod[], Map<string, PathStage>>();
// Most states of a turn differ in what no method of the skill reads, so the views are kept by the skill's scope.
const stageViews = new WeakMap<readonly TrainingMethod[], Map<string, { out: MethodView[]; state?: PlayerState }>>();
/** What a path can pick from where it re-rates. The target decides the pick alone, so paths to other targets reuse the stage. */
function stageAt(skill: string, lv: number, level: number, state: PlayerState, input: AdviceInput, raw: readonly TrainingMethod[], bowXp: number): PathStage {
  const cache = stageCache.get(raw) ?? new Map<string, PathStage>();
  if (!stageCache.has(raw)) stageCache.set(raw, cache);
  const key = [skill, lv, level, bowXp, rateKeyOf(state), rateKeyOf(input.state), input.state.connected ? 1 : 0, input.mode, input.xp ?? '-', priceKeyOf(input.prices), input.restriction ?? '-', goalOf(input.state, skill)].join('|');
  const kept = cache.get(key);
  if (kept) return kept;
  // Every leg, the first too, carries the tool its stage plans, so all legs are rated by the same model, not some by the wiki guess.
  const base = withSideLevels(withSideLevels(atLevel(state, skill, lv), input.state, skill, xpForLevel(lv) - (input.xp ?? xpForLevel(level)) - bowXp), input.state, skill, bowXp, true);
  let projected = withPlannedKit(base, skill, lv);
  // Melee (and Slayer, whose XP is melee damage) forecasts with the weapon and armour the Gear page would wear or buy at these levels and coins, as Ranged does with its kit.
  // Asked only where this skill unlocks a piece: between unlocks the kit bought before is carried on (state).
  // Nothing to buy keeps the worn kit: forecastEquipment's list of worn items is the kit it is given.
  const meleeKit = withTaskHead(skill, projected, [...MELEE_SKILLS, 'slayer'].includes(skill) && input.prices && (lv === level || meleeUnlocks(skill).has(lv)) ? plannedMeleeKit(projected, input.prices) : []);
  if (meleeKit.length) state = projected = forecastEquipment(projected, meleeKit, input.prices!);
  // Advance only this skill in a copy; other skill/quest entry proofs must still be satisfied.
  const viewsOf = (methods: readonly TrainingMethod[]): MethodView[] => withinGoalPace(goalOf(input.state, skill), methodsFor(skill, methods).filter((m) => !m.manualSetup && recommendedAt(m, lv, input.mode)).map((m) => viewMethod(m, projected, input.prices, input.restriction)).filter((v) => v.status !== 'LOCKED'), coinsPerMinute(input.prices, input.mode));
  const known = stageViews.get(raw) ?? new Map<string, { out: MethodView[]; state?: PlayerState }>();
  if (!stageViews.has(raw)) stageViews.set(raw, known);
  const views = lv === level && projected === base ? viewsOf(input.methods ?? trainingMethods)
    : scopedMemo(known, [skill, lv, scopedRateKeyOf(projected, trainingItemScope(skill, true)), input.state.connected ? 1 : 0, input.mode, priceKeyOf(input.prices), input.restriction ?? '-', goalOf(input.state, skill)].join('|'),
      projected, `${skill} views`, () => viewsOf(personalize(methodsFor(skill, raw), skill, atLevel(projected, skill, lv), input.prices, input.restriction)), 20_000);
  if (cache.size > 20_000) cache.clear();
  const out: PathStage = { views, projected, state, kits: new Map() };
  cache.set(key, out);
  return out;
}

function pathFresh(skill: string, level: number, target: number, input: AdviceInput, first: TrainingMethod | null, raw: readonly TrainingMethod[]): { legs: PathLeg[]; time: TimeEstimate | null; coins: [number, number] | null; handover?: string } {
  const legs: PathLeg[] = [];
  const milestones = trainingMilestones(skill, raw, input.mode, input.state);
  let previousSetup = '';
  let projectedState = input.state;
  let minHours = 0;
  let maxHours = 0;
  let timed = true, bowXp = 0;
  // The coins the plan earns (+) or spends (-) on the way, at the fast and the slow pace; one leg with unknown coins leaves the total unknown.
  const coins: [number, number] = [0, 0];
  let coinsKnown = true, earned = 0;
  const sources = new Set<TimeEstimate['source']>();
  let handover: string | undefined;
  // Rates, kit and views change only where the path re-rates (every FORECAST_STEP levels and at every unlock milestone), so the
  // candidates are rated there once and reused for the levels between; re-viewing every method at every level was most of a gate turn.
  let stage!: PathStage;
  for (let lv = level; lv < target; lv++) {
    // The model's rates are for the level the leg starts at (every FORECAST_STEP levels), not today's carried forward: a method unlocked later is
    // then compared on its own model rate, not on the wiki's guide against today's model rates.
    if (lv === level || lv % FORECAST_STEP === 0 || milestones.has(lv)) {
      [projectedState, earned] = withEarned(projectedState, earned);
      stage = stageAt(skill, lv, level, projectedState, input, raw, bowXp);
      projectedState = stage.state;
    }
    const cands = [...stage.views];
    // Each level is weighed as the first one is (adviseTraining): the hours from here to the goal, less what the banked drops are worth.
    cands.sort(compare(Math.max(0, xpForLevel(target) - xpForLevel(lv)), lv, coinsPerMinute(input.prices, input.mode), goalOf(input.state, skill)));
    let pick = (lv === level ? cands.find(c => c.method.id === first?.id)?.method : undefined) ?? cands[0]?.method;
    // A method whose rate this state cannot price (a fight kit with no coins) leaves the whole goal untimed; a priced one is a plan.
    if (pick && practicalRate(pick) === null) pick = cands.find(c => practicalRate(c.method) !== null && (c.method.to === null || lv < c.method.to))?.method ?? pick;
    if (!pick) { timed = false; continue; }
    const last = legs[legs.length - 1];
    const held = last && last.method.id !== pick.id ? cands.find((c) => c.method.id === last.method.id)?.method : undefined;
    const leftLoss = held !== undefined && losesTo(held, pick, coinsPerMinute(input.prices, input.mode));
    if (held && !leftLoss && stays(goalOf(input.state, skill), held, pick, SWITCH_GAIN)) pick = held;
    // By name: one method changes its spell, bar or fish by level ("Water Strike", "Make Iron bar").
    if (input.untilChange && legs.length > 0 && pick.name !== legs[0].method.name) { handover = pick.name; break; }
    const measured = pick.id === first?.id && (!input.followed || input.followed === pick.id)
      && input.measuredXph !== null && input.measuredXph !== undefined && Number.isFinite(input.measuredXph) && input.measuredXph > 0;
    const rate = measured ? [input.measuredXph!, input.measuredXph!] : pick.xph;
    const xp = Math.max(0, xpForLevel(lv + 1) - Math.max(xpForLevel(lv), input.xp ?? xpForLevel(level)));
    if (pick.task) bowXp += xp;
    if (!rate || !rate.every((n) => Number.isFinite(n) && n > 0) || rate[1] < rate[0]) timed = false;
    else {
      minHours += xp / rate[1];
      maxHours += xp / rate[0];
      sources.add(measured ? 'measured' : pick.rateSource ?? 'wiki');
      const net = pick.coinsUnknown ? null : pick.marketNetPerHour ?? netCoinsPerHour(pick);
      if (net === null) coinsKnown = false;
      else { earned += Math.min(net * xp / rate[1], net * xp / rate[0]); coins[0] += Math.min(net * xp / rate[1], net * xp / rate[0]); coins[1] += Math.max(net * xp / rate[1], net * xp / rate[0]); }
    }
    let kit = stage.kits.get(pick.id);
    if (!kit) {
      const needs = methodNeeds(pick, stage.projected, input.prices);
      stage.kits.set(pick.id, kit = { needs, setup: JSON.stringify([pick.rateBasis ?? '', needs.map(n => n.type === 'item' && n.equip ? { ...n, count: 1 } : n)]),
        after: needs.some(n => n.type === 'item' && n.equip) ? forecastEquipment(stage.projected, needs, input.prices) : null });
    }
    const { needs: plannedNeeds, setup } = kit;
    const review = milestones.has(lv);
    const processingActions = pick.consumables && pick.xpa && Number.isFinite(pick.xpa) && pick.xpa > 0 ? xp / pick.xpa : undefined;
    if (last && last.method.id === pick.id && setup === previousSetup && !review) {
      last.toLevel = lv + 1;
      last.processingActions = last.processingActions !== undefined && processingActions !== undefined ? last.processingActions + processingActions : undefined;
    } else legs.push({ method: pick, fromLevel: lv, toLevel: lv + 1, needs: plannedNeeds, ...(processingActions !== undefined ? { processingActions } : {}),
      ...(leftLoss ? { leftLoss: true as const } : {}) });
    previousSetup = setup;
    projectedState = kit.after ?? projectedState;
  }
  const source = sources.size === 1 ? [...sources][0] : 'forecast';
  return { legs, time: timed && legs.length > 0 ? { source, minHours, maxHours } : null,
    coins: timed && coinsKnown && legs.length > 0 ? [Math.round(coins[0]), Math.round(coins[1])] : null, handover };
}

/** Re-rate at real declared unlocks as well as the normal five-level sampling interval. */
function trainingMilestones(skill: string, methods: readonly TrainingMethod[], mode: GameMode, state: PlayerState): Set<number> {
  const relevant = methods.filter(m => !m.manualSetup && m.skills.includes(skill) && (mode === 'members' || !m.members));
  const levels = relevant.flatMap(m => [m.from, m.suggestedFrom ?? m.from, m.to ?? 99]);
  if (skill === 'woodcutting' || skill === 'mining') levels.push(...tools[skill].map(t => t.levelReq));
  for (const style of Object.values(STYLE_GEAR).filter((v): v is typeof STYLE_GEAR.ranged => typeof v === 'object')) {
    for (const options of Object.values(style)) for (const o of options) for (const req of o.reqs) if (req.skill === skill) levels.push(req.level);
  }
  const futureGearLevels: Levels = { attack: levelOf(state, 'attack') ?? 1, strength: levelOf(state, 'strength') ?? 1, defence: levelOf(state, 'defence') ?? 1,
    ranged: levelOf(state, 'ranged'), magic: levelOf(state, 'magic'), prayer: levelOf(state, 'prayer'), [skill]: 99 };
  const quests = state.quests.known ? new Set(state.quests.value) : undefined;
  for (const piece of gearData.items) {
    const unlock = piece.req?.[skill as keyof Levels];
    if (unlock !== undefined && !piece.reqUnverified && !(piece.members && mode === 'f2p') && canWear(piece, futureGearLevels, quests)) levels.push(unlock);
  }
  const recipes = new Set(relevant.flatMap(m => PROCESSING.methods[m.id] ?? []));
  for (const r of PROCESSING.recipes) if (recipes.has(r.id) && !(r.members && mode === 'f2p')) {
    levels.push(r.level, ...r.requires?.filter(q => q.skill === skill).map(q => q.level) ?? []);
  }
  const resources = new Set(relevant.flatMap(m => SKILLING.methods[m.id] ?? []));
  for (const s of SKILLING.spots) if (s.level && resources.has(s.resource) && !(s.members && mode === 'f2p')) levels.push(s.level);
  if (skill === 'magic') levels.push(...SPELLS.map(s => s.level));
  return new Set(levels.filter(n => Number.isInteger(n) && n >= 1 && n <= 99));
}

/** Future legs of the path are re-rated every this many levels. */
const FORECAST_STEP = 5;
/** Reuse the selected phases and model quantities; unsupported consumable forecasts stay absent. */
export function trainingStockNeeds(path: readonly PathLeg[], skill: string, state: PlayerState, xp: number, prices?: PriceView | null): MethodNeed[] | undefined {
  const window: PathLeg[] = [];
  const stages = new Set<string>();
  const reusable: Extract<MethodNeed, { type: 'item' }>[] = [];
  for (const leg of path) {
    const projected = atLevel(state, skill, leg.fromLevel);
    const legXp = Math.max(0, xpForLevel(leg.toLevel) - Math.max(xp, xpForLevel(leg.fromLevel)));
    const upgrade = toolUpgrade(leg.method, (tool) => upgradeXp(tool, skill, state.mode, Math.max(xp, xpForLevel(leg.fromLevel)), legXp, path[path.length - 1].toLevel), coinsPerMinute(prices, state.mode), 0, coinsOf(state).total);
    const best: MethodView = { method: leg.method, status: 'READY', missing: [], unchecked: [] };
    const kit = preparationNeeds({ best, upgrade }, projected, prices).filter((n): n is Extract<MethodNeed, { type: 'item' }> => n.type === 'item' && isReusable(n.name));
    const key = kit.length ? JSON.stringify(kit.map(n => [n.name, n.anyOf ?? []]).sort()) : leg.method.id;
    if (!stages.has(key) && stages.size >= 3) break;
    stages.add(key);
    window.push(leg);
    reusable.push(...kit);
  }
  if (!window.length) return undefined;
  const start = window[0].fromLevel, end = window[window.length - 1].toLevel;
  const forecast = processingGoalNeeds(window, start, end, xp)
    ?? (skill === 'ranged' ? rangedGoalNeeds(window, state, xp, end, prices) : null);
  return mergeGoalNeeds([], [...(forecast ?? []).filter((n): n is Extract<MethodNeed, { type: 'item' }> => n.type === 'item'), ...reusable]) ?? undefined;
}

export function adviseTraining(input0: AdviceInput): TrainingAdvice {
  const { skill, state, mode } = input0; let target = input0.target;
  const methods = personalize(input0.methods ?? trainingMethods, skill, state, input0.prices, input0.restriction);
  const input = { ...input0, methods };
  const level = levelOf(state, skill) ?? null;
  const empty: TrainingAdvice = { skill, level, target, best: null, others: [], quests: [], path: [], xpLeft: null, actionsLeft: null, actionTarget: null, time: null, reason: '' };
  if (level === null) return { ...empty, reason: 'Level unknown: log in to the game with RuneLite or enter it on the skill page.' };
  if (level >= target) return { ...empty, reason: 'The goal is already reached.' };

  const xpNow0 = input.xp ?? xpForLevel(level);
  const coinRate = coinsPerMinute(input.prices, input.mode);
  const goal = goalOf(state, skill);
  const cmp = compare(Math.max(0, xpForLevel(target) - xpNow0), level, coinRate, goal);
  const views = withinGoalPace(goal, methodsFor(skill, methods).filter((m) => recommendedAt(m, level, mode) || (m.id === input0.followed && availableAt(m, level, mode))).map((m) => viewMethod(m, state, input.prices, input.restriction)), coinRate).sort(cmp);
  const top = views.find((v) => !v.method.manualSetup && v.status !== 'LOCKED') ?? null;
  // S04: the method the game already follows stays the pick while it is ready and the new top is not materially faster
  // (the planner's switch threshold), so a level-up never flips the plan for a marginal gain.
  const running = input0.followed ? views.find((v) => v.method.id === input0.followed && v.status === 'READY') : undefined;
  const keep = running && top && running !== top && !losesTo(running.method, top.method, coinRate)
    && stays(goal, running.method, top.method, 1 / (1 - SWITCH_MARGIN));
  const pickV = keep ? running : top;
  const switched = running && top && !keep && running !== top ? ` Switched from ${running.method.name}: it is materially slower now.` : '';
  const said = (v: MethodView): MethodView => ({ ...v, reason: reasonFor(v, level) });
  const followedV = input0.followed ? views.find((v) => v.method.id === input0.followed && v !== pickV) ?? null : null;
  const isWeapon = (name: string) => gearPieceByName(name)?.slot === 'weapon';
  // Rates count the best weapon owned; one in the bag is not something to get first ("first: Bronze pickaxe" for Slayer tasks).
  const others = views.filter((v) => v !== pickV && v !== followedV).slice(0, 3)
    .map((v) => said({ ...v, missing: v.missing.filter((n) => !(isWeapon(n.label) && heldOf(state, n.label).presence === 'PRESENT')) }));
  const best = pickV;
  const quests = methodsFor(skill, methods).filter((m) => m.kind === 'quest' && m.from <= level && (m.to === null || level < m.to) && (mode === 'members' || !m.members));
  const forecast = buildPath(skill, level, target, input, best?.method ?? null, input0.methods ?? trainingMethods);
  const path = forecast.legs; if (input0.timeOnly) return { ...empty, path, time: forecast.time };
  if (forecast.handover) target = path[path.length - 1].toLevel;

  const xpNow = input.xp ?? xpForLevel(level);
  const xpLeft = Math.max(0, xpForLevel(target) - xpNow);
  let actionsLeft: number | null = null;
  const actionTarget = best ? path.find(l => l.fromLevel === level && l.method.id === best.method.id)?.toLevel ?? target : null;
  if (best?.method.xpa) {
    const legEnd = actionTarget ?? target;
    actionsLeft = Math.ceil(Math.max(0, xpForLevel(legEnd) - xpNow) / best.method.xpa);
  }
  const time = forecast.time;
  // Upgrade rates are for the current method only, not for later methods that may use another tool.
  const methodEnd = path.find(l => l.method.id !== best?.method.id)?.fromLevel ?? target;
  const methodXp = Math.max(0, xpForLevel(methodEnd) - xpNow);
  const upgradeMethod = best ? {
    ...best.method, upgrades: best.method.upgrades ?? combatUpgrades(best.method, skill, state, input, at => methodRate(best.method, skill, at, input)),
  } : undefined;
  // Reuse the method's acquisition allowance; a trip already needed for its kit is not charged twice.
  const allowance = atExchange(state) ? 0 : best ? Math.max(0, SETUP_HOURS - setupHours(best)) : SETUP_HOURS;
  const found = upgradeMethod ? toolUpgrade(upgradeMethod, (tool) => upgradeXp(tool, skill, mode, xpNow, methodXp, target), coinRate,
    (tool) => purchaseTripHours(best?.method.spot?.place, tool, input.prices, allowance), coinsOf(state).total) : null;
  // Coins known (bag and bank) and short of the price: said, so the suggestion is not read as affordable. Unknown coins: nothing is said.
  const cash = coinsOf(state).total;
  const kitCost = found && best ? requirementCost(preparationNeeds({ best, upgrade: found }, state, input.prices)
    // The offered tool replaces this requirement; do not reserve money for buying a second tool as well.
    .filter((n) => !(n.type === 'tool' && tools[n.skill].some((t) => t.tier === found.tool))
      && !(n.type === 'item' && nameKey(n.name) === nameKey(found.tool)))
    .map((n) => methodRequirement(n, state)), state, input.prices) : 0;
  const afterKit = cash !== null && kitCost !== null ? Math.max(0, cash - kitCost) : null;
  const upgrade = found ? { ...found, kitCost,
    ...(cash !== null && cash < found.price ? { short: Math.round(cash) }
      : afterKit !== null && afterKit < found.price ? { afterKit: Math.floor(afterKit) } : {}),
  } : null;
  // The weapon the upgrade replaces is not something to get first (a Bronze pickaxe beside "Buy a Zombie axe").
  const shown = best && upgrade && isWeapon(upgrade.tool) ? { ...best, missing: best.missing.filter(n => !isWeapon(n.label)) } : best;
  const reason = shown ? reasonFor(shown, level, upgrade) + switched : opensLater(methodsFor(skill, methods), level, mode, state) ?? 'The training engine has no method for this skill at this level and mode yet.';
  return {
    ...empty, target, ...(input.untilChange ? { next: forecast.handover ?? null } : {}), best: shown ? { ...shown, reason } : null, unlock: fasterBehindQuests(views, best), others, quests, path, xpLeft, actionsLeft, actionTarget, time, coins: forecast.coins, upgrade, reason,
    goalNeeds: (processingGoalNeeds(path, level, target, xpNow) ?? (skill === 'ranged' ? rangedGoalNeeds(path, state, xpNow, target, input.prices) : null)) ?? undefined,
    stockNeeds: trainingStockNeeds(path, skill, state, xpNow, input.prices),
    followed: followedV ? said(followedV) : null,
  };
}
