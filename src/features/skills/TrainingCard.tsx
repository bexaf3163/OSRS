// "What to train with": a skill training method up to the goal — by level, mode and items.
// The calculation is lib/trainingRouter.ts; here only the display. It starts and buys nothing: the arrow is by the player's button.

import { useMemo } from 'react';
import type { Step, TrainingGoal } from '../../types';
import { levelById } from '../../data';
import { useStore } from '../../state/store';
import { useBridge } from '../../state/bridge';
import { usePlayerState } from '../../state/playerStateContext';
import { adviseTraining, ladderFrom, methodsFor, questTrainingStep, type MethodView, type TrainingAdvice } from '../../domain/training/trainingRouter';
import { formatHours, rateText } from '../../domain/training/trainingText';
import { atLevel } from '../../domain/training/levelCopies';
import { stagesOf } from '../../domain/training/stages';
import { actionForm } from '../../domain/player/pacing';
import { levelOf } from '../../domain/player/playerState';
import { trainingNav } from '../../domain/training/trainingNav';
import { goalArrows } from '../../domain/combat/rangedAmmo';
import { MAX_LEVEL, xpForLevel } from '../../domain/player/xp';
import { methodStop, type MethodStop } from '../../domain/training/skillFocus';
import type { NavTargetPayload } from '../../services/runeliteBridge';
import { NavigateButton } from '../../ui/NavigateButton';
import { usePriceView } from '../../state/hooks/usePriceView';
import { equipmentLine } from '../../domain/training/trainingKit';
import { F2P_ORDER, F2P_SKILL_ADVICE, f2pAdviceFor } from '../../domain/training/f2pSkillAdvice';
import { useTradeRestriction } from '../../state/hooks/useTradeRestriction';
import { useDropAdvice } from '../../state/hooks/useDropAdvice';
import { trackedTrainingContext } from '../../domain/training/skillTrack';
import { setTracked, useTracked } from '../../state/hooks/useTracked';
import { SKILL_NAMES, type SkillName } from '../../domain/training/skillTrack';
import { hrefTo } from '../../domain/pages/pages';

/** Skill advice from the shared player state; recomputed when levels, items, mode or style change. */
export function useTrainingAdvice(skill: string | null, target: number, followed: string | null = null, untilChange = false): TrainingAdvice | null {
  const { mode } = useStore();
  const { state } = usePlayerState();
  const { xp, xpRate } = useBridge();
  const tracked = useTracked();
  const context = useMemo(() => trackedTrainingContext(tracked, skill ?? '', state, mode), [tracked, skill, state, mode]);
  const have = skill ? xp?.[skill] ?? null : null;
  const measured = skill ? xpRate(skill) : null;
  // The exchange and the trade restriction: what a combat method's arrows, runes and drops are worth, as on the route's steps.
  const prices = usePriceView(true);
  const trade = useTradeRestriction();
  return useMemo(() => {
    if (!skill) return null;
    const input = { skill, target, ...context, xp: have, measuredXph: measured, prices, restriction: trade.state, followed, untilChange };
    const advice = adviseTraining(input);
    if (advice.level === null || advice.level <= 1 || advice.level >= advice.target) return advice;
    // The guide from level 1: the same router at level 1, so passed stages read as the route that led here.
    const fromOne = adviseTraining({ ...input, target: advice.target, untilChange: false, state: atLevel(input.state, skill, 1), xp: null, measuredXph: null, followed: null }).path;
    const ahead = untilChange ? adviseTraining({ ...input, untilChange: false }).path : advice.path;
    return { ...advice, ladder: ladderFrom(fromOne, ahead, advice.level) };
  },
    [skill, target, context, have, measured, prices, trade.state, followed, untilChange],
  );
}

/** The training engine's next method change for any skill of this player, the Skills goal when the planner needs
 * none; computed on first use and kept until levels, items, mode or style change. */
export function useMethodStops(): (skill: string) => MethodStop | null {
  const { mode } = useStore();
  const { state } = usePlayerState();
  const tracked = useTracked();
  const prices = usePriceView(true);
  const trade = useTradeRestriction();
  return useMemo(() => {
    const stops = new Map<string, MethodStop | null>();
    return (skill: string) => {
      if (!stops.has(skill)) stops.set(skill, methodStop(adviseTraining({
        skill, target: MAX_LEVEL, ...trackedTrainingContext(tracked, skill, state, mode),
        prices, restriction: trade.state, untilChange: true,
      })));
      return stops.get(skill) ?? null;
    };
  }, [mode, state, tracked, prices, trade.state]);
}

/** A map point for a method: only from the place dictionary by key — without guessing from the text. */
export function methodNav(v: MethodView): NavTargetPayload | null {
  return trainingNav(v.method);
}

const skillTitle = (id: string) => levelById.get(id)?.name ?? id;

function Alternative({ v }: { v: MethodView }) {
  const m = v.method;
  return (
    <li>
      <strong>{m.name}</strong>
      {/* The same summary as the recommendation (adviseTraining's one formatter): rate, coins an hour, what to get first. */}
      <span className="muted"> — {m.where}{v.reason ? `; ${v.reason}` : ''}</span>
      {m.manualSetup && <span className="muted"> · manual setup: {m.manualSetup}</span>}
    </li>
  );
}


/** Skills whose rate engines read the worn gear (combatRates, slayerRates). */
const GEAR_RATED = ['attack', 'strength', 'defence', 'ranged', 'magic', 'slayer'];

export function TrainingCard({ skill, target, followed = null, view = 'full', advice: given }: { skill: string; target: number; followed?: string | null; view?: 'full' | 'summary' | 'analysis'; /** Advice the page already computed for this skill and goal. */ advice?: TrainingAdvice }) {
  const own = useTrainingAdvice(given ? null : skill, target, followed);
  const advice = given ?? own;
  const { state } = usePlayerState();
  const { xp, pointInGame } = useBridge();
  const { steps, progress } = useStore();
  const tracked = useTracked();
  const prices = usePriceView(true);
  const dropAdvice = useDropAdvice();
  // The engine's own tool/kit decision for the method on this card (upgrade, kept tool or the items used), not a fixed note.
  const equipmentHint = useMemo(() => advice ? equipmentLine(advice, state, prices) : null, [advice, state, prices]);
  // T11: the arrows for the whole goal, leg by leg against each leg's opponent, with the bow and arrows the kit picks now.
  const arrows = useMemo(() => {
    if (skill !== 'ranged' || !advice?.best || advice.level === null) return null;
    const legs = advice.path.length ? advice.path : [{ method: advice.best.method, fromLevel: advice.level, toLevel: target }];
    // Without the live XP the count starts at the beginning of the level: a little more than needed, never less.
    return goalArrows(legs, state, xp?.ranged ?? xpForLevel(advice.level), prices);
  }, [skill, advice, state, xp, target, prices]);
  if (!advice) return null;
  if (advice.level === null) return <section className="training" aria-label="What to train with"><p className="small muted">Level not checked. Connect RuneLite or enter your level in Reference → Levels and live experience.</p></section>;
  if (advice.level >= target) return view !== 'full' ? <section className="training training-summary" aria-label="What to train with">
    <p className="training-now"><strong>{skillTitle(skill)} checkpoint reached</strong> · level {advice.level}</p>
    <p className="small muted">{state.mode === 'f2p' ? f2pAdviceFor(skill)?.reason ?? 'Your selected training goal is complete.' : 'Your selected training goal is complete.'}</p>
  </section> : null;
  const quest = view === 'summary' && !tracked && questTrainingStep(advice, state, steps, progress);
  if (quest) return <section className="training training-summary" aria-label="What to train with">
    <p className="training-now"><strong>Quest checkpoint: {quest.title}</strong></p>
    <p className="small muted">Use the existing quest guide for this XP reward instead of grinding to {target}. Its preparation and prerequisites are checked there.</p>
    <button type="button" className="btn btn-primary btn-sm training-follow" onClick={() => {
      void pointInGame(quest);
      window.location.hash = hrefTo.step(quest.id);
    }}>Open quest guide</button>
  </section>;
  const { best } = advice;
  // The method the game follows (a tracked plan) leads the card with this player's figures; the pick, when it differs, is one line under it.
  const shown = advice.followed ?? best;
  // The drop the loot figure counts: bury, cook, sell or leave it, by the same rule as Money.
  const drop = shown?.method.lootName ? dropAdvice(shown.method.lootName) : null;
  const nav = shown ? methodNav(shown) : null;
  const legEnd = advice.actionTarget ?? target;
  const count = advice.actionsLeft;
  const showOthers = advice.others.length > 0;
  const summary = view !== 'analysis';
  const analysis = view !== 'summary';
  const DetailSection = view === 'full' ? 'details' : 'section';
  const DetailHeading = view === 'full' ? 'summary' : 'h3';
  return (
    <section className={`training training-${view}`} aria-label={view === 'analysis' ? 'Method analysis' : 'What to train with'}>
      {summary && <>
      {/* The skill page's own header already names the skill, its level and goal. */}
      {view === 'full' && <p className="readiness-head">
        <strong>What to train with: {skillTitle(skill)}</strong> <span className="muted">— now {advice.level}, goal {target}</span>
      </p>}
      {view === 'full' && <GoalChoice skill={skill} />}
      {best ? (
        <>
          <div className="training-recommendation">
            <div className="training-method">
              <h3 aria-level={2}>{advice.followed ? 'Your plan (the game follows it)' : 'Recommended method'}</h3>
              <p className="training-now"><strong>{shown!.method.name}</strong>{advice.actionTarget != null && (!advice.followed || shown!.method.id === best.method.id) && <span className="muted"> · to {advice.actionTarget}</span>}</p>
              {equipmentHint && <p className="small muted training-equipment"><strong>Equipment:</strong> {equipmentHint}</p>}
              {view === 'full' ? <p className="small muted">{shown!.reason}</p> : <>
                <p className="small muted">{shown!.method.xph ? `${[...new Set(shown!.method.xph.map(n => Math.round(n).toLocaleString('en-US')))].join('–')} XP/h · ${shown!.method.rateSource === 'model' ? 'Estimated for your setup' : 'Guide estimate'}` : `XP rate not estimated${GEAR_RATED.includes(skill) && state.equipmentKnown !== true ? ': it needs your worn gear, read when RuneLite is connected' : ''}`}</p>
                <p className="small training-economics">
                  {/* The net the choice used: loot and supplies alone carry the 10% planning margin on both sides and can read as a loss. */}
                  {shown!.method.marketNetPerHour != null && shown!.method.lootPerHour != null ? `Net ≈ ${shown!.method.marketNetPerHour < 0 ? '−' : '+'}${Math.abs(Math.round(shown!.method.marketNetPerHour)).toLocaleString('en-US')} gp/h at market prices`
                    : shown!.method.lootPerHour != null ? `Loot ≈ ${Math.round(shown!.method.lootPerHour).toLocaleString('en-US')} gp/h` : shown!.method.cost === 'free' ? `${Math.round(shown!.method.costPerHour ?? 0) ? 'Earnings' : 'Costs nothing · earnings'} not counted` : 'Earnings not estimated'}
                  {Math.round(shown!.method.costPerHour ?? 0) ? ` · Supplies ≈ ${Math.round(shown!.method.costPerHour!).toLocaleString('en-US')} gp/h` : shown!.method.costPerHour == null && shown!.method.cost === 'cost' ? ' · Supply cost unknown' : ''}
                </p>
                {drop && <p className="small training-drop">{drop.text}</p>}
                {shown!.method.rateWarning && <p className="notice">{shown!.method.rateWarning}</p>}
                {shown!.method.risk === 'high' && !shown!.method.rateWarning && <p className="notice">High-risk method. Check the plan before starting.</p>}
                {shown!.method.manualSetup && <p className="notice">Manual setup: {shown!.method.manualSetup}</p>}
              </>}
            </div>
            <div className="training-location"><h3>Location</h3><p>{shown!.method.where}</p>{view === 'summary' && SKILL_NAMES.includes(skill as SkillName)
              ? <button type="button" className="btn btn-primary btn-sm training-follow" onClick={() => {
                if (!setTracked(tracked?.skill === skill ? { ...tracked, target }
                  : { skill: skill as SkillName, mode: 'fast', freeOnly: state.mode === 'f2p', target })) return;
                window.location.hash = hrefTo.path();
              }}>{tracked?.skill === skill ? 'Continue training plan' : 'Follow training plan'}</button>
              : nav && <NavigateButton target={nav} label={`To the place: ${nav.label}`} />}</div>
          </div>
          {advice.followed && <p className="small">Recommended for you: <strong>{best.method.name}</strong>{view === 'full' && <> — {advice.reason}</>}</p>}
          {!advice.followed && (<>
          {count !== null && best.method.act && (
            <p className="small">≈ {count.toLocaleString('en-US')} more {actionForm(best.method.act, count)}{legEnd < target ? ` to level ${legEnd}` : ` to level ${target}`}.</p>
          )}
          {view === 'full' && arrows && arrows.shots.mid > 0 && (
            <p className="small ranged-arrows">
              To level {arrows.goalLevel}{arrows.changesKit ? ' through the planned equipment stages' : ` with ${arrows.bow} and ${arrows.arrow}`}: about {arrows.shots.mid.toLocaleString('en-US')} shots
              ({arrows.shots.low.toLocaleString('en-US')}–{arrows.shots.high.toLocaleString('en-US')}). Picking arrows up, about {arrows.lostPickingUp.mid.toLocaleString('en-US')} break;
              left on the ground, every shot costs one.{arrows.notCounted.length > 0 && ` Accuracy leaves out ${arrows.notCounted.join(', ')} (no ranged data).`}
            </p>
          )}
          {advice.time && (
            <p className="small">⏱ {formatHours(advice.time)} to {target}{best.method.batchActions !== undefined ? ' (assumes future supplies; purchasing time excluded)' : arrows?.changesKit ? ' (assumes planned gear; preparation time excluded)' : advice.time.source === 'wiki' ? ' (by the wiki speed — a guide)' : advice.time.source === 'model' ? (advice.upgrade || advice.path.length > 1 ? ' (for the levels and gear of each stage)' : ' (for your levels and gear)') : advice.time.source === 'forecast' ? ' (across your plan)' : ' (at your pace)'}.</p>
          )}
          {advice.coins && <p className="small">{coinsText(advice.coins)}</p>}
        {best.status === 'PREP' && best.missing.length > 0 && (
            <p className="small">First: <strong>{best.missing.map((x) => x.label).join(', ')}</strong> <a href={hrefTo.shopping()}>To the shopping list</a></p>
          )}
          {best.unchecked.length > 0 && <p className="small muted">Not checked: {best.unchecked.map((x) => x.label).join(', ')}{state.owned?.bankSeen ? '.' : ' — open the bank in the game.'}</p>}
          {view === 'full' && best.method.note && <p className="small muted">{best.method.note}</p>}
          </>)}
          {view === 'summary' && shown!.fundingShortfall != null && shown!.fundingShortfall > 0 && <p className="notice">Earn at least {shown!.fundingShortfall.toLocaleString('en-US')} gp for the missing next-trip kit first.</p>}
          {view === 'summary' && advice.followed && <>
            {shown!.missing.length > 0 && <p className="small">First: <strong>{shown!.missing.map(x => x.label).join(', ')}</strong> <a href={hrefTo.shopping()}>Shopping</a></p>}
            {shown!.unchecked.length > 0 && <p className="small muted">Not checked: {shown!.unchecked.map(x => x.label).join(', ')}{state.owned?.bankSeen ? '.' : ' — open the bank in the game.'}</p>}
          </>}
          {view === 'full' && <div className="actions">
            <a className="btn btn-ghost btn-sm" href={best.method.url} target="_blank" rel="noopener noreferrer">Wiki ↗</a>
          </div>}
        </>
      ) : (
        <p className="small muted">{advice.reason}</p>
      )}
      </>}
      {analysis && <>
      {view === 'analysis' && shown && <>
        <h2>{shown.method.name}</h2><p className="small">{shown.reason}</p>
        {shown.method.note && <p className="small muted">{shown.method.note}</p>}
        {arrows && arrows.shots.mid > 0 && <p className="small">To level {arrows.goalLevel}: approximately {arrows.shots.low.toLocaleString('en-US')}–{arrows.shots.high.toLocaleString('en-US')} shots with {arrows.bow} and {arrows.arrow}. Picking up arrows: about {arrows.lostPickingUp.mid.toLocaleString('en-US')} break; otherwise every shot costs one.{arrows.notCounted.length > 0 && ` Accuracy leaves out ${arrows.notCounted.join(', ')} (no ranged data).`}</p>}
      </>}
      {(advice.path.length > 0 || advice.quests.length > 0 || (view === 'analysis' && (advice.goalNeeds?.length ?? 0) > 0)) && <DetailSection className="small"><DetailHeading>Plan details</DetailHeading>
      {advice.path.length > 0 && (
        <ol className="stage-list" aria-label="Stages">
              {stagesOf(advice.ladder ?? advice.path, skill, state.mode).map((st, i) => (
                <li key={st.fromLevel} className={st.toLevel <= advice.level! ? 'is-done' : st.fromLevel <= advice.level! ? 'is-current' : undefined}>
                  <span className="stage-levels">{st.fromLevel}–{st.toLevel}</span>
                  <span>
                    <strong>{st.leg.method.name}</strong>{st.fromLevel <= advice.level! && st.toLevel > advice.level! && <span className="stage-now"> · you are here</span>}
                    {st.leg.method.xph && <span className="muted"> · {rateText(st.leg.method)}</span>}
                    {st.leg.method.where && <span className="stage-where muted">{st.leg.method.where}</span>}
                    {st.changes.length > 0 && <span className="stage-new">{i === 0 ? 'Bring' : 'New'}: {st.changes.join(', ')}</span>}
                  </span>
                </li>
              ))}
            </ol>
      )}
      {view === 'analysis' && advice.goalNeeds && <p className="small muted">Conditional goal supplies (estimate): {advice.goalNeeds.flatMap(n => n.type === 'item' ? [`${n.name} ×${(n.count ?? 1).toLocaleString('en-US')}${n.anyOf?.length ? ' or the listed equivalent' : ''}`] : []).join(', ')}.{skill === 'ranged' ? ' Includes preparation buffers; assumes safe arrow recovery.' : ''} Future funding and product sales are not assumed.</p>}
      {advice.quests.length > 0 && (
        <p className="small muted">Some levels are covered by quests: {advice.quests.map((q) => q.name).join('; ')}.</p>
      )}
      {advice.unlock && (
        <p className="small muted">Faster after a quest: {advice.unlock.method.name}{advice.unlock.method.xph ? ` (${rateText(advice.unlock.method)})` : ''} opens with {advice.unlock.quests.join(' and ')}.</p>
      )}
      </DetailSection>}
      {state.mode === 'f2p' && <MembersFromHere skill={skill} />}
      {showOthers && (
        <DetailSection className="small">
          <DetailHeading>Other methods{view === 'full' ? `: ${advice.others.length}` : ''}</DetailHeading>
          <ul>{advice.others.slice(0, 3).map((v) => <Alternative key={v.method.id} v={v} />)}</ul>
        </DetailSection>
      )}
      </>}
    </section>
  );
}

/**
 * For a training step: takes the lagging skill of the step's goal and shows "what to train with". Other steps, and combat steps that name their own
 * opponents and pace — nothing.
 */
export function StepTraining({ step }: { step: Step }) {
  const { state } = usePlayerState();
  const trig = step.inGame?.completionTrigger;
  // A combat step with its own opponents and pace (Minotaurs, Hill Giants) is itself the method: another place would contradict it.
  const ownMethod = Boolean(step.foes?.length && step.pacing);
  const order = useMemo(() => {
    if (ownMethod || trig?.type !== 'SKILL_LEVEL' || !trig.levels?.length || trig.items?.length) return [];
    // How much is left to the goal — for the lagging skill; the level is unknown — we take the first.
    const rows = trig.levels.map((l) => ({ skill: l.skill, target: l.level, lv: levelOf(state, l.skill) }));
    const open = rows.filter((r) => r.lv === undefined || r.lv < r.target);
    // A step that follows a skill's method shows that skill's card while it is open: the card, the tools and the arrow are one answer.
    const followed = open.find((r) => r.skill === step.followsMethod);
    // Then the biggest gap first; the skills after the card get one-line hints.
    const rest = open.filter((r) => r !== followed).sort((a, b) => (a.lv ?? 0) - a.target - ((b.lv ?? 0) - b.target));
    return followed ? [followed, ...rest] : rest;
  }, [ownMethod, trig, state, step.followsMethod]);
  const [pick, ...others] = order;
  if (!pick) return null;
  return (
    <>
      <TrainingCard skill={pick.skill} target={pick.target} />
      {others.map((r) => <OtherSkillHint key={r.skill} skill={r.skill} target={r.target} />)}
    </>
  );
}

/** Another open skill of the same step: the engine's method toward its level in one line; its page has the full card. */
function OtherSkillHint({ skill, target }: { skill: string; target: number }) {
  const advice = useTrainingAdvice(skill, target);
  const best = advice?.best;
  const then = best && advice.path.find((l) => l.method.name !== best.method.name);
  return (
    <p className="small">
      <a href={hrefTo.skills(levelById.get(skill)?.skill ?? '', skill)}>{skillTitle(skill)}</a> to {target}:{' '}
      {best ? <><strong>{best.method.name}</strong>{best.method.where && <span className="muted"> — {best.method.where}</span>}{then && <>, then <strong>{then.method.name}</strong> from {then.fromLevel}</>}{advice.time && <> · {formatHours(advice.time)}</>}</> : <span className="muted">{advice?.reason}</span>}
    </p>
  );
}

const GOAL_LABELS: [TrainingGoal, string][] = [['xp', 'Fastest XP'], ['balanced', 'Balanced'], ['coins', 'Most coins']];

/** The player's goal for this skill's plan; balanced is the default and is not stored. */
function GoalChoice({ skill }: { skill: string }) {
  const { progress, setTrainingGoal } = useStore();
  const goal = progress.trainingGoals?.[skill] ?? 'balanced';
  return (
    <div className="segmented" role="group" aria-label="Training goal">
      {GOAL_LABELS.map(([g, label]) => (
        <button key={g} type="button" aria-pressed={goal === g} className={`seg ${goal === g ? 'is-active' : ''}`} onClick={() => setTrainingGoal(skill, g)}>{label}</button>
      ))}
      <span className="small muted">Every goal keeps coins at plus or zero while a free or earning method is open.</span>
    </div>
  );
}

/** Coins the plan earns (+) or spends (-) to the goal, as a range. */
function coinsText([low, high]: [number, number]): string {
  const f = (n: number) => Math.abs(n).toLocaleString('en-US');
  const span = (a: number, b: number) => (a === b ? f(a) : `${f(a)}-${f(b)}`);
  if (low === 0 && high === 0) return 'Costs no coins on the way.';
  if (low >= 0) return `Earns about ${span(low, high)} coins on the way.`;
  if (high <= 0) return `Costs about ${span(high, low)} coins on the way.`;
  return `Between ${f(low)} coins spent and ${f(high)} earned on the way.`;
}

/** Members methods near the F2P stop, by level, from the method catalogue: what membership opens next. */
function membersNear(skill: string, stop: number | null) {
  return methodsFor(skill).filter((m) => m.kind === 'method' && m.members && (stop === null || m.from <= stop + 20))
    .sort((a, b) => a.from - b.from).slice(0, 3);
}

/** On a free account: what membership opens by the F2P checkpoint. */
function MembersFromHere({ skill }: { skill: string }) {
  const f2p = f2pAdviceFor(skill);
  if (!f2p) return null;
  const stop = f2p.target;
  const members = membersNear(skill, stop);
  if (!members.length) return null;
  return (
    <section className="section small stage-members" aria-label="With membership">
      <h3>{stop !== null ? `After ${stop}: with membership` : 'With membership'}</h3>
      {members.length > 0 && <ul>
        {members.map((m) => (
          <li key={m.id}><strong>{m.name}</strong> · from {m.from}{m.xph ? ` · ${rateText(m)}` : ''}{m.where ? ` · ${m.where}` : ''}</li>
        ))}
      </ul>}
    </section>
  );
}

/** The membership decision: every skill's F2P stop beside what membership gives from there (the Optional chapter's summary). */
export function F2pStops() {
  return (
    <section className="section small stage-members" aria-label="Where F2P stops">
      <h3>Where F2P stops and membership pays more</h3>
      <ul>
        {F2P_ORDER.map((id) => [id, F2P_SKILL_ADVICE[id]!] as const).filter(([, a]) => a.priority !== 'passive').map(([id, a]) => {
          const next = membersNear(id, a.target)[0];
          return <li key={id}><strong>{skillTitle(id)}{a.target !== null ? ` ${a.target}` : ''}</strong> · {next
            ? `${next.name} from ${next.from}${next.xph ? `, ${rateText(next)}` : ''}` : a.reason}</li>;
        })}
      </ul>
    </section>
  );
}

