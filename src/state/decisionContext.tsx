// The one committed Decision for the whole app (v14): every page, the prep sync and the RuneLite bridge read what to do now
// from here. It is recomputed only when the facts it reads change (levels, items, quests, prices, marks, the owner's goal), and
// the previous decision is kept so a running objective stays sticky instead of being re-ranked from scratch.
// The planner itself runs on its own thread (plannerWorker.ts): this provider sends it the facts.
import { useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Step } from '../types';
import type { PlanFacts } from '../domain/planning/session/session';
import type { PlanReply } from '../services/plannerWorker';
import { levelForXp } from '../domain/player/xp';
import { openPlanner } from '../services/planner';
import { quoteStore } from '../services/quoteStore';
import { useStore } from './store';
import { useBridge } from './bridge';
import { usePlayerState } from './playerStateContext';
import { useTradeRestriction } from './hooks/useTradeRestriction';
import { usePlanningIntent } from './planningIntent';
import { useFunding } from './fundingPlanContext';
import { DecisionCtx, PlanWindowCtx, type DecisionValue } from './decision';

/** Holds the Decision's window above the providers that prepare for it (readiness, funding, the bridge). */
export function PlanWindowProvider({ children }: { children: ReactNode }) {
  const [window, setWindow] = useState<readonly Step[]>([]);
  const value = useMemo(() => ({ window, setWindow }), [window]);
  return <PlanWindowCtx.Provider value={value}>{children}</PlanWindowCtx.Provider>;
}

export function DecisionProvider({ children }: { children: ReactNode }) {
  const { progress, mode, steps, foodPicks, setWaitStarted } = useStore();
  const { state } = usePlayerState();
  const bridge = useBridge();
  const waits = useWaits(progress.waitStartedAt, steps);
  // A waiting step's timer starts when the game shows it past its first stage (the farming contract taken).
  const instruction = bridge.questInstruction;
  useEffect(() => {
    const step = instruction && !instruction.peeking ? steps.find(s => s.id === instruction.stepId) : undefined;
    if (step?.activity?.wait && instruction!.stageAt > 0) setWaitStarted(step.id, new Date().toISOString());
  }, [instruction, steps, setWaitStarted]);
  const trade = useTradeRestriction();
  const { intent, readOnly } = usePlanningIntent();
  const levelsKey = Object.entries(bridge.xp ?? {}).map(([skill, xp]) => `${skill}${levelForXp(xp ?? 0)}`).join() + JSON.stringify(progress.levels);
  // Planning is event driven: XP inside a level, walking and item pickups are applied together at most every 2 s, while a
  // new level, quest, bank read, grave, character or mode replans at once. A RuneLite tick never runs the planner by itself.
  const structure = `${state.player}|${state.mode}|${state.connected}|${levelsKey}|${state.quests.known ? state.quests.value.join(',') : -1}|${state.owned?.bankSeen}|${state.owned?.bankSavedAt ?? ''}|${state.position.known}|${bridge.gear?.grave?.since}`;
  const [reply, setReply] = useState<PlanReply | null>(null), [failure, setFailure] = useState<Error | null>(null);
  const [heldState, heldXp, heldGear, heldStats] = useHeld([state, bridge.xp, bridge.gear, bridge.stats] as const, structure, (reply?.ms ?? 0) * REST);
  const { board, mapping } = useSyncExternalStore(quoteStore.subscribe, quoteStore.getState);
  const { observed } = useFunding();
  const facts: PlanFacts = {
    state: heldState, mode, progress, foodPicks, stats: heldStats, xp: heldXp, gear: heldGear, foes: bridge.combatLog?.foes ?? null, observed,
    questStates: bridge.questStates ?? null, questInstruction: bridge.questInstruction, activeStepId: bridge.activeStepId,
    questPoints: bridge.questPoints, totalLevel: bridge.totalLevel, accountType: bridge.accountType,
    board, mapping, trade: trade.state, intent: readOnly ? null : intent, waits,
  };
  const planner = useRef<ReturnType<typeof openPlanner> | null>(null);
  useEffect(() => {
    const opened = planner.current = openPlanner(setReply, setFailure);
    return () => { opened.close(); planner.current = null; };
  }, []);
  // Asked after the page is drawn: facts that arrive together (food picks, prices) share one plan. A kill or a measured pace alone asks for none.
  const { foes: _foes, observed: _observed, activeStepId: _step, totalLevel: _total, stats: _stats, ...asks } = facts;
  useEffect(() => {
    const timer = setTimeout(() => planner.current?.plan(facts), !board && quoteStore.getState().loading ? PRICES_MS : 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, Object.values(asks));
  if (failure) throw failure;
  // The plan of another character or mode is never shown while the new one is worked out.
  const own = reply && (!reply.decision || (reply.decision.characterId === (heldState.player ?? 'offline') && reply.decision.mode === heldState.mode));
  const value: DecisionValue = own ? reply : NO_DECISION;
  // Published upward only when its steps change: a new array of the same steps must not recompute readiness.
  const { setWindow } = useContext(PlanWindowCtx);
  const windowKey = JSON.stringify(value.window.map(s => [s.id, s.type, s.itemsRequired, s.pacing]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setWindow(value.window), [windowKey, setWindow]);
  return <DecisionCtx.Provider value={value}>{children}</DecisionCtx.Provider>;
}

const NO_DECISION: DecisionValue = { decision: null, window: [], pending: true };
/** How long the first plan waits for prices that are still loading. */
const PRICES_MS = 1500;
/** The planner rests this many times as long as its last plan took, while only XP, items or the place change. */
const REST = 4;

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

/** A tuple that follows `key` at once, while its other changes are applied together: 2 s after the first, and at most once in `restMs`. */
function useHeld<T extends readonly unknown[]>(value: T, key: string, restMs: number): T {
  const [held, setHeld] = useState({ value, key });
  const latest = useRef({ value, key }), applied = useRef(0);
  latest.current = { value, key };
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moved = held.key !== key || value.some((item, index) => item !== held.value[index]);
  useEffect(() => {
    if (!moved) return;
    const apply = () => { pending.current = null; applied.current = Date.now(); setHeld(latest.current); };
    if (held.key !== key) { apply(); return; }
    pending.current ??= setTimeout(apply, Math.max(2000, applied.current + restMs - Date.now()));
  });
  useEffect(() => () => { if (pending.current) clearTimeout(pending.current); }, []);
  return held.key === key ? held.value : value;
}
