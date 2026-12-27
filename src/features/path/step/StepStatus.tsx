// The status of a step in one line: ready, what is still to prepare with the "Fix" button, or the way back after a derailment.

import type { CSSProperties } from 'react';
import type { Step } from '../../../types';
import { useStore } from '../../../state/store';
import { useBridge } from '../../../state/bridge';
import { isClosed } from '../../../domain/quests/next-step';
import { STATUS_TEXT } from '../../../domain/readiness/readiness';
import { plural } from '../../../domain/text/format';
import { useReadinessEngine } from '../../../state/readinessContext';
import { useScopedReadiness, useStageScope } from '../../../state/hooks/useStageScope';
import { scopedPercent, type StageScope } from '../../../domain/quests/stageScope';

/** No stage cut: the step's own items (the "now" lines) only. */
const STEP_ONLY: StageScope = { stageAt: 0, out: new Set(), left: new Map() };
import { usePrepFix } from '../prep/PrepRoute';
import { RecoveryBanner } from '../prep/OneTripCard';
import { FundingStatusLine } from '../../money/FundingCard';
import { Icon, type IconName } from '../../../ledger';
import { STATUS_ICON } from '../prep/statusIcon';

/** onPrep opens the Preparation view: the details are there. */
export function StepStatus({ step, onPrep }: { step: Step; onPrep: () => void }) {
  const { progress } = useStore();
  const { navTarget, state: link, inGame } = useBridge();
  const live = link === 'online' && inGame;
  // The quest items the current stage no longer asks for are not a problem: the verdict, the ring and the Fix button follow the stage the game confirms.
  const r = useScopedReadiness(step);
  const scope = useStageScope(step);
  const planNow = useReadinessEngine().plan(step);
  // The ring beside the step's verdict counts the step's own items, the same scope as "Preparation required (N items)": the whole trip's share (the
  // next steps' items too) is the trip card's. "1 item" next to "ready 9%" read as a contradiction.
  const percent = planNow.score.verdict === 'UNKNOWN' ? null : scopedPercent(planNow.lines, scope ?? STEP_ONLY, planNow.score.percent);
  const recovering = planNow.recovery;
  const { available: canFix, underway, fix } = usePrepFix(step, onPrep);

  const closed = isClosed(progress, step.id);
  if (closed || !r) return null;

  const s = STATUS_TEXT[r.status];
  const n = r.problems.length;
  const ready = r.status === 'READY' || (!!r.goalMet && n === 0);
  // A step with nothing to check has nothing to say about it — no box that only repeats "ready".
  if (ready && n === 0 && !recovering && planNow.lines.length === 0) return null;
  // Offline nothing can be checked: the list of what to bring says it all, a "not everything is checked" box would only repeat it.
  if (!ready && n === 0 && r.status === 'UNKNOWN' && link !== 'online' && !recovering) return null;
  const prep = !ready && n > 0 && r.status !== 'BLOCKED' && r.status !== 'MISSING_QUEST';
  const text = ready ? 'Ready to set off'
    : prep ? `Preparation required (${n} ${plural(n, 'item', 'items')})`
      : r.status === 'UNKNOWN' ? 'Not everything is checked' : s.text;
  const shown = recovering ? (recovering.recovery.reason === 'DEATH' ? 'You died — recovery mode' : 'Route derailment — recovery mode') : !ready && percent !== null && prep ? `${text} · ready ${percent}%` : text;
  const icon: IconName = recovering ? 'skip' : ready ? 'check' : prep ? 'wrench' : STATUS_ICON[r.status];
  // "Not everything is checked" has no share to show: unknown is not a percentage (a ring of 9% beside it read as a verdict).
  const ring = percent !== null && (ready || prep || recovering || r.status !== 'UNKNOWN');
  const tone = recovering ? 'is-prep' : ready ? 'is-ready' : prep ? 'is-prep' : r.status === 'UNKNOWN' ? 'is-unknown' : 'is-blocked';
  const detour = navTarget?.stepId === step.id ? navTarget : null;

  return (
    <section className={`step-status ${tone}`} aria-label="Step status">
      <div className="status-line">
        <span className="status-text" role="status">
          {ring && <span className="ready-ring" aria-hidden="true" style={{ '--p': percent } as CSSProperties}><i>{percent}%</i></span>}
          <Icon name={icon} size={15} /> <strong>{shown}</strong>
        </span>
        <span className="status-actions">
          {prep && !recovering && canFix && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void fix()} disabled={underway}>
              {/* The status beside it already says "Preparation required": the running state needs no second "Preparation". */}
              {underway ? 'Underway' : '▶ Fix'}
            </button>
          )}
        </span>
      </div>
      {recovering && <RecoveryBanner step={step} rec={recovering} />}
      <FundingStatusLine step={step} onOpen={onPrep} />
      {detour ? (
        live
          ? <p className="small status-arrow">The arrow leads to: {detour.label}</p>
          : <p className="small status-arrow muted">Target saved: {detour.label}. The arrow appears when RuneLite connects.</p>
      ) : null}
    </section>
  );
}
