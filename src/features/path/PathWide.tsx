// "Path": the Journey spread of the Ledger. The left page is the planner's order of open quests, the right page
// the chosen step with its ribbons, and the hotbar under the book holds the step's actions. The order and the step are in view at once.

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { stepById } from '../../data';
import { useStore } from '../../state/store';
import { useQuestPoints } from '../../state/hooks/useQuestPoints';
import { isClosed } from '../../domain/quests/next-step';
import { gameReadsOpen } from '../../domain/quests/accountSync';
import { useBridge } from '../../state/bridge';
import { useActiveActivity, useTrackedTraining } from '../../state/readinessContext';
import { CockpitWorkspace } from './CockpitWorkspace';
import { useWiki } from '../reference/WikiDrawer';
import { findSubStep, instructionSubStep, subStepNpcInfo } from '../../domain/quests/subStep';
import { GearBanner } from '../gear/GearPrompt';
import { TrackedSkillCard } from './step/TrackedSkillCard';
import { AccountSync } from '../../ui/AccountSync';
import { Welcome } from './Welcome';
import { ManualConfirm } from './ManualConfirm';
import { RunCards } from '../skills/RunCards';
import { Eyebrow, Icon, Page } from '../../ledger';
import { PLAN_PENDING, objectiveSteps, plannerOrder, useDecision, usePlanPending } from '../../state/decision';
import { PlannerOrder } from './PlannerOrder';
import { AfterQuests } from './AfterQuests';
import { usePlayerState } from '../../state/playerStateContext';
import { modeQuestsDone, questCatalogue, questEvidence } from '../../domain/planning/catalogue';
import type { CommittedDecision } from '../../domain/planning/contracts';
import { collectsGrave } from '../../domain/travel/grave';

/** What the player does before the step itself. */
const PREPARES: ReadonlySet<string> = new Set(['BUY', 'WITHDRAW', 'EQUIP', 'GATHER', 'EARN', 'TRAIN']);

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function PathWide({ focusStep, focusKey }: { focusStep?: string; focusKey: number }) {
  const { progress, mode, maxQp, steps, setStep, notify } = useStore();
  const qp = useQuestPoints();
  const { advance, navTarget, questInstruction, state, inGame, activeStepId, questStates, dismissSetback } = useBridge();
  const { setSuggested } = useWiki();
  const training = useTrackedTraining();
  const activity = useActiveActivity();
  const decision = useDecision(), pending = usePlanPending();
  const { state: player } = usePlayerState();
  // An optional quest that waits on a check (Shield of Arrav's stage or partner) does not hold the F2P checkpoints back.
  const waiting = useMemo(() => { const kind = decision?.activeAction.kind;
    const quest = kind === 'MANUAL_WAIT' || kind === 'VERIFY' ? questCatalogue.find(q => q.id === decision!.objectiveId) : undefined;
    return quest && steps.find(s => s.id === quest.stepIds[0])?.optional ? quest.id : null; }, [decision, steps]);
  // Every quest of the mode observed complete in the game, or optional and waiting or closed in the route (setAsideQuests): the Path offers the skill
  // checkpoints instead of waiting for a quest, naming the optional one left.
  const { done: questsDone, optional } = useMemo(() => modeQuestsDone(mode, steps, progress,
    questEvidence(questCatalogue, questStates ?? null, player.quests.known ? player.quests.value : null, null), waiting), [mode, questStates, player.quests, waiting, steps, progress]);
  // The committed Decision's step; with none (offline, waiting for data) nothing is current.
  // A Decision whose current action has no step of its own (VERIFY a level) still has an objective: its quest's first open step.
  const objectiveStart = useMemo(() => { const own = objectiveSteps(decision); return steps.find((s) => own.has(s.id) && !isClosed(progress, s.id)) ?? null; }, [decision, steps, progress]);
  const suggested = activity.source === 'training' ? null : activity.step ?? objectiveStart;
  // Without a Decision nothing is "current", and no step is guessed from the old guide's order (2.82.4): the page waits
  // for the planner, or shows a step a link opened.
  const [selectedId, setSelectedId] = useState(() => focusStep ?? suggested?.id ?? null);
  const [switching, startSwitch] = useTransition();
  const action = decision?.activeAction, execution = action?.trainingStep && action.trainingStep.id === action.stepId ? action.trainingStep : action?.executionStep;
  const selected = execution && selectedId === execution.id ? execution : steps.find((s) => s.id === selectedId) ?? suggested;
  const center = useRef<HTMLDivElement>(null);

  const select = useCallback((id: string, focus = true) => {
    if (!stepById.has(id) && execution?.id !== id) return;
    startSwitch(() => setSelectedId(id));
    // A new step — from the start: the central column scrolls by itself, the page stays still.
    center.current?.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' });
    if (focus) window.setTimeout(() => center.current?.querySelector<HTMLElement>('.step-view-title')?.focus({ preventScroll: true }), 0);
  }, [execution?.id]);

  // Navigation by the link #/step/S3-05: once per visit, so a mark (a new planner pick) does not pull the page back to it.
  const linked = useRef('');
  useEffect(() => {
    const visit = `${focusStep}:${focusKey}`;
    if (!focusStep || linked.current === visit || !steps.some((s) => s.id === focusStep)) return;
    linked.current = visit;
    select(focusStep);
  }, [focusStep, focusKey, steps, select]);


  // The step is done in the game (RuneLite): as after the "Mark as done" button — the next one is in the centre.
  // "Mark as done" here or in the game: the planner decides again from the new marks, and the centre follows its step.
  const [follow, setFollow] = useState(false);
  const seenAdvance = useRef(advance?.nonce);
  useEffect(() => {
    if (!advance || advance.nonce === seenAdvance.current) return;
    seenAdvance.current = advance.nonce;
    setFollow(true);
  }, [advance]);

  /** "Mark as done": the step closes, the next unclosed one is at once in the centre. */
  const complete = (id: string, status: 'done' | 'skipped' = 'done') => {
    // The connected game is the truth: a quest it reads as unfinished is not marked done by hand (Skip still sets it aside).
    const step = stepById.get(id);
    if (status === 'done' && step && state === 'online' && questStates && gameReadsOpen(step, questStates.states)) {
      notify(`The game shows ${step.title} as not finished, so it stays open.`);
      return;
    }
    const after = near(order.findIndex((row) => row.stepId === id) + 1);
    setStep(id, status);
    setFollow(true);
    // With no planner pick to follow (offline, or the pick was this step) the next row of the order opens; a new pick still takes over.
    if (after && (!suggested || suggested.id === id)) select(after.id);
  };
  useEffect(() => {
    if (!follow || !suggested || isClosed(progress, suggested.id)) return;
    setFollow(false);
    select(suggested.id);
  }, [follow, progress, suggested, select]);

  // The dossier column is never an empty hint: with nothing chosen by hand it shows the NPC of the current sub-step (or the step's own NPC);
  // with neither, the column folds away and the step takes its width.
  const dossierNpc = useMemo(() => {
    if (!selected) return null;
    const confirmed = state === 'online' && inGame && activeStepId === selected.id && questInstruction?.stepId === selected.id;
    const sub = isClosed(progress, selected.id) ? null : confirmed ? instructionSubStep(selected, questInstruction) : findSubStep(selected, navTarget);
    return (sub ? subStepNpcInfo(selected, sub) : null) ?? (confirmed ? null : selected.npc ?? null);
  }, [selected, progress, navTarget, questInstruction, state, inGame, activeStepId]);
  const dossierKey = dossierNpc?.nameEn ?? null;
  useEffect(() => {
    setSuggested(dossierNpc);
    return () => setSuggested(null);
    // Only the NPC's name matters: a new status poll gives a new object for the same NPC.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dossierKey, setSuggested]);

  // Marking the Decision's own step done hands the choice back to the planner; another step's mark opens the Decision's step.
  const upcoming = suggested && selected?.id !== suggested.id ? suggested : undefined;

  // Previous/Next follow the planner's live order of quests, never the guide's written order between quests.
  const order = useMemo(() => plannerOrder(decision, progress), [decision, progress]);
  const ranked = order.findIndex((row) => selected?.followsMethod ? row.id === decision?.objectiveId : row.stepId === selected?.id);
  const near = (index: number) => steps.find((s) => s.id === order[index]?.stepId);

  return (
    <div className="path-wide la-spread">
      <h1 className="visually-hidden">Path</h1>
      <Page side="l" className="path-road" label="Route">
        <Eyebrow>YOUR PATH</Eyebrow>
        <h2 className="la-t" style={{ marginTop: 4 }}>The planner's order</h2>
        <div className="la-chips" style={{ marginTop: 8, marginBottom: 10 }}>
          <span className="la-chip">{qp} → {maxQp} QP</span>
          <button type="button" className="la-btn la-d rail-now" style={{ padding: '3px 10px', marginLeft: 'auto' }} disabled={!suggested || selected?.id === suggested.id} onClick={() => { if (suggested) select(suggested.id); }}>
            <Icon name="target" size={12} /> TO THE CURRENT STEP
          </button>
        </div>
        <div className="la-scroll">
          <PlannerOrder rows={order} confidence={decision?.confidence ?? null} selectedId={selected?.id ?? ''} onSelect={(id) => select(id, false)}
            updatesWhen={decision?.expectedNext.evidenceRequired.map((e) => e.predicate) ?? []}
            empty={!decision && questsDone ? `Every ${mode === 'f2p' ? 'F2P ' : ''}quest is done${optional ? `; ${optional} is optional and set aside` : ''}. Choose what to train next on the right.` : undefined} />
        </div>
      </Page>
      {training ? <Page side="r" label="Training plan"><div className="la-scroll"><TrackedSkillCard /></div></Page> : !selected ? (
        <Page side="r" label="Next action"><div className="la-scroll">
          {(!decision || waiting) && questsDone ? <><ManualConfirm /><AfterQuests waiting={optional} /></> : <>
          <Eyebrow>THE PLANNER'S NEXT ACTION</Eyebrow>
          <h1 className="la-t">{decision ? decision.activeAction.title : 'Waiting for the planner'}</h1>
          {decision ? <DecisionReasons decision={decision} />
            : <p className="muted">{pending ? PLAN_PENDING : 'Connect RuneLite and log in, or open a quest from the Journal.'}</p>}
          </>}
          <Welcome />
          <RunCards />
        </div></Page>
      ) : <CockpitWorkspace
        key={selected.id}
        step={selected}
        suggested={selected.id === suggested?.id}
        onDone={complete}
        nextId={upcoming?.id}
        prev={ranked > 0 ? near(ranked - 1) : undefined}
        next={near(ranked + 1)}
        onSelect={select}
        position={ranked >= 0 ? { at: ranked, total: order.length } : null}
        busy={switching}
        scrollRef={center}
        notices={<>
          {decision && action && selected.id === suggested?.id && (execution || PREPARES.has(action.kind)) && <section className="card" aria-label={action.executionStep ? 'Combat strategy' : 'Next action'}>
            {PREPARES.has(action.kind) && (action.kind !== 'TRAIN' || !execution) && <p className="eyebrow">Do this first</p>}
            <strong>{decision.activeAction.title}</strong>
            {decision.activeAction.executionStep && !collectsGrave(action)
              ? <details><summary>Compare preparation strategies</summary><ul className="small">{decision.why.map((why, i) => <li key={i}>{why}</li>)}</ul></details>
              : <DecisionReasons decision={decision} />}
            {collectsGrave(action) && <button type="button" className="btn btn-ghost btn-sm" onClick={dismissSetback}>Go on without them</button>}
          </section>}
          <Welcome />
          <ManualConfirm />
          <AccountSync compact />
          <RunCards />
          <TrackedSkillCard />
          {/* A combat step has its own advice in the card — the banner does not repeat it. */}
          {!selected.foes?.length && <GearBanner step={selected} />}
        </>}
      />}
    </div>
  );
}

/** Why this action, in the action's own words; how the planner weighed the other objectives stays folded away. */
function DecisionReasons({ decision }: { decision: CommittedDecision }) {
  const own = decision.activeAction.reasons.filter((reason) => reason && reason !== decision.activeAction.title);
  const weighed = decision.why.slice(decision.activeAction.reasons.length);
  return <>
    {own.length > 0 && <ul className="small">{own.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
    {weighed.length > 0 && <details className="small"><summary>How the planner chose</summary><ul>{weighed.map((reason) => <li key={reason}>{reason}</li>)}</ul></details>}
  </>;
}
