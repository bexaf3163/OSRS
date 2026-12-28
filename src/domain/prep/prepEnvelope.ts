// The state snapshot for the game: protocol 6 (POST /prep-plan). Before, the app sent the plugin five separate requests
// (the step, shopping, bank highlighting, gear advice, and the plan was counted in the app only for itself): between them the game
// screen showed now an arrow to a new step with the old list, now advice for the previous step. Now the app gathers everything
// that should be in the game into one message; the plugin applies it in one pass and only draws. The app decides:
// it has the bag, the bank, the prices, the steps ahead and the preparation plan (prepPlan.ts); the plugin has the live bag for instant ticks.
//
// The snapshot is complete: what is not in it (null) is cleared. The seq number grows; the plugin drops a late one. Pure functions:
// sending and retries are handled by bridge.tsx.

import type { ActiveStepPayload, GearHintPayload, NavTargetPayload, ShoppingPlanPayload } from '../../services/runeliteBridge';
import { kgText } from '../items/weight';
import type { PrepLine, PrepPlan, PrepPriority, PrepTiming, PrepWhere, Supply } from './prepPlan';
import type { Detour } from '../travel/detours';
import type { CandidateAction } from '../planning/contracts';
import type { AssignedVar } from '../../types';
import type { RecommendedTransport } from '../travel/transport';
import type { CleanupHintPayload } from './cleanupHint';
import type { FundingHintPayload } from '../economy/fundingHint';
import { makeWindow } from '../travel/windows';
import { workClicks, type Work, type WorkClicks } from '../economy/funding/work';
import { items as itemData, stepTitle } from '../../data';
import { nameKey } from '../items/itemKey';
import { clipText, hoursText } from '../text/format';

export const SNAPSHOT_VERSION = 6;

/** The limit of plan lines and texts is the same as in the plugin (PrepPlan.java): the plugin would reject the excess whole. */
export const MAX_PLAN_LINES = 48;
const MAX_LATER = 12;
const MAX_RECOVERY = 5;
const MAX_BLOCKERS = 4;
export const MAX_WITHDRAWALS = 12;
/** Purchases of a transport listed in the shop window (PrepPlan.RecommendedTransport.MAX_BUYS). */
export const MAX_BUYS = 8;

export interface PrepPlanPayload {
  stepId: string;
  score: { percent: number | null; verdict: 'READY' | 'NOT_READY' | 'UNKNOWN'; critical: number; important: number; optimizations: number; unknown: number };
  lines: { name: string; need: number; where: PrepWhere; priority: PrepPriority; timing: PrepTiming; supply?: Exclude<Supply, 'ENOUGH'>; action?: string; price?: string; unnote?: number; equip?: boolean; stock?: number; /** The shop, exchange or spawn the plan chose: a click on the line points there (plugin 2.317.0 and later). */ at?: NavTargetPayload }[];
  /** "Do not take now": what will be needed later. */
  later: string[];
  recovery?: { title: string; steps: string[] };
  weight?: string;
  slots?: string;
  blockers?: string[];
  /** A stop worth making on the way ("Detour: Buy Orange dye at ..."): the text, where the arrow leads when it is clicked in the game, and what it costs. */
  activeDetour?: { label: string; targetTile: { x: number; y: number; plane: number }; costTiles: number; actionType: string; text: string };
  /**
   * The readiness verdict (lib/readinessVerdict.ts, 2.62.0): the status and the next action in one sentence. Plugin 2.62.0+ puts it at the top of the
   * bank card and under the Advice tab; an older one ignores the field.
   */
  readiness?: { status: 'READY' | 'READY_CAUTIONS' | 'PREP_NEEDED' | 'NOT_MET' | 'UNKNOWN'; headline: string };
  /** What lies in the bank and is needed now or soon: the plugin frames it when the bank is open and lists it in the tips. itemId 0 means not known. */
  bankWithdrawals?: { itemId: number; itemName: string; quantity: number }[];
  /** The way that is not walking and is clearly shorter: the plugin shows one line, points at the first stop and frames the item to use. */
  recommendedTransport?: {
    type: string; destination: string; interactionId: number; interactionName?: string; item?: string; tile?: { x: number; y: number; plane: number }; text: string; chip?: string;
    /** What to click in the open travel window, a text of the plugin's Puzzle.java (plugin 2.324.0 and later). */
    window?: string;
    /** ready, check (what the app cannot see must be fine) or prepare (a stop first); and the line for the main card. Plugin 2.52+ draws them. */
    state?: string; summary?: string;
    /** What is short and where to get it, in words: the hint of the line. */
    prepare?: string;
    /** What to buy for it and where: plugin 2.53+ lists these in the shop and exchange windows. */
    buy?: { name: string; quantity: number; where: string }[];
  };
}

export interface BankTagsPayload {
  stageId: string;
  itemIds: number[];
}

export interface PrepEnvelope {
  v: typeof SNAPSHOT_VERSION;
  seq: number;
  step: ActiveStepPayload | null;
  shopping: ShoppingPlanPayload | null;
  bankTags: BankTagsPayload | null;
  gearHint: GearHintPayload | null;
  plan: PrepPlanPayload | null;
  /** The inventory cleanup lines for the game (plugin 2.61.0 and later; an older one ignores the field). Absent means none. */
  cleanup?: CleanupHintPayload;
  /** The running funding plan for the HUD (plugin 2.64.1 and later; an older one ignores the field). Absent means none. */
  funding?: FundingHintPayload;
  /** The committed Decision this snapshot carries out (v14); an older plugin ignores the field. Absent means none. */
  decision?: DecisionRefPayload;
  /** The runs that grow on their own (plugin 2.312.0 and later; an older one ignores the field). Absent means none. */
  runs?: RunHintPayload[];
}

/** One run of the Path page: readyAt in ms once its timer runs, every in minutes. */
export interface RunHintPayload {
  id: string;
  title: string;
  crop: string;
  every: number;
  text: string;
  readyAt?: number;
  places: { label: string; x: number; y: number; plane: number }[];
  /** The bag of the run and the patches to outline (plugin 2.325.0 and later). */
  each?: { name: string; count: number }[]; tools?: string[]; objects?: number[];
  /** What to do at a place (plugin 2.326.0 and later). */
  here?: string;
}

/** Which committed Decision the snapshot belongs to: its action and objective. Freshness stays with `seq`. */
export interface DecisionRefPayload {
  id: string;
  objectiveId: string;
  /** The action's title, shown in the game when the action has no route step (a quest-journal check); since 2.82.7. */
  title?: string;
  /** Coins to earn or an item to fetch before the step in the game goes on (plugin 2.312.0 and later): the card leads with the title. */
  first?: { stepId: string; why?: string; place?: { label: string; x: number; y: number; plane: number }; /** The money method's own steps and what it clicks (plugin 2.315.0 and later). */ steps?: string[]; /** The product in the window of the work (plugin 2.324.0 and later). */ window?: string; clicks?: WorkClicks };
  /** The objective after this one, with both times (plugin 2.313.0 and later); absent for a step of another quest. */
  after?: string;
  /** The items every open step needs, counted by plugins that know the field (decisionWatch). */
  watch?: string[];
  /** What to read of each started quest, by its first step (plugin 2.318.0 and later): the planner then knows the stage of all of them. */
  quests?: Record<string, AssignedVar[]>;
}

/** As many as the plugin takes (PrepEnvelope.java). */
const MAX_FIRST_STEPS = 8;

/** Purchases and withdrawals are rows of the card itself; coins to earn and an item to fetch lead it. */
export function firstAction(action: CandidateAction | undefined, stepId: string | undefined, method?: Work): DecisionRefPayload['first'] {
  if (!action || !stepId || (action.kind !== 'EARN' && action.kind !== 'GATHER')) return undefined;
  const to: { x: number; y: number; plane?: number; label?: string } | undefined = action.destination ?? method?.spot, why = (action.kind === 'EARN' || method) && action.reasons[0];
  // "Get Spade for free: Draynor Manor" ends with its place.
  const made = method?.family === 'production' || method?.family === 'processing' ? (method.outputs ?? []).map((o) => o.item.name).filter((n) => n !== 'Coins') : [];
  // "Spade, Rake in your bag": what is fetched lies there on the ground, unless someone gives it.
  const fetched = action.kind === 'GATHER' ? action.completionEvidence[0]?.predicate?.match(/^(.+) in your bag$/)?.[1]?.split(', ').slice(0, 8) : undefined;
  const clicks = fetched ? { ...method?.clicks, loot: fetched } : workClicks(method);
  return { stepId, ...(made.length ? { window: makeWindow(made.join('|')) } : {}), ...(clicks ? { clicks } : {}), ...(method ? { steps: method.guide.slice(0, MAX_FIRST_STEPS).map((g) => clipText(g.text)) } : {}), ...(why ? { why: clipText(why) } : {}), ...(to ? { place: { label: clipText(to.label ?? action.title.split(': ').at(-1)!), x: to.x, y: to.y, plane: to.plane ?? 0 } } : {}) };
}

const about = (minutes: number | null) => minutes === null ? '' : `about ${hoursText(Math.max(5, Math.round(minutes / 5) * 5) / 60)}`;

/** "Witch's House (about 25 min), after Doric's Quest (about 10 min left)": the card's closed Next line shows only its start. */
export function afterText([now, next]: readonly { title: string; minutes: number | null }[]): string | undefined {
  if (!now || !next) return undefined;
  const left = about(now.minutes), takes = about(next.minutes);
  return clipText(`${next.title}${takes && ` (${takes})`}, after ${now.title}${left && ` (${left} left)`}`);
}

const countOf = (l: Pick<PrepLine, 'name' | 'count' | 'unit'>) => (l.unit === 'dose' ? `${l.name} (${l.count} ${l.count === 1 ? 'dose' : 'doses'})` : l.count > 1 ? `${l.name} ×${l.count}` : l.name);

/** The weight text for the game: what to leave in the bank and what that gives. Empty means nothing to advise. */
export function weightText(plan: PrepPlan): string | undefined {
  const w = plan.weight;
  if (w.level === 'NONE' || !w.items.length) return undefined;
  const names = w.items.slice(0, 3).map((i) => `${i.name}${i.count > 1 ? ` ×${i.count}` : ''}`).join(', ');
  const more = w.items.length > 3 ? ` and ${w.items.length - 3} more` : '';
  const head = w.level === 'HEAVY' ? 'Deposit in the bank' : 'You can leave in the bank';
  const effect = w.current !== null && w.after !== null
    ? ` (${kgText(w.current)} → ${kgText(Math.max(0, w.after))}${w.ratio !== null && w.ratio >= 1.05 ? `, running lasts ~${(Math.round(w.ratio * 10) / 10).toLocaleString('en-US')}x longer` : ''})`
    : ` (−${kgText(w.saving)})`;
  return clipText(`${head}: ${names}${more}${effect}`);
}

/** The bag will not hold everything at once: what to do. Empty means it fits or is unknown. */
export function slotsText(plan: PrepPlan): string | undefined {
  const over = plan.slots.over;
  if (over <= 0) return undefined;
  return clipText(`It will not all fit at once: ${over} ${over === 1 ? 'slot' : 'slots'} too many. Take what the step needs, the rest later`);
}

/** The recovery mode for the game: the heading and the points in order. */
export function recoveryPayload(plan: PrepPlan): PrepPlanPayload['recovery'] | undefined {
  const rec = plan.recovery;
  if (!rec) return undefined;
  const r = rec.recovery;
  const far = r.distance !== null ? ` (~${r.distance} tiles)` : '';
  const title = r.reason === 'DEATH' ? `You died: ${stepTitle(plan.stepId)} is far away${far}` : `You are in Lumbridge: ${stepTitle(plan.stepId)} is far away${far}`;
  const steps = rec.steps.slice(0, MAX_RECOVERY).map((s) => clipText(s.detail ? `${s.label} — ${s.detail}` : s.label));
  return steps.length ? { title: clipText(title), steps } : undefined;
}

let idByName: Map<string, number> | null = null;
/** The game item id by name, from the project's item database; 0 when the item is not in it. */
function itemIdOf(name: string): number {
  if (!idByName) idByName = new Map(itemData.map((i) => [nameKey(i.nameEn), i.id]));
  return idByName.get(nameKey(name)) ?? 0;
}

/** The items the plan says to take out of the bank (needed now or soon): so a stop at a bank is for something. */
export function bankWithdrawalsOf(plan: Pick<PrepPlan, 'lines'>): NonNullable<PrepPlanPayload['bankWithdrawals']> {
  // A potion is taken as the exact potions that hold the doses (2 × Strength potion(4), 1 × Strength potion(3)), never "×8" of one size.
  const pieces = plan.lines
    .filter((l) => l.where === 'BANK' && (l.timing === 'NOW' || l.timing === 'SOON'))
    .flatMap((l) => (l.itemTake?.length ? l.itemTake.map(item => ({ name: item.name, quantity: item.count })) : l.foodTake?.length ? l.foodTake.map(item => ({ name: item.name, quantity: item.count })) : l.unit === 'dose' && l.potions?.length
      ? l.potions.map((p) => ({ name: p.name, quantity: p.count }))
      : [{ name: l.name, quantity: l.toGet ?? l.count }]));
  const grouped = new Map<string, { name: string; quantity: number }>();
  for (const piece of pieces) {
    const key = nameKey(piece.name);
    const row = grouped.get(key) ?? { name: piece.name, quantity: 0 };
    row.quantity += piece.quantity;
    grouped.set(key, row);
  }
  return [...grouped.values()]
    .slice(0, MAX_WITHDRAWALS)
    .map((w) => ({ itemId: itemIdOf(w.name), itemName: clipText(w.name, 60), quantity: Math.max(1, Math.min(w.quantity, 10_000_000)) }));
}

export interface PlanExtras {
  detour?: Detour | null;
  transport?: RecommendedTransport | null;
  readiness?: { status: NonNullable<PrepPlanPayload['readiness']>['status']; headline: string } | null;
  /** The game tells that the membership of a Members plan has ended. */
  membershipOver?: boolean;
}

/** What the coins you have buy of the step's purchases now, kept in the step's own proportions (13 gold bars to 13 diamonds), so nobody counts at the exchange. */
export function coinsCover(plan: Pick<PrepPlan, 'lines' | 'coins'>): string | undefined {
  const buys = plan.lines.filter((l) => l.timing === 'NOW' && l.action?.kind === 'BUY' && (l.action.price ?? 0) > 0 && l.count > 0);
  const setCost = buys.reduce((sum, l) => sum + l.count * l.action!.price!, 0);
  const have = plan.coins.have ?? 0;
  // A whole-goal stock target already sizes the purchase; spending every coin would contradict it.
  if (!buys.length || have < setCost || buys.some((l) => l.stock)) return undefined;
  const pieces = buys.map((l) => `${Math.floor((have / setCost) * l.count).toLocaleString('en-US')} ${l.name}`);
  return `your ${have.toLocaleString('en-US')} coins buy ${pieces.join(' + ')}`;
}

/** The main-card line is at most two lines of the game card; the rest is in the hint. */
const MAX_SUMMARY = 160;

/** The preparation plan in the form the plugin draws: without the excess and within its checks. */
export function planPayload(plan: PrepPlan, extras: PlanExtras = {}): PrepPlanPayload {
  const { detour, transport, readiness, membershipOver } = extras;
  // What the plan takes out of the bank, and what the recommended way needs from it (its runes, its tablet): framed together when the bank is open.
  const withdrawals = bankWithdrawalsOf(plan);
  for (const w of transport?.prepare?.withdraw ?? []) {
    if (withdrawals.length >= MAX_WITHDRAWALS || withdrawals.some((x) => nameKey(x.itemName) === nameKey(w.name))) continue;
    withdrawals.push({ itemId: itemIdOf(w.name), itemName: clipText(w.name, 60), quantity: Math.max(1, Math.min(w.quantity, 10_000_000)) });
  }
  const cover = coinsCover(plan);
  const lines = plan.lines
    .filter((l) => l.timing !== 'LATER')
    .slice(0, MAX_PLAN_LINES)
    .map((l) => ({
      name: clipText(l.name),
      need: Math.max(0, Math.min(l.count, 10_000_000)),
      where: l.where,
      ...(l.equip ? { equip: true } : {}),
      priority: l.priority,
      timing: l.timing,
      ...(l.supply && l.supply !== 'ENOUGH' ? { supply: l.supply } : {}),
      ...(l.action ? { action: clipText(l.action.kind === 'BUY' && cover ? `${l.action.label}; ${cover}` : l.action.label, 120) } : {}),
      ...(l.marketPrice ? { price: clipText(l.marketPrice.text, 120) } : {}),
      ...(l.unnote ? { unnote: l.unnote } : {}),
      ...(l.stock ? { stock: Math.min(l.stock, 10_000_000) } : {}),
      ...(l.where !== 'BANK' && l.action?.nav ? { at: l.action.nav } : {}),
    }));
  const weight = weightText(plan);
  const slots = slotsText(plan);
  const recovery = membershipOver ? { title: 'Your membership is over', steps: ['The plan still leads to quests and places for members', 'Switch it to Free in the app'] } : recoveryPayload(plan);
  const s = plan.score;
  return {
    stepId: plan.stepId,
    score: { percent: s.percent, verdict: s.verdict, critical: s.critical, important: s.important, optimizations: s.optimizations, unknown: s.unknown },
    lines,
    later: plan.later.slice(0, MAX_LATER).map((l) => clipText(countOf(l), 60)),
    ...(recovery ? { recovery } : {}),
    ...(weight ? { weight } : {}),
    ...(slots ? { slots } : {}),
    ...(readiness ? { readiness: { status: readiness.status, headline: clipText(readiness.headline) } } : {}),
    ...(detour ? {
      activeDetour: {
        label: clipText(detour.stop.label, 60), targetTile: { x: detour.stop.x, y: detour.stop.y, plane: detour.stop.plane },
        costTiles: Math.max(0, Math.round(detour.extraTiles)), actionType: detour.actionType, text: clipText(detour.text),
      },
    } : {}),
    ...(withdrawals.length ? { bankWithdrawals: withdrawals } : {}),
    ...(transport ? {
      recommendedTransport: {
        type: transport.type, destination: clipText(transport.destination, 60), interactionId: transport.interactionId,
        ...(transport.interactionName ? { interactionName: clipText(transport.interactionName, 60) } : {}),
        ...(transport.item ? { item: clipText(transport.item, 60) } : {}),
        ...(transport.window ? { window: transport.window } : {}),
        ...(transport.tile ? { tile: { x: transport.tile.x, y: transport.tile.y, plane: transport.tile.plane } } : {}),
        text: clipText(transport.text),
        ...(transport.chip ? { chip: clipText(transport.chip, 60) } : {}),
        ...(transport.state ? { state: transport.state } : {}),
        ...(transport.summary ? { summary: clipText(transport.summary, MAX_SUMMARY) } : {}),
        ...(transport.prepare ? { prepare: clipText(transport.prepare.text) } : {}),
        ...(transport.prepare?.buy.length ? { buy: transport.prepare.buy.slice(0, MAX_BUYS).map((b) => ({ name: clipText(b.name, 60), quantity: Math.max(1, Math.min(b.quantity, 10_000_000)), where: clipText(b.where, 60) })) } : {}),
      },
    } : {}),
    ...(plan.blockers.length ? { blockers: plan.blockers.slice(0, MAX_BLOCKERS).map((b) => clipText(b.detail ? `${b.label} — ${b.detail}` : b.label)) } : {}),
  };
}

export interface SnapshotParts {
  step: ActiveStepPayload | null;
  /** App-local override; the wire still uses the ordinary step contract. The quest step is retained for return. */
  trainingStep?: ActiveStepPayload | null;
  shopping: ShoppingPlanPayload | null;
  bankTags: BankTagsPayload | null;
  gearHint: GearHintPayload | null;
  plan: PrepPlanPayload | null;
  /** The inventory cleanup advice for the bag (lib/cleanupHint.ts). */
  cleanup?: CleanupHintPayload | null;
  /** The running funding plan (lib/fundingHint.ts). */
  funding?: FundingHintPayload | null;
  decision?: DecisionRefPayload | null;
  /** The runs of the Path page (RunSync). */
  runs?: RunHintPayload[];
}

export const EMPTY_PARTS: SnapshotParts = { step: null, shopping: null, bankTags: null, gearHint: null, plan: null };

/** The number of the next snapshot: it grows between app launches too (by the clock), so that the plugin does not take a new one for a late one. */
export function nextSeq(prev: number, now = Date.now()): number {
  return Math.max(prev + 1, now);
}

export function buildEnvelope(parts: SnapshotParts, seq: number): PrepEnvelope {
  // The app advances the skill session from live levels; it must never mark a synthetic ID in quest progress.
  const step = parts.trainingStep === undefined ? parts.step : parts.trainingStep ? { ...parts.trainingStep, completionTrigger: undefined } : null;
  return {
    v: SNAPSHOT_VERSION,
    seq,
    step,
    shopping: parts.shopping && parts.shopping.items.length ? parts.shopping : null,
    // An empty list highlights nothing, as "cleared".
    bankTags: parts.bankTags && parts.bankTags.itemIds.length ? parts.bankTags : null,
    gearHint: parts.gearHint,
    // The plugin will not apply a plan from another step; we do not send the excess either.
    plan: parts.plan && (!step || parts.plan.stepId === step.stepId) ? parts.plan : null,
    // The same: an app with nothing to clean sends the snapshot an older plugin knows, byte for byte.
    ...(parts.cleanup && (parts.cleanup.lines.length || parts.cleanup.use) ? { cleanup: parts.cleanup } : {}),
    // The same: no plan running, no field.
    ...(parts.funding ? { funding: parts.funding } : {}),
    ...(parts.decision ? { decision: parts.decision } : {}),
    ...(parts.runs?.length ? { runs: parts.runs } : {}),
  };
}

/** What the snapshot contains in substance, without the number: the same is not sent a second time. */
export function envelopeKey(parts: SnapshotParts): string {
  const e = buildEnvelope(parts, 0);
  return JSON.stringify({ ...e, seq: 0 });
}
