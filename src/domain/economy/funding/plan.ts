// A funding plan: the temporary detour that raises the coins a route step is short of. It is a small state machine over a list of sub-steps, and it never touches
// the route: the step it was started for (`sourceStepId`) stays open, its progress is not changed, and when the plan ends - done, cancelled or replaced - the
// route is exactly where it was. Nothing in this file can complete, reorder or rename a route step.
//
// A sub-step advances only on something the game can show:
//   travel  - the player stands near the place (arriving finishes the travel, and only the travel);
//   perform - the items the work should have produced are in the bag, or the player says it is done;
//   bank    - the player stands at the bank and the produced items have left the bag (a move to the bank is not income);
//   sell    - the coins have risen by most of what the sale should bring, or the player confirms;
//   restock - the supplies the route wanted are in the bag, or the player confirms.
// Arrival is never "done", a loot value is never a sale, and what cannot be seen is asked of the player: the sub-step says "confirm" instead of guessing.
// The plan belongs to one character; another character's plan is never applied.

import { nameKey } from '../../items/itemKey';
import type { FundingAssessment, FundingOption } from './assess';
import { goalText, type MoneyGoal } from './browse';
import type { MethodEvaluation } from './evaluate';
import type { FundingSnapshot } from './snapshot';
import type { FundingMethod, GuideKind, Place } from './types';
import { STORAGE_KEYS } from '../../persistence/storageKeys';

export type PlanStatus = 'ACTIVE' | 'PAUSED' | 'CANCELLED' | 'DONE';

export type Detect =
  | { type: 'near'; place: Place; radius: number }
  | { type: 'bagAtLeast'; item: string; qty: number; /** What each unit uses up; absent on older plans. */ materials?: string[] }
  | { type: 'slotsFree'; slots: number }
  | { type: 'bagAtMost'; item: string; qty: number; near: Place }
  | { type: 'coinsRise'; by: number }
  | { type: 'manual' };

export interface SubStep {
  id: string;
  kind: GuideKind | 'resume';
  text: string;
  place?: Place;
  detect: Detect;
  /** What the sub-step is working towards, for the progress line ("27 Cowhide"). */
  goal?: { item: string; qty: number };
  /** Per-batch supplies, used to refresh ownership when a repeated trip starts. */
  preparation?: { inputs: { name: string; qty: number }[]; tools: string[]; unknownTools: boolean; bank: Place };
  done: boolean;
  doneAt?: number;
  doneBy?: 'observed' | 'manual';
}

export interface FundingPlanState {
  v: 1;
  /** Unique per start: "earn:cows-cowhide@1792000000000". */
  id: string;
  /** Raised when the plan is changed while it runs (a new target); the game and the app compare it. */
  version: number;
  character: string;
  optionId: string;
  kind: FundingOption['kind'];
  methodId?: string;
  title: string;
  sourceStepId: string;
  target: { required: number; gap: number; liquidAtStart: number | null; /** The coins at the start included the bank, so a later count is comparable. */ completeAtStart?: boolean };
  /** Items that must stay out of any sale while the plan runs (the route's reserve, copied at the start). */
  reserved: { name: string; qty: number }[];
  status: PlanStatus;
  startedAt: number;
  updatedAt: number;
  pausedAt?: number;
  active: number;
  subSteps: SubStep[];
  /** What the bag held and the coins at the start of the sub-step in progress, to tell what the work changed. */
  baseline: { bagCoins: number | null; bag: Record<string, number>; /** Absent on older plans; null when bag and bank could not both be checked. */ totalCoins?: number | null; /** Bag slots in use. */ slots?: number | null };
  /** The share of a full trip this one brought: a full bag or burnt food ends it early. */
  tripShare?: number;
  /** Seconds of actual work, counted only while a perform sub-step is active and the game is reporting. */
  workSeconds: number;
  lastTickAt: number;
  /** The expected net proceeds the sale should bring, for the sell sub-step's detection and the "estimated" label. */
  expectedNet: number;
  /** Started from the Money section (2.71): the goal the player chose. Absent for a plan started from a step's coin card. */
  goal?: MoneyGoal;
  /** An open session: coins never end it, only the player does. */
  openEnded?: boolean;
  /**
   * The sub-steps of one trip (the way there to the sale), repeated while the coins are still short (2.71): a goal larger than a trip's worth is reached
   * trip by trip instead of being sent to the restock with too few coins. Absent for plans that are one pass (gathering, a sale, a cheaper supply).
   */
  loop?: { from: number; to: number };
  /** Trips started, the first included. */
  trips?: number;
}

/** Where the Grand Exchange is: the place to sell and to buy. */
export const GRAND_EXCHANGE: Place = { x: 3165, y: 3490, plane: 0, label: 'Grand Exchange' };

/** The radius of "near" for arriving at a place: a few steps, any floor mismatch is not near. */
export const NEAR_TILES = 20;
/** The coins must rise by this share of the expected proceeds before a sale is taken as made. */
export const SALE_SHARE = 0.6;
const BAG_SLOTS = 28;
/** Time between two reports longer than this is a pause (a disconnect, a sleep), not work. */
export const MAX_GAP_SECONDS = 45;
/** A plan older than this is stale and is dropped on load. */
export const STALE_AFTER_MS = 3 * 24 * 3600_000;

const bagCount = (snap: FundingSnapshot, name: string): number => {
  if (!snap.bag) return -1;
  const k = nameKey(name);
  return snap.bag.filter((b) => nameKey(b.name) === k).reduce((s, b) => s + b.count, 0);
};

const near = (snap: FundingSnapshot, place: Place, radius: number): boolean => {
  const p = snap.position;
  return Boolean(p) && p!.plane === place.plane && Math.max(Math.abs(p!.x - place.x), Math.abs(p!.y - place.y)) <= radius;
};

function baselineOf(snap: FundingSnapshot): FundingPlanState['baseline'] {
  const bag: Record<string, number> = {};
  for (const b of snap.bag ?? []) bag[nameKey(b.name)] = (bag[nameKey(b.name)] ?? 0) + b.count;
  return { bagCoins: snap.coins.bag, bag, totalCoins: snap.liquid.complete ? snap.liquid.amount : null, slots: snap.bagSlots };
}

// ---------------------------------------------------------------------------
// Building a plan from an option

const per = (o: FundingMethod['outputs'][number]) => o.qty * (o.chance ? o.chance[0] / o.chance[1] : 1);

/** What each unit of the work uses up, so its end ends the trip. Doses change the name as they are drunk. */
const materialsOf = (method: FundingMethod): string[] =>
  method.inputs.filter((i) => i.item.id !== 995 && per(i) >= 0.5 && !/\(\d+\)$/.test(i.item.name)).map((i) => i.item.name);

/** The product the work is counted by: the item a unit of the activity yields most of, and how many of it a unit yields on average. Coins are not a product. */
export function mainOutputOf(method: FundingMethod): { name: string; perUnit: number } | null {
    const best = method.outputs.filter((o) => o.item.id !== 995).sort((a, b) => per(b) - per(a))[0];
  return best ? { name: best.item.name, perUnit: per(best) } : null;
}

/** What the sub-steps need of the shortfall: the coins still short (null - none in particular) and what the spare items would bring. */
interface Shortfall { gap: number | null; surplusNet: number }

interface Built { steps: SubStep[]; expectedNet: number; loop?: { from: number; to: number } }

function subSteps(option: FundingOption, assessment: Shortfall, method: FundingMethod | undefined, slotsUsed: number | null, tail = true): Built {
  const GE = GRAND_EXCHANGE;
  const steps: SubStep[] = [];
  const add = (s: Omit<SubStep, 'done'>) => steps.push({ ...s, done: false });

  if (option.kind === 'SELL_SURPLUS') {
    const net = assessment.surplusNet;
    add({ id: 'travel', kind: 'travel', text: 'Go to the Grand Exchange.', place: GE, detect: { type: 'near', place: GE, radius: NEAR_TILES } });
    add({ id: 'sell', kind: 'sell', text: 'Sell your spare items.', place: GE, detect: { type: 'coinsRise', by: Math.floor(Math.min(net, assessment.gap ?? net) * SALE_SHARE) } });
    add({ id: 'resume', kind: 'resume', text: 'Back to your step.', detect: { type: 'manual' } });
    return { steps, expectedNet: net };
  }

  if (option.kind === 'CHEAPER_SUPPLY' && option.cheaper) {
    const c = option.cheaper;
    add({ id: 'restock', kind: 'restock', text: `Buy ${c.pieces} ${c.to} instead of ${c.from}.`, place: GE, detect: { type: 'bagAtLeast', item: c.to, qty: c.pieces }, goal: { item: c.to, qty: c.pieces } });
    add({ id: 'resume', kind: 'resume', text: 'Back to your step.', detect: { type: 'manual' } });
    return { steps, expectedNet: 0 };
  }

  if (!method) {
    add({ id: 'resume', kind: 'resume', text: 'Back to your step.', detect: { type: 'manual' } });
    return { steps, expectedNet: 0 };
  }

  const e = option.evaluation;
  const main = mainOutputOf(method);
  const units = Math.max(1, Math.min(e?.preparation?.units ?? e?.unitsPerTrip ?? 1, 1000));
  const goalQty = main ? Math.max(1, Math.floor(units * main.perUnit)) : 0;
  const gather = option.kind === 'SELF_GATHER';
  const tool = method.requirements.find((r) => r.kind === 'item' && r.role === 'tool');
  const buyTools = e?.preparation?.tools.filter(t => !t.owned && !t.unknown && t.cost > 0) ?? [];
  if (buyTools.length || (tool && e && e.upfront.setup > 0)) {
    const names = buyTools.length ? buyTools.map(t => t.name).join(', ') : tool?.kind === 'item' ? tool.any.map(t => t.name).join(' or ') : 'the required tool';
    add({ id: 'prepare-tool', kind: 'prepare', text: `Get ${names} (about ${e!.upfront.setup} gp).`, place: GE, detect: { type: 'manual' } });
  }
  const inputs = e?.preparation?.inputs ?? [];
  const needsInputs = inputs.length > 0 || method.inputs.some(i => i.item.id !== 995);
  if (needsInputs || tool) {
    const supplies = inputs.map(i => `${i.qty} ${i.name}${i.missing > 0 ? ` (use ${i.owned} you own; buy ${i.missing})` : ' (use what you own)'}`).join(', ');
    const takeTools = e?.preparation?.tools.filter(t => t.owned && t.name).map(t => t.name).join(', ');
    const unknownTools = e?.preparation?.tools.some(t => t.unknown);
    const text = supplies ? `Prepare ${supplies}${takeTools ? `; take ${takeTools}` : ''}${unknownTools ? '; open the bank to check your tool' : ''}.`
      : method.guide.find((g) => g.kind === 'prepare')?.text ?? 'Take what you need from the bank.';
    add({ id: 'prepare', kind: 'prepare', text, place: inputs.some(i => i.missing > 0) ? GE : method.bank, detect: { type: 'manual' },
      ...(inputs.length ? { preparation: { inputs: inputs.map(({ name, qty }) => ({ name, qty })), tools: e?.preparation?.tools.filter(t => t.owned && t.name).map(t => t.name!) ?? [], unknownTools: !!unknownTools, bank: method.bank } } : {}),
    });
  }
  else if (slotsUsed !== null && BAG_SLOTS - slotsUsed < method.trip.bagSlots) {
    const slots = method.trip.bagSlots;
    add({ id: 'make-room', kind: 'prepare', text: `Bank what you carry: the loot needs ${slots} free slots.`, place: method.bank, detect: { type: 'slotsFree', slots } });
  }
  add({ id: 'travel', kind: 'travel', text: method.guide.find((g) => g.kind === 'travel')?.text ?? `Go to ${method.spot.label}.`, place: method.spot, detect: { type: 'near', place: method.spot, radius: NEAR_TILES } });
  add({
    id: 'perform', kind: 'perform', text: method.guide.find((g) => g.kind === 'perform')?.text ?? 'Do the work.', place: method.spot,
    detect: main ? { type: 'bagAtLeast', item: main.name, qty: goalQty, materials: materialsOf(method) } : { type: 'manual' }, ...(main ? { goal: { item: main.name, qty: goalQty } } : {}),
  });
  if (!gather) {
    add({ id: 'bank', kind: 'bank', text: method.guide.find((g) => g.kind === 'bank')?.text ?? 'Bank the loot.', place: method.bank, detect: main ? { type: 'bagAtMost', item: main.name, qty: Math.floor(goalQty * 0.1), near: method.bank } : { type: 'manual' } });
    add({ id: 'sell', kind: 'sell', text: method.guide.find((g) => g.kind === 'sell')?.text ?? 'Sell at the Grand Exchange.', place: GE, detect: { type: 'coinsRise', by: 0 } });
  }
  if (tail) {
    add({ id: 'restock', kind: 'restock', text: 'Buy the supplies you were short of.', place: GE, detect: { type: 'manual' } });
    add({ id: 'resume', kind: 'resume', text: 'Back to your step.', detect: { type: 'manual' } });
  }
  const expectedNet = e ? Math.round(Math.max(0, e.perUnit.net) * units) : 0;
  // The sale is taken as made when the coins have risen by most of what this trip should bring.
  const sell = steps.find((s) => s.id === 'sell');
  if (sell) sell.detect = { type: 'coinsRise', by: Math.floor(Math.min(expectedNet, assessment.gap ?? expectedNet) * SALE_SHARE) };
  // Consumed inputs must be prepared again on each trip; reusable tools are bought only once.
  const from = steps.findIndex((s) => s.id === (needsInputs ? 'prepare' : 'travel'));
  const to = steps.findIndex((s) => s.id === 'sell');
  return { steps, expectedNet, ...(from >= 0 && to > from ? { loop: { from, to } } : {}) };
}

export function startPlan(assessment: FundingAssessment, option: FundingOption, snap: FundingSnapshot, method: FundingMethod | undefined, now: number): FundingPlanState | null {
  if (!snap.character || assessment.state !== 'SHORT' || assessment.gap === null) return null;
  if (option.kind === 'EARN' || option.kind === 'SELF_GATHER') {
    const prefix = option.kind === 'EARN' ? 'earn:' : 'gather:';
    if (!method || !option.evaluation?.eligible || option.evaluation.method.id !== method.id || option.id !== prefix + method.id) return null;
  }
  const built = subSteps(option, { gap: assessment.gap, surplusNet: assessment.budget.surplus.net }, method, snap.bagSlots);
  const steps = built.steps;
  const reserved = [...snap.protections.values()].filter((p) => Number.isFinite(p.qty) && p.qty > 0).map((p) => ({ name: p.name, qty: p.qty }));
  const plan: FundingPlanState = {
    v: 1, id: `${option.id}@${now}`, version: 1, character: snap.character, optionId: option.id, kind: option.kind,
    ...(method ? { methodId: method.id } : {}), title: option.title, sourceStepId: assessment.stepId,
    target: { required: assessment.required, gap: assessment.gap, liquidAtStart: snap.liquid.amount, completeAtStart: snap.liquid.complete },
    reserved, status: 'ACTIVE', startedAt: now, updatedAt: now, active: 0, subSteps: steps,
    baseline: baselineOf(snap), workSeconds: 0, lastTickAt: now, expectedNet: built.expectedNet,
    ...(built.loop ? { loop: built.loop, trips: 1 } : {}),
  };
  return settle(plan, snap, now);
}

/**
 * A plan started from the Money section (2.71): one earning method toward the goal the player chose. The same sub-steps and the same detection as a plan
 * started from a step's coin card, so the app, the arrow and the game panel follow it the same way. "More coins" counts only coins made after the start
 * (unsold loot is not coins); an open session ends when the player stops it. The route is not touched: `stepId` is the step to go back to.
 */
export function startMethodPlan(e: MethodEvaluation, goal: MoneyGoal, stepId: string, snap: FundingSnapshot, now: number): FundingPlanState | null {
  if (!e.eligible || goalBlocker(goal, snap)) return null;
  const liquid = snap.liquid.amount;
  const gap = goal.kind === 'open' ? null : goal.coins;
  const required = goal.kind === 'open' ? 0 : (liquid as number) + goal.coins;
  const option: FundingOption = {
    kind: 'EARN', id: `earn:${e.method.id}`, title: e.method.title, detail: goalText(goal), closes: gap ?? 0, confidence: e.confidence, minutes: e.minutes, evaluation: e,
  };
  // Supplies to buy and a step to go back to only when the goal is that step's shortfall; "more coins" and an open session are trips until stopped.
  const built = subSteps(option, { gap, surplusNet: 0 }, e.method, snap.bagSlots, goal.kind === 'shortfall');
  const reserved = [...snap.protections.values()].filter((p) => Number.isFinite(p.qty) && p.qty > 0).map((p) => ({ name: p.name, qty: p.qty }));
  const plan: FundingPlanState = {
    v: 1, id: `${option.id}@${now}`, version: 1, character: snap.character!, optionId: option.id, kind: 'EARN', methodId: e.method.id, title: e.method.title,
    sourceStepId: stepId, target: { required, gap: gap ?? 0, liquidAtStart: liquid, completeAtStart: snap.liquid.complete },
    reserved, status: 'ACTIVE', startedAt: now, updatedAt: now, active: 0, subSteps: built.steps,
    baseline: baselineOf(snap), workSeconds: 0, lastTickAt: now, expectedNet: built.expectedNet, goal, ...(goal.kind === 'open' ? { openEnded: true } : {}),
    ...(built.loop ? { loop: built.loop, trips: 1 } : {}),
  };
  return settle(plan, snap, now);
}

/**
 * Why a goal cannot be started now, in one sentence; null - it can. "More coins" counts the coins in hand against the coins at the start, so it needs
 * the bank's coins too (a bank opened later would otherwise read as coins made). An open session counts nothing and needs only the character.
 */
export function goalBlocker(goal: MoneyGoal, snap: FundingSnapshot): string | null {
  if (!snap.character) return snap.connected ? 'Log in to the game first.' : 'Connect RuneLite and log in to start.';
  if (goal.kind === 'open') return null;
  if (snap.liquid.amount === null) return 'Your coins are not known yet.';
  if (goal.kind === 'amount' && !snap.liquid.complete) return 'Open your bank once, so the coins you make can be counted.';
  if (!(goal.coins > 0)) return 'Choose how many coins.';
  return null;
}

// ---------------------------------------------------------------------------
// Observing

/** The work cannot go on short of its goal: the bag filled up, or a material it started with ran out. */
function tripOver({ baseline }: FundingPlanState, materials: string[] | undefined, snap: FundingSnapshot): boolean {
  if (!materials) return false;
  const filled = snap.bagSlots === BAG_SLOTS && (!materials.length || (baseline.slots ?? BAG_SLOTS) < BAG_SLOTS);
  return filled || materials.some((m) => (baseline.bag[nameKey(m)] ?? 0) > 0 && bagCount(snap, m) === 0);
}

function detected(plan: FundingPlanState, s: SubStep, snap: FundingSnapshot): boolean {
  const d = s.detect;
  switch (d.type) {
    case 'near': return near(snap, d.place, d.radius);
    case 'bagAtLeast': {
      const n = bagCount(snap, d.item);
      return n >= 0 && (n >= d.qty || (n > 0 && tripOver(plan, d.materials, snap)));
    }
    case 'slotsFree': return snap.bagSlots !== null && BAG_SLOTS - snap.bagSlots >= d.slots;
    case 'bagAtMost': {
      const n = bagCount(snap, d.item);
      return n >= 0 && n <= d.qty && near(snap, d.near, NEAR_TILES);
    }
    case 'coinsRise': {
      const was = plan.baseline.totalCoins;
      return d.by > 0 && was !== null && was !== undefined && snap.liquid.complete && snap.liquid.amount !== null && snap.liquid.amount - was >= d.by * (plan.tripShare ?? 1);
    }
    case 'manual': return false;
  }
}

/** The next sub-step starts from what the game shows now. */
function advanceTo(plan: FundingPlanState, index: number, snap: FundingSnapshot): FundingPlanState {
  const goal = plan.subSteps[plan.active]?.goal;
  if (goal && index > plan.active) {
    const n = bagCount(snap, goal.item);
    plan = { ...plan, tripShare: n > 0 ? Math.min(1, n / goal.qty) : 1 };
  }
  const prep = plan.subSteps[index]?.preparation;
  if (!prep) return { ...plan, active: index, baseline: baselineOf(snap) };
  let buy = false;
  const supplies = prep.inputs.map(i => {
    const h = snap.held(i.name);
    const reserve = snap.protections.get(nameKey(i.name))?.qty ?? 0;
    const have = h.total === null ? null : Math.min(i.qty, Math.max(0, h.total - reserve));
    if (have !== null && have < i.qty) buy = true;
    return `${i.qty} ${i.name}${have === null ? ' (open the bank to check)' : have < i.qty ? ` (use ${have} you own; buy ${i.qty - have})` : ' (use what you own)'}`;
  }).join(', ');
  const text = `Prepare ${supplies}${prep.tools.length ? `; take ${prep.tools.join(', ')}` : ''}${prep.unknownTools ? '; open the bank to check your tool' : ''}.`;
  return { ...plan, active: index, baseline: baselineOf(snap), subSteps: plan.subSteps.map((s, n) => n === index ? { ...s, text, place: buy ? GRAND_EXCHANGE : prep.bank } : s) };
}

/** Mark finished sub-steps in order; one observation can finish several (a player who is already at the place). */
function settle(plan: FundingPlanState, snap: FundingSnapshot, now: number): FundingPlanState {
  let p = plan;
  while (p.status === 'ACTIVE' && p.active < p.subSteps.length) {
    const s = p.subSteps[p.active];
    if (s.done || !detected(p, s, snap)) break;
    const subSteps = p.subSteps.map((x, i) => (i === p.active ? { ...x, done: true, doneAt: now, doneBy: 'observed' as const } : x));
    p = advanceTo({ ...p, subSteps, updatedAt: now }, p.active + 1, snap);
  }
  return finishIfCovered(nextTripIfShort(p, snap, now), snap, now);
}

/**
 * The trip's last sub-step (the sale) is done and the coins are still short, or the session is open: the next trip starts at the way there. With a step
 * to go back to and coins that cannot be read, the plan goes on to the restock as before rather than sending the player round again on a guess.
 */
function nextTripIfShort(plan: FundingPlanState, snap: FundingSnapshot, now: number): FundingPlanState {
  const l = plan.loop;
  if (plan.status !== 'ACTIVE' || !l || plan.active !== l.to + 1) return plan;
  const have = snap.liquid.amount;
  const tail = plan.subSteps.length > l.to + 1;
  if (!plan.openEnded) {
    if (have !== null && have >= plan.target.required) return plan;
    if (have === null && tail) return plan;
  }
  const subSteps = plan.subSteps.map((x, i) => (i >= l.from && i <= l.to ? { ...x, done: false, doneAt: undefined, doneBy: undefined } : x));
  return advanceTo({ ...plan, subSteps, trips: (plan.trips ?? 1) + 1, updatedAt: now }, l.from, snap);
}

/** The plan is done when the coins it set out to raise are in hand; the route's own progress is not touched. */
function finishIfCovered(plan: FundingPlanState, snap: FundingSnapshot, now: number): FundingPlanState {
  if (plan.status !== 'ACTIVE') return plan;
  const have = snap.liquid.amount;
  const closed = !plan.openEnded && have !== null && have >= plan.target.required;
  const allDone = plan.subSteps.every((s) => s.done);
  if (closed || allDone) return { ...plan, status: 'DONE', updatedAt: now };
  return plan;
}

/**
 * One report from the game: time worked, sub-steps finished, the end of the plan. Another character's report changes nothing. The same state is returned
 * (the same object) when nothing changed, so a caller can tell.
 */
export function tick(plan: FundingPlanState, snap: FundingSnapshot, now: number): FundingPlanState {
  if (plan.status !== 'ACTIVE') return plan;
  if (!snap.connected || snap.character !== plan.character) return plan;
  let p = plan;
  const gap = (now - p.lastTickAt) / 1000;
  const working = p.subSteps[p.active]?.kind === 'perform';
  // Only a short gap between two reports is work; a long one is a disconnect or a sleep.
  if (working && gap > 0 && gap <= MAX_GAP_SECONDS) p = { ...p, workSeconds: p.workSeconds + gap };
  p = { ...p, lastTickAt: now };
  p = settle(p, snap, now);
  return p;
}

/** The player says a sub-step is done (the game cannot show it: a sale at the exchange, a tool bought, the supplies back). */
export function confirm(plan: FundingPlanState, id: string, snap: FundingSnapshot, now: number): FundingPlanState {
  if (plan.status !== 'ACTIVE') return plan;
  const at = plan.subSteps.findIndex((s) => s.id === id);
  if (at < 0 || plan.subSteps[at].done) return plan;
  const subSteps = plan.subSteps.map((s, i) => (i <= at && !s.done ? { ...s, done: true, doneAt: now, doneBy: 'manual' as const } : s));
  return settle(advanceTo({ ...plan, subSteps, updatedAt: now }, Math.max(plan.active, at + 1), snap), snap, now);
}

export function pause(plan: FundingPlanState, now: number): FundingPlanState {
  return plan.status === 'ACTIVE' ? { ...plan, status: 'PAUSED', pausedAt: now, updatedAt: now } : plan;
}

export function resume(plan: FundingPlanState, snap: FundingSnapshot, now: number): FundingPlanState {
  if (plan.status !== 'PAUSED') return plan;
  // Time asleep is not work, and what changed meanwhile (the player banked, sold) must not be read as progress of this sub-step.
  return advanceTo({ ...plan, status: 'ACTIVE', pausedAt: undefined, lastTickAt: now, updatedAt: now }, plan.active, snap);
}

export function cancel(plan: FundingPlanState, now: number): FundingPlanState {
  return plan.status === 'CANCELLED' || plan.status === 'DONE' ? plan : { ...plan, status: 'CANCELLED', updatedAt: now };
}

export const isRunning = (p: FundingPlanState | null): p is FundingPlanState => Boolean(p) && (p!.status === 'ACTIVE' || p!.status === 'PAUSED');

// ---------------------------------------------------------------------------
// What the app and the game both show

export interface FundingView {
  planId: string;
  version: number;
  status: PlanStatus;
  sourceStepId: string;
  title: string;
  /** The sub-step in hand, one short sentence. */
  action: string;
  kind: SubStep['kind'];
  /** "12 / 27 Cowhide", "425 gp to go"; null when there is nothing to count. */
  progress: string | null;
  /** The loot's value is an estimate until it is sold. */
  estimated: boolean;
  target: Place | null;
  stepIndex: number;
  stepCount: number;
  /** Sub-steps that only the player can confirm show their button here. */
  needsConfirm: boolean;
}

const gp = (n: number) => Math.round(n).toLocaleString('en-US');

/**
 * Coins in hand now less the coins at the start: what a plan has really made (unsold loot is not coins). null - the two cannot be compared (the coins are
 * not known, or one of the counts had the bank and the other did not).
 */
export function coinsMade(plan: Pick<FundingPlanState, 'target'>, snap: Pick<FundingSnapshot, 'liquid'>): number | null {
  const was = plan.target.liquidAtStart;
  const have = snap.liquid.amount;
  if (was === null || have === null || !plan.target.completeAtStart || !snap.liquid.complete) return null;
  return have - was;
}

export function viewOf(plan: FundingPlanState, snap: FundingSnapshot): FundingView {
  const s = plan.subSteps[Math.min(plan.active, plan.subSteps.length - 1)];
  let progress: string | null = null;
  if (s.goal) {
    const n = Math.max(0, bagCount(snap, s.goal.item));
    progress = `${Math.min(n, s.goal.qty)} / ${s.goal.qty} ${s.goal.item}`;
  } else if ((s.kind === 'sell' || s.kind === 'resume') && !plan.openEnded) {
    const have = snap.liquid.amount;
    if (have !== null) progress = have >= plan.target.required ? 'Enough coins' : `${gp(plan.target.required - have)} gp to go`;
  } else if (s.kind === 'sell' && plan.openEnded) {
    const made = coinsMade(plan, snap);
    if (made !== null) progress = made > 0 ? `${gp(made)} gp made so far` : 'No coins made yet';
  }
  return {
    planId: plan.id, version: plan.version, status: plan.status, sourceStepId: plan.sourceStepId, title: plan.title,
    action: s.text, kind: s.kind, progress, estimated: s.kind === 'bank' || s.kind === 'sell',
    target: s.place ?? null, stepIndex: plan.subSteps.indexOf(s) + 1, stepCount: plan.subSteps.length,
    needsConfirm: s.detect.type === 'manual' || s.kind === 'sell' || s.kind === 'restock',
  };
}

// ---------------------------------------------------------------------------
// Saving

export const FUNDING_PLAN_KEY = STORAGE_KEYS.fundingPlan;

export function planKey(profileId: string, character: string | null | undefined): string {
  const who = (character ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  return `${FUNDING_PLAN_KEY}:${profileId}:${who || '-'}`;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function validPlan(p: unknown): p is FundingPlanState {
  if (!p || typeof p !== 'object') return false;
  const o = p as Record<string, unknown>;
  return o.v === 1 && typeof o.id === 'string' && typeof o.character === 'string' && typeof o.sourceStepId === 'string'
    && typeof o.status === 'string' && ['ACTIVE', 'PAUSED', 'CANCELLED', 'DONE'].includes(o.status)
    && Array.isArray(o.subSteps) && o.subSteps.length > 0 && typeof o.active === 'number' && Number.isFinite(o.active)
    && typeof o.startedAt === 'number' && typeof o.target === 'object' && o.target !== null
    && o.subSteps.every((s) => s && typeof s === 'object' && typeof (s as SubStep).id === 'string' && typeof (s as SubStep).done === 'boolean' && typeof (s as SubStep).detect === 'object');
}

/** The plan saved for this character, or null: nothing saved, damaged, another character's, finished, or older than three days. */
export function loadPlan(store: Store | undefined, key: string, character: string | null | undefined, now: number): FundingPlanState | null {
  try {
    const text = store?.getItem(key);
    if (!text) return null;
    const data: unknown = JSON.parse(text);
    if (!validPlan(data)) return null;
    if (!character || data.character !== character) return null;
    if (data.status === 'CANCELLED' || data.status === 'DONE') return null;
    if (now - data.updatedAt > STALE_AFTER_MS) return null;
    const active = Math.min(Math.max(0, Math.floor(data.active)), data.subSteps.length - 1);
    return { ...data, active, workSeconds: Number.isFinite(data.workSeconds) ? data.workSeconds : 0, lastTickAt: now };
  } catch {
    return null;
  }
}

export function savePlan(store: Store | undefined, key: string, plan: FundingPlanState | null): void {
  try {
    if (!plan || plan.status === 'CANCELLED' || plan.status === 'DONE') store?.removeItem(key);
    else store?.setItem(key, JSON.stringify(plan));
  } catch {
    // Storage full or closed: the plan lives in memory until the app closes.
  }
}
