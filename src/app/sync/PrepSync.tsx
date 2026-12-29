// The preparation plan — into the game (protocol 6). The app computes it for the "What you need" card (prepPlan.ts); the same plan
// goes to the plugin in the shared snapshot, and it draws the readiness percent, "do not take now", the recovery mode, advice about weight
// and the bag next to its live item list. It draws nothing; with a protocol below 6 it does nothing.

import { useEffect, useRef, useState } from 'react';
import { useBridge } from '../../state/bridge';
import { gateAllows } from '../../domain/persistence/profiles';
import { useStore } from '../../state/store';
import { isClosed } from '../../domain/quests/next-step';
import { useDecision, useDecisionWindow } from '../../state/decision';
import { routedWalk } from '../../services/routedWalk';
import { roadFrom } from '../../domain/prep/oneTrip';
import { useReadinessEngine, useActiveActivity } from '../../state/readinessContext';
import { usePlayerState } from '../../state/playerStateContext';
import { planPayload } from '../../domain/prep/prepEnvelope';
import { checkStatus, supportsSnapshot } from '../../services/runeliteBridge';
import { useUpgradeRecommendation } from '../../features/path/combat/UpgradePrompt';
import type { Step } from '../../types';
import { detourInPlan, procurementDetour, type Detour } from '../../domain/travel/detours';
import { fairyRingsUnlocked, oneTimeUsedOf, transportKey, travelInputOf } from '../../domain/travel/travelInput';
import { decideTransport, publishTransport, transportSources, transportTarget } from '../../domain/readiness/liveTransport';
import type { RecommendedTransport } from '../../domain/travel/transport';
import { planTravelSupplies } from '../../domain/readiness/travelSupplies';
import { useReadinessVerdict } from '../../features/path/prep/ReadinessVerdict';

/** How often the position is read for the purchase detour: the text is rounded, so the snapshot does not change on every step. */
const DETOUR_POLL_MS = 15_000;
/** How long the landing tile of a teleport stands in for the position: long enough for the status to catch up, short enough that walking on is not ignored. */
const FRESH_MOVE_MS = 4_000;

export function PrepSync() {
  const { state, plugin, setPrepPart, gate } = useBridge();
  const { progress } = useStore();
  // The same step every screen shows (tracked training, else the game step the Decision follows, else the Decision's).
  const { step } = useActiveActivity();
  // Another character in the game than the open profile gets no plan: its place and spellbook would mix with this profile's bag.
  const live = state === 'online' && supportsSnapshot(plugin?.protocol ?? null) && gateAllows(gate);
  const open = Boolean(step) && !isClosed(progress, step!.id);

  // There is no step in the game, the step is closed or the plugin is old — there is no plan in the snapshot.
  useEffect(() => {
    if (live && !open) setPrepPart('plan', null);
  }, [live, open, setPrepPart]);

  return live && step && open ? <StepPlan step={step} /> : null;
}

function StepPlan({ step }: { step: Step }) {
  const { setPrepPart, stats, gear, owned, moves, questInstruction, chronicleCharges, questsDone } = useBridge();
  const { progress, mode } = useStore();
  const { prices } = usePlayerState();
  const upgrade = useUpgradeRecommendation(step);
  const engine = useReadinessEngine();
  const plan = engine.plan(step, { upgrade });
  // A purchase or pick-up worth a stop on the way: judged by where the player is now, read every few seconds, not on every tick.
  const [detour, setDetour] = useState<Detour | null>(null);
  const [transport, setTransport] = useState<RecommendedTransport | null>(null);
  const planRef = useRef(plan);
  planRef.current = plan;
  const ahead = useDecisionWindow();
  // The Decision's scope admits route searches for the walking legs; read at run time, so a new Decision does not restart the timer.
  const committed = useDecision();
  const scopeRef = useRef(committed);
  scopeRef.current = committed;
  // The road ahead: this step and the next open ones, for the supplies the teleports on it need.
  const road = roadFrom(ahead, step).filter((s) => !isClosed(progress, s.id));
  const nextStep = road[1] ?? null;
  const roadKey = road.map((s) => s.id).join(',');
  const bagRef = useRef({ levels: progress.levels, stats, gear, owned, mode, fairyRings: fairyRingsUnlocked(progress, questsDone), oneTimeUsed: oneTimeUsedOf(progress), questsDone, state: engine.ctx.state, priceOf: prices.buyPriceOf, questInstruction, nextStep, road });
  bagRef.current = { levels: progress.levels, stats, gear, owned, mode, fairyRings: fairyRingsUnlocked(progress, questsDone), oneTimeUsed: oneTimeUsedOf(progress), questsDone, state: engine.ctx.state, priceOf: prices.buyPriceOf, questInstruction, nextStep, road };
  // The objective: the quest line the game confirms (never a temporary arrow), otherwise the step's own place.
  const to = transportTarget(step, questInstruction)?.point;
  // A teleport or a boat ride is a jump: the way is judged again at once from where the player landed, not at the next poll.
  const lastMove = moves[moves.length - 1];
  const lastMoveAt = lastMove?.at ?? 0;
  const lastMoveRef = useRef(lastMove);
  lastMoveRef.current = lastMove;
  const coins = engine.ctx.state.coins.bag.known ? engine.ctx.state.coins.bag.value : null;
  // What the ways need changed in the bag or the bank (runes bought, a tablet withdrawn): judged again at once, not at the next poll.
  const things = transportKey(gear, owned);
  useEffect(() => {
    let dead = false;
    const run = async () => {
      // The landing tile of a jump seen a moment ago is the position (the status call may not have caught up yet); otherwise ask the game.
      const m = lastMoveRef.current;
      const landed = m && m.to && Date.now() - m.at < FRESH_MOVE_MS ? m.to : null;
      const st = await checkStatus();
      if (dead) return;
      const live = st.online && st.inGame;
      const pos = landed ?? (live ? st.pos : null);
      const b = bagRef.current;
      const sourceOf = transportSources(b.state, b.priceOf);
      const charges = live ? st.chronicleCharges : null;
      // What the road ahead needs: a shop by the way that sells it becomes a "stock up" line. The road starts at the current objective, not at the
      // player: a shop passed on this leg can only serve the legs after it (this leg's own way is judged by decideTransport itself).
      const supplies = pos ? planTravelSupplies({
        steps: b.road, from: null, instruction: b.questInstruction, levels: { ...b.levels, ...(b.stats ?? {}) }, members: b.mode === 'members',
        gear: b.gear, owned: b.owned, spellbook: live ? st.spellbook : null, chronicleCharges: charges, questsDone: b.questsDone, fairyRings: b.fairyRings, sourceOf,
      }) : null;
      const input = {
        step, pos, instruction: b.questInstruction, nextStep: b.nextStep,
        levels: b.levels, stats: b.stats, gear: b.gear, owned: b.owned, mode: b.mode, fairyRings: b.fairyRings, oneTimeUsed: b.oneTimeUsed, questsDone: b.questsDone, priceOf: b.priceOf,
        homeCooldownSec: live ? st.homeTeleportSeconds : null,
        minigameCooldownSec: live ? st.minigameTeleportSeconds : null,
        // An unread cooldown stays a check, including with an older plugin.
        homeCooldownKnown: live && st.homeTeleportKnown === true,
        ...(live ? { spellbook: st.spellbook, chronicleCharges: charges } : {}),
        sourceOf, supplies,
      };
      // Real walks for the legs from the player and to the target (2.82.7); without a Decision or a position, straight lines.
      const scope = scopeRef.current, target = to;
      const walk = scope && pos && target ? await routedWalk(scope, pos, target, (w) => decideTransport({ ...input, walk: w }), b.mode === 'members' ? { ...b.levels, ...(b.stats ?? {}) }.agility : 0) : undefined;
      if (dead) return;
      const decision = decideTransport({ ...input, walk });
      publishTransport(decision);
      setTransport(decision.recommended);
      const at = decision.to;
      if (!pos || !at || decision.skipped) { setDetour(null); return; }
      // The bag and the levels: a teleport that is ready shortens the way to the stop.
      const t = travelInputOf({ from: pos, to: at, levels: b.levels, stats: b.stats, gear: b.gear, owned: b.owned, mode: b.mode, fairyRings: b.fairyRings, oneTimeUsed: b.oneTimeUsed, questsDone: b.questsDone,
        ...(live ? { spellbook: st.spellbook, chronicleCharges: charges } : {}) });
      setDetour(procurementDetour({ plan: planRef.current, stepId: step.id, from: pos, to: at, coins, travel: t }));
    };
    void run();
    const t = window.setInterval(() => void run(), DETOUR_POLL_MS);
    return () => { dead = true; window.clearInterval(t); };
    // The plan is read from a ref when the timer fires: a new plan object on every render must not restart the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.id, to?.x, to?.y, to?.plane, plan.now.length, plan.soon.length, coins, lastMoveAt, things, mode, nextStep?.id, roadKey, chronicleCharges]);
  // The step left the game: its decision is not the current one any more.
  useEffect(() => () => publishTransport(null), [step.id]);
  // The verdict of this step as the app shows it: the plugin puts it on the bank card and under the Advice tab.
  const { verdict } = useReadinessVerdict(step);
  const payload = planPayload(plan, { detour: detourInPlan(detour, plan), transport, readiness: { status: verdict.level, headline: verdict.headline }, membershipOver: mode === 'members' && gear?.member === false });
  const key = JSON.stringify(payload);
  useEffect(() => {
    setPrepPart('plan', payload);
    // payload is recomputed on every render — we watch the content through key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, setPrepPart]);
  return null;
}
