// The one committed Decision for the whole app (v14): every page, the prep sync and the RuneLite bridge read what to do now
// from here. It is recomputed only when the facts it reads change (levels, items, quests, prices, marks, the owner's goal), and
// the previous decision is kept so a running objective stays sticky instead of being re-ranked from scratch.
import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { noTime } from '../domain/planning/cost';
import type { WorldPoint } from '../domain/player/playerState';
import { createLegTimes, legKey, type Leg } from '../services/legTimes';
import { itemById } from '../data';
import { useStore } from './store';
import { useBridge } from './bridge';
import { usePlayerState } from './playerStateContext';
import { usePriceView } from './hooks/usePriceView';
import { quoteStore } from '../services/quoteStore';
import { useTradeRestriction } from './hooks/useTradeRestriction';
import { usePlanningIntent } from './planningIntent';
import { buildPlanningSnapshot, manualMarks } from '../domain/planning/snapshot';
import { questCatalogue } from '../domain/planning/catalogue';
import { runtimeDecision } from '../domain/planning/runtime';
import { planningWindow } from '../domain/planning/window';
import type { CommittedDecision } from '../domain/planning/contracts';
import { DecisionCtx, PlanWindowCtx, decisionStep, type DecisionValue } from './decision';
import type { Step } from '../types';
import { bestEarnRate, earnAction, earnTarget, gatherTime, herbRunRate, productSaleRate, levelledEarnRates, richerEarn, trainingEarnRate, type EarnRate, type LevelledRate, type SupplyBase } from '../domain/planning/earn';
import { liquidOf } from '../domain/economy/funding/snapshot';
import { useEvalBaseFactory, useSnapshotFactory } from './fundingContext';
import { levelForXp } from '../domain/player/xp';
import { levelOf } from '../domain/player/playerState';
import { herbRun } from '../domain/training/cropRuns';
import type { Minutes } from '../domain/planning/contracts';
import { travelInputOf } from '../domain/travel/travelInput';

/** Holds the Decision's window above the providers that prepare for it (readiness, funding, the bridge). */
export function PlanWindowProvider({ children }: { children: ReactNode }) {
  const [window, setWindow] = useState<readonly Step[]>([]);
  const value = useMemo(() => ({ window, setWindow }), [window]);
  return <PlanWindowCtx.Provider value={value}>{children}</PlanWindowCtx.Provider>;
}

export function DecisionProvider({ children }: { children: ReactNode }) {
  const { progress, steps, setWaitStarted } = useStore();
  const { state } = usePlayerState();
  const bridge = useBridge();
  const prices = usePriceView(true);
  const waits = useWaits(progress.waitStartedAt, steps);
  // A waiting step's timer starts when the game shows it past its first stage (the farming contract taken).
  const instruction = bridge.questInstruction;
  useEffect(() => {
    const step = instruction && !instruction.peeking ? steps.find(s => s.id === instruction.stepId) : undefined;
    if (step?.activity?.wait && instruction!.stageAt > 0) setWaitStarted(step.id, new Date().toISOString());
  }, [instruction, steps, setWaitStarted]);
  const trade = useTradeRestriction();
  const { intent, readOnly } = usePlanningIntent();
  const previous = useRef<CommittedDecision | undefined>(undefined);
  const revision = useRef(0);
  const levelsKey = Object.entries(bridge.xp ?? {}).map(([skill, xp]) => `${skill}${levelForXp(xp ?? 0)}`).join() + JSON.stringify(progress.levels);
  // Planning is event driven: XP inside a level, walking and item pickups are applied together at most every 2 s, while a
  // new level, quest, bank read, character or mode replans at once. A RuneLite tick never runs the planner by itself.
  const structure = `${state.player}|${state.mode}|${state.connected}|${levelsKey}|${state.quests.known ? state.quests.value.join(',') : -1}|${state.owned?.bankSeen}|${state.owned?.bankSavedAt ?? ''}|${state.position.known}`;
  const [heldState, heldXp, heldGear, heldStats] = useHeld([state, bridge.xp, bridge.gear, bridge.stats] as const, structure);
  // The snapshot changes only with the facts, so routes requested for it stay valid until the facts move on.
  const snapshot = useMemo(() => {
    const observation = bridge.questStates ?? null;
    const scope = {
      characterId: heldState.player ?? 'offline', mode: heldState.mode,
      gameSessionId: observation?.sessionId ?? (heldState.connected ? 'live' : 'offline'),
      snapshotRevision: ++revision.current,
    };
    return buildPlanningSnapshot({
      scope, player: heldState, catalogue: questCatalogue, observation, xp: heldXp, questPoints: bridge.questPoints,
      instruction: bridge.questInstruction, gear: heldGear, steps, manual: manualMarks(questCatalogue, progress.tasksDone),
    });
  }, [heldState, bridge.questStates, heldXp, bridge.questPoints, bridge.questInstruction, heldGear, steps, progress.tasksDone]);
  const [answers, setAnswers] = useState(0), start = useRef<WorldPoint | null>(null);
  // The teleports this character can cast now; the from/to of the shared travel input are filled per leg by the planner.
  const teleports = useMemo(() => {
    const here = { x: 0, y: 0, plane: 0 };
    const { from, to, ...rest } = travelInputOf({ from: here, to: here, levels: progress.levels, stats: heldStats, gear: heldGear, owned: heldState.owned, mode: heldState.mode });
    return rest;
  }, [progress.levels, heldStats, heldGear, heldState.owned, heldState.mode]);
  // shortcut: the funding rate is ranked at the previous Decision's step (else the step the game shows; none before either, never
  // the old guide's first open step) because the method barely depends on the step; replace when Money ranks per objective.
  const rateStep = decisionStep(previous.current ?? null, steps) ?? steps.find(s => s.id === bridge.activeStepId) ?? null;
  const snapshotFor = useSnapshotFactory();
  const baseFor = useEvalBaseFactory();
  // The planner's own position: the money engine asks the game for one only on its screens, so gathering read "time unknown".
  const position = heldState.position.known ? heldState.position.value : null;
  const cash = liquidOf(heldState).amount;
  // The Money ranking and the gathering estimates are heavy, so they run only when the plan first asks for them, and are
  // redone only on a material change (step, levels, mode, restriction, a price fetch, thousands of coins).
  // The bank arriving, a finished quest and a change of worn gear change the rates too.
  const material = `${rateStep?.id ?? '-'}|${levelsKey}|${heldState.mode}|${trade.state}|${prices.at}|${cash === null ? '-' : Math.round(cash / 1000)}|${heldState.owned?.bankSeen}|${heldState.position.known}|${heldState.quests.known ? heldState.quests.value.length : -1}|${Object.values(heldState.equipment).join(',')}`;
  const { rateFor, levelled, gather } = useMemo(() => {
    let supply: SupplyBase | undefined;
    const base = () => (supply ??= baseFor(rateStep, snapshotFor(rateStep?.id ?? null, position), prices));
    const known = new Map<string, Minutes | null>();
    const gatherOne = (name: string, count: number, goalId: string | undefined, train: (skill: string, level: number) => Minutes | null) => {
      const key = `${name}:${count}:${goalId}`;
      if (!known.has(key)) known.set(key, gatherTime(base(), new Map([[name, count]]), cash, train, goalId));
      return known.get(key) ?? null;
    };
    const rates = new Map<string, EarnRate | null>();
    // The best rate for a shortfall, with the coins held or (`coins`) with the start money a better method needs.
    const rateFor = (short: number, coins?: number) => {
      const key = `${earnTarget(short)}|${coins ?? ''}`;
      const at = coins === undefined ? heldState : { ...heldState, coins: { bag: { known: true as const, value: coins, source: 'game' as const }, bank: { known: true as const, value: 0, source: 'game' as const } } };
      if (!rates.has(key)) rates.set(key, richerEarn(bestEarnRate(base(), coins ?? cash, earnTarget(short)), trainingEarnRate(at, { prices, restriction: trade.state })));
      return rates.get(key)!;
    };
    let unlocks: LevelledRate[] | undefined;
    const levelled = () => (unlocks ??= levelledEarnRates(base(), cash));
    return { rateFor, levelled, gather: gatherOne };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [material]);
  const plan = (): Planned => {
    if (!snapshot) return { decision: null, window: [], missed: [] };
    // A few steps keep the start of the legs: a new tile every 2 s would be a new search each time.
    const here = snapshot.player.position.known ? snapshot.player.position.value : null;
    if (!here || !start.current || here.plane !== start.current.plane
      || Math.max(Math.abs(here.x - start.current.x), Math.abs(here.y - start.current.y)) > START_TILES) start.current = here;
    // Every leg nobody has searched yet is recorded, so the next pass can ask for exactly those.
    const missed = new Map<string, Leg>();
    const walk = (from: WorldPoint | null, to: WorldPoint) => {
      if (!from) return null;
      const leg = { from: here && samePoint(from, here) ? start.current! : from, to };
      if (samePoint(leg.from, to)) return noTime();
      const minutes = legTimes.get(leg);
      if (minutes === undefined) missed.set(legKey(leg), leg);
      return minutes ?? null;
    };
    // A herb run pays when the herbs of the last one (the Herb run card's Planted) have grown and the coins buy its seeds.
    const herbs = snapshot.scope.mode === 'members' ? herbRun(levelOf(snapshot.player, 'farming') ?? 1, new Set(Object.entries(snapshot.quests).flatMap(([id, q]) => (q.state === 'COMPLETED' ? [id] : []))), prices) : null;
    const ripe = herbs && (!progress.herbRunAt || Date.now() >= Date.parse(progress.herbRunAt) + herbs.everyMinutes * 60_000) ? herbs : null;
    const decision = runtimeDecision({
      snapshot, intent: readOnly ? null : intent, previous: previous.current, progress, prices, steps, waits,
      detail: id => itemById.get(id), ironman: bridge.accountType === 'ironman', restriction: trade.state, walk, teleports, gather,
      earn: (step, gp, budget, goalId, train) => budget.liquid.amount === null || !budget.liquid.complete ? null
        : earnAction(snapshot, step, goalId, Math.max(0, gp - budget.liquid.amount),
          richerEarn(richerEarn(rateFor(Math.max(0, gp - budget.liquid.amount)), productSaleRate(snapshot.player, step, Math.max(0, gp - budget.liquid.amount), { prices, restriction: trade.state })),
            herbRunRate(ripe, Math.max(0, gp - budget.liquid.amount), budget.liquid.amount)), train ? { levelled: levelled(), train } : undefined, coins => rateFor(Math.max(0, gp - budget.liquid.amount!), coins)),
    });
    const current = decisionStep(decision, steps);
    return {
      decision, missed: [...missed.values()],
      window: decision && current ? planningWindow({ snapshot, decision, current, catalogue: questCatalogue, steps }) : [],
    };
  };
  const [planned, setPlanned] = useState<Planned>(NOT_PLANNED), settled = useRef(false);
  // Planned after the page is drawn: facts that arrive together (food picks, prices) share one pass.
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = plan();
      // A plan still waiting for walking times is a guess: it must not become the objective the next one keeps.
      if (next.decision && !next.missed.length) {
        previous.current = next.decision;
        settled.current ||= snapshot!.player.position.known;
      }
      setPlanned(next);
    }, prices.at === null && quoteStore.getState().loading ? PRICES_MS : 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, answers, rateFor, levelled, teleports, gather, bridge.accountType, steps, progress, prices, trade.state, intent, readOnly, waits]);
  useEffect(() => { legTimes.want(planned.missed, () => setAnswers(n => n + 1)); }, [planned.missed]);
  // At the start that guess showed another quest for 1 to 2 s, in the game too.
  const value = planned.missed.length && !settled.current ? NO_DECISION : planned;
  // Published upward only when its steps change: a new array of the same steps must not recompute readiness.
  const { setWindow } = useContext(PlanWindowCtx);
  const windowKey = JSON.stringify(value.window.map(s => [s.id, s.type, s.itemsRequired, s.pacing]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setWindow(value.window), [windowKey, setWindow]);
  return <DecisionCtx.Provider value={value}>{children}</DecisionCtx.Provider>;
}

const legTimes = createLegTimes();
type Planned = DecisionValue & { missed: readonly Leg[] };
const NO_DECISION: DecisionValue = { decision: null, window: [], pending: true };
const NOT_PLANNED: Planned = { ...NO_DECISION, missed: [] };
/** How long the first plan waits for prices that are still loading. */
const PRICES_MS = 1500;
/** How far the player walks before the plan's legs start from the new place (about 10 s of running). */
const START_TILES = 32;
const samePoint = (a: WorldPoint, b: WorldPoint) => a.x === b.x && a.y === b.y && a.plane === b.plane;

/** Minutes left on each started waiting step; the plan is redone when the nearest one is up, so it moves back to that step. */
function useWaits(started: Readonly<Record<string, string>> | undefined, steps: readonly Step[]): Readonly<Record<string, number>> {
  const [now, setNow] = useState(() => Date.now());
  const ends = useMemo(() => Object.entries(started ?? {}).flatMap(([id, at]) => {
    const wait = steps.find(s => s.id === id)?.activity?.wait;
    return wait ? [[id, Date.parse(at) + wait.typical * 60_000] as const] : [];
  }), [started, steps]);
  useEffect(() => {
    const next = Math.min(...ends.map(([, end]) => end).filter(end => end > now));
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => setNow(Date.now()), next - now + 1_000);
    return () => clearTimeout(timer);
  }, [ends, now]);
  return useMemo(() => Object.fromEntries(ends.map(([id, end]) => [id, (end - now) / 60_000])), [ends, now]);
}

/** A tuple that follows `key` at once, while its other changes are applied together at most every `settleMs`. */
function useHeld<T extends readonly unknown[]>(value: T, key: string, settleMs = 2000): T {
  const [held, setHeld] = useState({ value, key });
  const latest = useRef({ value, key });
  latest.current = { value, key };
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moved = held.key !== key || value.some((item, index) => item !== held.value[index]);
  useEffect(() => {
    if (!moved) return;
    if (held.key !== key) { setHeld(latest.current); return; }
    if (pending.current) return;
    pending.current = setTimeout(() => { pending.current = null; setHeld(latest.current); }, settleMs);
  });
  useEffect(() => () => { if (pending.current) clearTimeout(pending.current); }, []);
  return held.key === key ? held.value : value;
}
