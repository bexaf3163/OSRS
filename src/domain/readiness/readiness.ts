// Readiness for a step: whether there are enough levels, quests, items and coins, and what to do if not.
// One calculation on top of what the app already knows: levels from the game (or the profile), quest marks on the route,
// the bag and bank from RuneLite, the manual "already have" from the bulk purchase. It invents nothing: what the app does not
// know is "⚪ not checked", not "none" (UNKNOWN is not MISSING). Every problem comes with an action: a link to the skill plan
// or the quest step, "🧭 to the bank" for an item, the bulk list for buying.

import type { GameMode, PlayerStats, Progress, Step } from '../../types';
import { levelById } from '../../data';
import { isCompleted, blockersOf, dependencyFacts } from '../quests/next-step';
import type { OwnedState } from '../items/checklist';
import { preflightItems } from '../prep/stepItems';
import { nameKey } from '../items/itemKey';
import type { GearState, NavTargetPayload, QuestInstruction } from '../../services/runeliteBridge';
import { plural } from '../text/format';
import { bankedTool, buildPlayerState, coinsOf, heldOf, levelOf, ownedCountOf, questOf, unusableTools, type Held, type PlayerState } from '../player/playerState';
import { evaluate } from '../player/requirements';
import { allocateFoodStock, bankTakeText, foodCarry } from '../player/foodStock';
import { allocateMaterialStock, materialTake } from '../player/materialStock';
import { toolFamilyOf } from '../items/toolTiers';
import { doseKind, needUnits } from '../items/doses';
import { heldUnits } from '../player/heldUnits';
import { currentLoadoutStep, loadoutPhase } from '../quests/loadoutPhase';
import { npcSpot, stepBank } from '../travel/stepPlaces';
import { bankAccess, type Bank } from '../travel/banks';
import type { PriceView } from '../market/quotes';
import { questStepOf } from '../quests/questSteps';
import { hrefTo } from '../pages/pages';

export type ReadinessStatus =
  | 'READY'
  /** Everything is there, but something has to be taken from the bank or picked up during the quest. */
  | 'MINOR_PREP'
  | 'MISSING_ITEM'
  | 'MISSING_STATS'
  | 'MISSING_QUEST'
  | 'MISSING_MONEY'
  /** The step is closed: the steps before it are not done, or it is members-only. */
  | 'BLOCKED'
  /** No problems found, but part of the requirements cannot be checked (no connection to the game, levels not entered). */
  | 'UNKNOWN';

/** OK means met; BANK means have it but in the bank; PARTIAL means have part; MISSING means none; UNKNOWN means unknown. */
export type RequirementState = 'OK' | 'BANK' | 'PARTIAL' | 'MISSING' | 'UNKNOWN';

export type ReadinessAction =
  | { kind: 'link'; label: string; href: string }
  | { kind: 'nav'; label: string; target: NavTargetPayload };

export interface RequirementStatus {
  /** An owned item in the bag still needs to be worn. */
  equip?: boolean;
  kind: 'step' | 'qp' | 'mode' | 'skill' | 'quest' | 'item' | 'coins';
  label: string;
  state: RequirementState;
  /** false means it does not hinder starting: needed during the quest (Agility 25 in The Grand Tree). */
  hard: boolean;
  detail?: string;
  /** Where it is known from: the game, the profile (entered manually), the "already have" mark, the step marks. */
  source?: 'game' | 'profile' | 'manual' | 'route';
  action?: ReadinessAction;
  /** For a level row: the skill and the needed level (for "what to train with"). */
  stat?: { skill: string; min: number };
  /** For an item row: the English name, by which it is searched in the bank, at the exchange and in a shop. */
  item?: string;
  /** For an item in the bank: what to take when it is not the row's own name or amount ("4 Lobster" for food listed as Salmon ×12). */
  take?: string;
}

export interface StepReadiness {
  stepId: string;
  status: ReadinessStatus;
  requirements: RequirementStatus[];
  /** What is wrong, in order of importance; empty if all is well. */
  problems: RequirementStatus[];
  /** What could not be checked. */
  unknown: RequirementStatus[];
  /**
   * A training step whose goal is already reached (levels not below the step's goal): there is no need to train again.
   * Only when all the levels are known and the goal has no item conditions.
   */
  goalMet?: { skill: string; level: number; have: number; source: 'game' | 'profile' }[];
}

export interface ReadinessInput {
  step: Step;
  /** All the route's steps (for quests: the step where the quest is counted). */
  steps: Step[];
  progress: Progress;
  qp: number;
  mode: GameMode;
  stats: PlayerStats | null;
  owned: OwnedState | null;
  gear: GearState | null;
}

const COINS_ID = 995;

/** A skill's level from the single state: from the game, otherwise the one entered in the profile, otherwise unknown. */
function levelFrom(state: PlayerState, skill: string): { level: number; source: 'game' | 'profile' } | null {
  const l = state.levels[skill];
  return l?.known ? { level: l.value, source: l.source === 'game' ? 'game' : 'profile' } : null;
}

/** As in the game's skills tab: Mining, Agility. */
const skillName = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);
const skillPage = (id: string) => levelById.get(id)?.skill;
const gp = (n: number) => Math.round(n).toLocaleString('en-US');

/** Everything the readiness calculation needs: the route, the marks and the single player state (playerState.ts). */
export interface ReadinessContext {
  /** Shared market board, never an independently fetched copy. */
  prices?: PriceView | null;
  steps: Step[];
  progress: Progress;
  qp: number;
  mode: GameMode;
  state: PlayerState;
  /** Last confirmed cursor for the active character/step; manual peeks do not replace it. */
  questInstruction?: QuestInstruction | null;
  /** A setback on a step shown in the game (a death, a teleport): the preparation plan goes into recovery mode. */
  recovery?: { stepId: string; recovery: import('../travel/recovery').Recovery } | null;
  /** The planner's committed window; preparation looks ahead only along it (2.82.2). Missing: each step alone. */
  window?: readonly Step[];
}

/** Context from "raw" data (tests and places where there is no single state yet). */
export function contextOf(i: ReadinessInput): ReadinessContext {
  return {
    steps: i.steps, progress: i.progress, qp: i.qp, mode: i.mode,
    state: buildPlayerState({ mode: i.mode, stats: i.stats, progress: i.progress, owned: i.owned, gear: i.gear, questsDone: null }),
  };
}

export function stepReadiness(input: ReadinessInput): StepReadiness {
  return readinessOf(input.step, contextOf(input));
}

/**
 * A step's readiness. The outcomes ("have / in the bank / part / none / unknown") are given by the single requirements check
 * (requirements.ts) over the single player state; here there is only the order, the labels and the actions.
 */
export function readinessOf(step: Step, ctx: ReadinessContext): StepReadiness {
  const { steps, progress: p, qp, mode, state } = ctx;
  const reqs: RequirementStatus[] = [];

  // The game mode and the steps before it.
  if (step.membersOnly && mode === 'f2p') {
    reqs.push({ kind: 'mode', label: 'Members only', state: 'MISSING', hard: true, detail: 'A Members step: it is not needed in F2P mode.', source: 'route' });
  }
  const b = blockersOf(step, p, qp, dependencyFacts(steps, state.quests.known ? state.quests.value : null, skill => levelOf(state, skill), ownedCountOf(state)));
  for (const id of b?.steps ?? []) {
    const s = steps.find((x) => x.id === id);
    reqs.push({
      kind: 'step', label: `First ${id}${s ? ` "${s.title}"` : ''}`, state: 'MISSING', hard: true, source: 'route',
      action: { kind: 'link', label: `To step ${id}`, href: hrefTo.step(id) },
    });
  }
  if (b?.qp) {
    reqs.push({
      kind: 'qp', label: `${b.qp.need} quest ${plural(b.qp.need, 'point', 'points')}`, state: 'MISSING', hard: true, detail: `now ${b.qp.have}, ${b.qp.need - b.qp.have} short`, source: 'route',
      action: { kind: 'link', label: 'Quests', href: hrefTo.quests() },
    });
  }

  // Levels and quests from the quest article.
  for (const r of step.requirements ?? []) {
    if (r.type === 'skill') {
      const res = evaluate({ type: 'skill', skill: r.skill, min: r.min }, state);
      const have = levelFrom(state, r.skill);
      const label = `${skillName(r.skill)} ${r.min}`;
      const page = skillPage(r.skill);
      const action: ReadinessAction | undefined = page ? { kind: 'link', label: `Catch up ${skillName(r.skill)}`, href: hrefTo.skills(page, r.skill, r.min) } : undefined;
      const hard = r.when !== 'during';
      const note = r.when === 'during' ? ' Needed during the quest: you can start without it.' : '';
      const boost = r.boostable ? ' It can be raised temporarily (boost).' : '';
      if (res.state === 'UNKNOWN') {
        reqs.push({ kind: 'skill', label, state: 'UNKNOWN', hard, stat: { skill: r.skill, min: r.min }, detail: `level unknown: log in to the game with RuneLite or enter it on the skill page.${note}` });
      } else if (res.state === 'OK') {
        reqs.push({ kind: 'skill', label, state: 'OK', hard, stat: { skill: r.skill, min: r.min }, detail: `${res.have} ≥ ${r.min}`, ...(have ? { source: have.source } : {}) });
      } else {
        reqs.push({
          kind: 'skill', label, state: 'MISSING', hard, stat: { skill: r.skill, min: r.min }, ...(have ? { source: have.source } : {}),
          detail: `now ${res.have}, ${res.missing} short.${note}${boost}`,
          ...(action ? { action } : {}),
        });
      }
    } else {
      const qs = questStepOf(steps, r.quest);
      const game = questOf(state, r.quest);
      if (game === 'DONE') {
        // The game knows better than the marks: the quest is counted even if the step on the route is not closed yet.
        reqs.push({ kind: 'quest', label: r.quest, state: 'OK', hard: true, detail: 'counted in the game', source: 'game' });
      } else if (game === 'NOT_DONE') {
        reqs.push({
          kind: 'quest', label: r.quest, state: 'MISSING', hard: true, detail: 'not completed in the game', source: 'game',
          ...(qs ? { action: { kind: 'link' as const, label: `To the quest: ${qs.id}`, href: hrefTo.step(qs.id) } } : {}),
        });
      } else if (qs && isCompleted(p, qs.id)) {
        reqs.push({ kind: 'quest', label: r.quest, state: 'OK', hard: true, detail: `step ${qs.id} is marked done; game completion has not been checked`, source: 'route' });
      } else {
        reqs.push({ kind: 'quest', label: r.quest, state: 'UNKNOWN', hard: true, detail: qs && p.steps[qs.id] === 'skipped' ? `step ${qs.id} was skipped; game completion has not been checked` : 'game quest completion has not been checked',
          ...(qs ? { action: { kind: 'link' as const, label: `To the quest: ${qs.id}`, href: hrefTo.step(qs.id) } } : {}),
        });
      }
    }
  }

  // Items taken along (not obtained during the step) and coins.
  const bank = stepBank(step, bankAccess(state));
  const departureItems = preflightItems(currentLoadoutStep(step, state.connected ? ctx.questInstruction : null));
  const foodStock = allocateFoodStock(state, departureItems.map((it, index) => ({ ...it, key: `departure:${index}`,
    manualKey: it.id !== undefined ? `id:${it.id}` : `name:${nameKey(it.nameEn)}`, anyOf: it.alt })), levelOf(state, 'hitpoints'));
  const materials = allocateMaterialStock(state, departureItems.map((it, index) => ({ ...it, key: `departure:${index}`,
    manualKey: it.id !== undefined ? `id:${it.id}` : `name:${nameKey(it.nameEn)}`, anyOf: it.alt })));
  for (const [index, it] of departureItems.entries()) {
    const isCoins = it.id === COINS_ID || nameKey(it.nameEn) === 'coins';
    if (isCoins) {
      const res = evaluate({ type: 'money', amount: it.count }, state);
      const c = coinsOf(state);
      const label = `${gp(it.count)} gp`;
      if (res.state === 'UNKNOWN' && c.bag === null) {
        reqs.push({ kind: 'coins', label, state: 'UNKNOWN', hard: true, detail: 'how many coins you have is visible only from the game with RuneLite' });
      } else if (res.state === 'OK') {
        reqs.push({ kind: 'coins', label, state: 'OK', hard: true, detail: `${gp(c.bag!)} in the bag`, source: 'game' });
      } else if (res.state === 'BANK') {
        reqs.push({ kind: 'coins', label, state: 'BANK', hard: true, detail: `${gp(c.bag!)} in the bag, the rest is in the bank: take it`, source: 'game', ...(bank ? { action: bankNav(bank, step, 'Coins') } : {}) });
      } else if (res.state === 'UNKNOWN') {
        reqs.push({ kind: 'coins', label, state: 'UNKNOWN', hard: true, detail: `${gp(c.bag!)} in the bag; the bank was not opened in this session` });
      } else {
        // Where to earn: the Money page ranks the methods for this player (the funding engine), not a route step.
        reqs.push({
          kind: 'coins', label, state: 'MISSING', hard: true, detail: `${gp(c.total ?? c.bag ?? 0)} in all, ${gp(res.missing ?? it.count)} short`, source: 'game',
          action: { kind: 'link' as const, label: 'Earn it: Money', href: hrefTo.money() },
        });
      }
      continue;
    }
    const key = it.id !== undefined ? `id:${it.id}` : `name:${nameKey(it.nameEn)}`;
    // Any of several items does the job (S4-01's food: Salmon, or Trout, Tuna...): they count together, as the plugin's guide counts them. A tool
    // family (every pickaxe tier) is counted by heldOf already.
    const alt = it.alt?.length && !toolFamilyOf(it.nameEn) ? it.alt : null;
    const food = typeof it.heals === 'number' && it.heals > 0 ? { heals: it.heals, anyOf: it.alt } : undefined;
    const material = materials.get(`departure:${index}`);
    const res = material ? evaluate({ type: 'item', name: it.nameEn, count: it.count, manualKey: key }, state, material)
      : it.equip ? evaluate({ type: 'equipment', name: it.nameEn, anyOf: it.alt, count: it.count }, state) : food
      ? evaluate({ type: 'item', name: it.nameEn, count: it.count, manualKey: key, food }, state, { ...foodStock.get(`departure:${index}`)!, unit: 'piece' }) : alt
      ? evaluate({
        type: 'alternative', requiredCount: it.count,
        alternatives: [{ name: it.nameEn, manualKey: key, ...(it.id !== undefined ? { id: it.id } : {}) }, ...alt.map((n) => ({ name: n, manualKey: `name:${nameKey(n)}` }))],
      }, state)
      : evaluate({ type: 'item', name: it.nameEn, count: it.count, manualKey: key, ...(it.id !== undefined ? { id: it.id } : {}) }, state);
    const h = material ?? (food ? foodStock.get(`departure:${index}`)!
      : alt ? heldAll(state, [it.nameEn, ...alt], key) : heldUnits(state, it.nameEn, key));
    // What to take physically: the material allocator's pieces, or for food the owned foods that heal as much (2.94.5: "Take 4 Lobster", not
    // "Salmon ×12" when the bank holds Lobster).
    const tool = res.state === 'BANK' ? bankedTool(state, it.nameEn) : undefined;
    const physical = tool ? [{ name: tool, count: it.count }] : material ? materialTake(material, it.count) : food ? foodCarry(foodStock.get(`departure:${index}`)!, it.count).take : [];
    const differs = physical.some(item => nameKey(item.name) !== nameKey(it.nameEn));
    const actual = material || differs ? physical.map(item => `${item.count} ${item.name}`).join(', ') : '';
    // A potion is counted in doses (doses.ts): the label keeps the route's "×5" and says what that is in doses.
    const doses = !alt && doseKind(it.nameEn) ? needUnits(it.nameEn, it.count) : null;
    const u = doses !== null ? ' doses' : '';
    const label = `${it.nameEn}${it.count > 1 ? ` ×${it.count}${it.exact ? '' : '+'}` : ''}${doses !== null ? ` (${doses} doses)` : ''}${alt ? ` (or ${alt.slice(0, 2).join(', ')}${alt.length > 2 ? '…' : ''})` : ''}`;
    const shop: ReadinessAction = { kind: 'link', label: 'To shopping', href: hrefTo.shopping() };
    // Food with a personal plan: the row is about one trip, and says what the whole goal still needs bought, so one exchange visit does it.
    const whole = (have: number) => (it.total !== undefined && it.total > have ? `; buy about ${it.total - have} for the whole goal` : '');
    // A tool you own but cannot use yet is said, so "no pickaxe" next to a Rune pickaxe in the bag is not a riddle.
    const tooHigh = (name: string) => {
      const list = unusableTools(state, name);
      return list.length ? `; ${list.join(', ')}: too high for your level yet` : '';
    };
    const manual = h.source === 'manual';
    const source: RequirementStatus['source'] = manual ? 'manual' : 'game';
    if (res.state === 'OK') {
      reqs.push({
        kind: 'item', label, item: it.nameEn, state: 'OK', hard: true, source,
        detail: it.equip ? 'worn' : manual ? `marked "already have: ${state.manual[key]}"` : 'in the bag',
      });
    } else if (res.state === 'BANK') {
      // Part of it is in the bag already: 172 more of 180 runes.
      const rest = it.count - (h.bag ?? 0), part = doses === null && !it.equip && rest < it.count && rest > 0 ? `${it.nameEn}${rest > 1 ? ` ×${rest}` : ''}` : null;
      reqs.push({
        kind: 'item', label, item: it.nameEn, state: 'BANK', hard: true, source: 'game',
        ...(it.equip && (h.bag ?? 0) > 0 ? { equip: true } : {}), ...(actual ? { take: actual } : part ? { take: part } : {}),
        detail: actual ? bankTakeText(physical, !material && !tool)
          : it.equip && (h.bag ?? 0) > 0 ? 'in your bag: equip it before training'
          : h.noted > 0 ? `${h.bag ?? 0}${u} usable, ${h.noted}${u} as banknotes: unnote at a bank before use`
          : `${h.bag ?? 0}${u} in the bag, ${h.bank ?? 0} in the bank: take it from the bank${whole((h.bag ?? 0) + (h.bank ?? 0))}`,
        ...(!(it.equip && (h.bag ?? 0) > 0) && bank ? { action: bankNav(bank, step, physical[0]?.name ?? it.nameEn) } : {}),
      });
    } else if (res.state === 'UNKNOWN') {
      reqs.push({
        kind: 'item', label, item: it.nameEn, state: 'UNKNOWN', hard: true,
        ...(it.equip ? { equip: true } : {}),
        detail: (h.bag !== null ? `${h.bag + h.noted}${u} in the bag; the bank was not opened in this session` : 'not checked: it needs a RuneLite connection or an "already have" mark in shopping') + tooHigh(it.nameEn),
      });
    } else {
      const have = res.have ?? 0;
      reqs.push({
        kind: 'item', label, item: it.nameEn, state: res.state, hard: true, source,
        detail: (manual ? `marked ${state.manual[key]}${u}, ${res.missing} short` : have ? `have ${have}${u}, ${res.missing} short` : 'in neither the bag nor the bank') + whole(have) + tooHigh(it.nameEn),
        action: shop,
      });
    }
  }

  const phase = loadoutPhase(step, state.connected ? ctx.questInstruction : null);
  // An acquired quest item is required once its phase begins, but cannot become a GE purchase.
  for (const item of phase?.confirmed ? step.itemsRequired?.filter(i => i.inStep && i.phase === phase.id) ?? [] : []) {
    const req = reqs.find(r => r.kind === 'item' && r.item === item.nameEn && (r.state === 'MISSING' || r.state === 'PARTIAL'));
    if (!req) continue;
    const spot = item.from ? npcSpot(item.from, step.id) : undefined;
    req.detail = item.howToGet;
    req.action = spot ? { kind: 'nav', label: `Get from ${item.from}`, target: { label: `${item.from}: ${item.nameEn}`, x: spot.x, y: spot.y, plane: spot.plane, itemName: item.nameEn, stepId: step.id } } : undefined;
  }
  const rank: Record<RequirementState, number> = { MISSING: 0, PARTIAL: 1, BANK: 2, UNKNOWN: 3, OK: 4 };
  const kindRank: Record<RequirementStatus['kind'], number> = { mode: 0, step: 1, qp: 2, quest: 3, skill: 4, item: 5, coins: 6 };
  const sorted = [...reqs].sort((a, b2) => rank[a.state] - rank[b2.state] || Number(b2.hard) - Number(a.hard) || kindRank[a.kind] - kindRank[b2.kind]);
  const problems = sorted.filter((r) => r.state === 'MISSING' || r.state === 'PARTIAL' || r.state === 'BANK');
  const unknown = sorted.filter((r) => r.state === 'UNKNOWN');
  const trig = step.inGame?.completionTrigger;
  let goalMet: StepReadiness['goalMet'];
  if (trig?.type === 'SKILL_LEVEL' && trig.levels?.length && !trig.items?.length) {
    const have = trig.levels.map((l) => ({ ...l, lv: levelFrom(state, l.skill) }));
    if (have.every((h) => h.lv && h.lv.level >= h.level)) {
      goalMet = have.map((h) => ({ skill: skillName(h.skill), level: h.level, have: h.lv!.level, source: h.lv!.source }));
    }
  }
  return { stepId: step.id, status: statusOf(reqs), requirements: sorted, problems, unknown, ...(goalMet ? { goalMet } : {}) };
}

export interface ChainLink {
  step: Step;
  /** What hinders this very link, besides the steps before it: levels, items, coins. */
  why: RequirementStatus[];
}

/** The route step a link action opens (for example S2-03); null means the link is not to a step. */
const stepOfHref = (a?: ReadinessAction): string | null => (a?.kind === 'link' ? /^#\/step\/(S\d{1,2}-\d{2,3})$/.exec(a.href)?.[1] ?? null : null);

/**
 * "Fix everything": a chain of steps to readiness. We go along what hinders (steps and quests not done), no deeper than
 * maxDepth links, and collect in order of doing: the deepest link first, the step itself last. The loop is not endless:
 * every step is taken once. Empty means nothing precedes the step. `readiness` is the common calculation with memory (the engine),
 * so that the chain's links are not recounted.
 */
export function fixChainOf(
  step: Step,
  ctx: ReadinessContext,
  maxDepth = 3,
  readiness: (s: Step) => StepReadiness = (s) => readinessOf(s, ctx),
): ChainLink[] {
  const seen = new Set<string>([step.id]);
  const fact = dependencyFacts(ctx.steps, ctx.state.quests.known ? ctx.state.quests.value : null, skill => levelOf(ctx.state, skill), ownedCountOf(ctx.state));
  const out: ChainLink[] = [];
  const visit = (cur: Step, depth: number) => {
    const r = readiness(cur);
    const before = r.problems.map((p) => stepOfHref(p.action)).filter((id): id is string => id !== null && id !== step.id);
    if (depth < maxDepth) {
      for (const id of before) {
        if (seen.has(id)) continue;
        seen.add(id);
        const s = ctx.steps.find((x) => x.id === id);
        if (s && !(fact(id, cur) ?? isCompleted(ctx.progress, id))) visit(s, depth + 1);
      }
    }
    if (cur.id !== step.id) {
      out.push({ step: cur, why: r.problems.filter((p) => p.kind !== 'step' && p.kind !== 'quest' && p.kind !== 'qp' && p.kind !== 'mode') });
    }
  };
  visit(step, 0);
  return out;
}

export function fixChain(input: ReadinessInput, maxDepth = 3): ChainLink[] {
  return fixChainOf(input.step, contextOf(input), maxDepth);
}

/** Several items that do one job, held together: the bag and the bank summed; a bank no part of which is known stays unknown (null). */
function heldAll(state: PlayerState, names: readonly string[], key: string): Pick<Held, 'bag' | 'noted' | 'bank' | 'source'> {
  const parts = names.map((n, i) => heldOf(state, n, i === 0 ? key : `name:${nameKey(n)}`));
  const sum = (pick: (h: Held) => number | null): number | null => {
    const known = parts.map(pick).filter((v): v is number => v !== null);
    return known.length ? known.reduce((a, b) => a + b, 0) : null;
  };
  const source = parts.find((p) => p.source === 'game')?.source ?? parts.find((p) => p.source === 'manual')?.source ?? parts[0].source;
  return { bag: sum((p) => p.bag), noted: parts.reduce((a, p) => a + p.noted, 0), bank: sum((p) => p.bank), source };
}

function bankNav(bank: Bank, step: Step, itemName: string): ReadinessAction {
  // The target clears itself when the item is in the bag: the arrow returns to the step.
  return { kind: 'nav', label: `To the bank: ${bank.label}`, target: { label: `${bank.label}: take ${itemName}`, x: bank.x, y: bank.y, plane: bank.plane, itemName, stepId: step.id } };
}

/** The main reason by seniority: closed, quest, levels, items, coins, small things, unknown. */
function statusOf(reqs: RequirementStatus[]): ReadinessStatus {
  const missing = (r: RequirementStatus) => r.state === 'MISSING' || r.state === 'PARTIAL';
  const hardMissing = reqs.filter((r) => r.hard && missing(r));
  if (hardMissing.some((r) => r.kind === 'mode' || r.kind === 'step')) return 'BLOCKED';
  if (hardMissing.some((r) => r.kind === 'quest' || r.kind === 'qp')) return 'MISSING_QUEST';
  if (hardMissing.some((r) => r.kind === 'skill')) return 'MISSING_STATS';
  if (hardMissing.some((r) => r.kind === 'item')) return 'MISSING_ITEM';
  if (hardMissing.some((r) => r.kind === 'coins')) return 'MISSING_MONEY';
  if (reqs.some((r) => r.state === 'BANK' || (!r.hard && missing(r)))) return 'MINOR_PREP';
  if (reqs.some((r) => r.state === 'UNKNOWN')) return 'UNKNOWN';
  return 'READY';
}

export const STATUS_TEXT: Record<ReadinessStatus, { text: string }> = {
  READY: { text: 'Ready for the step' },
  MINOR_PREP: { text: 'Almost ready: a small thing before leaving' },
  MISSING_ITEM: { text: 'Items are missing' },
  MISSING_MONEY: { text: 'Coins are missing' },
  MISSING_STATS: { text: 'A short preparation is needed: levels' },
  MISSING_QUEST: { text: 'The quest first' },
  BLOCKED: { text: 'The step is closed for now' },
  UNKNOWN: { text: 'No problems seen, but not everything was checked' },
};
