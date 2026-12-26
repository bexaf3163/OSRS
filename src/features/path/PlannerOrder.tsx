// The planner's live order of the open quests, drawn as the ledger's winding road. Every row says why it is or
// is not next, with its own minutes or the parts whose time is unknown; a low-confidence choice says it was not optimised. The
// line under it says when the plan updates: the evidence that ends the current action, and the facts it always watches.
import { Eyebrow } from '../../ledger';
import { hoursText } from '../../domain/text/format';
import type { PlannerRow } from '../../state/decision';

const ROW_H = 56;

export function PlannerOrder({ rows, confidence, selectedId, onSelect, updatesWhen = [], empty }: {
  rows: readonly PlannerRow[]; confidence: string | null; selectedId: string; onSelect: (stepId: string) => void;
  /** What ends the current action (the Decision's completion evidence). */
  updatesWhen?: readonly string[];
  /** What to say when nothing is open (every F2P quest done or set aside). */
  empty?: string;
}) {
  if (!rows.length) return empty ? <p className="muted planner-empty">{empty}</p> : null;
  const box = rows.length * ROW_H;
  // One node per row on a wavy path; the planner's pick (the first row) is the ember node.
  const points = rows.map((_, i) => ({ x: 24 + 16 * Math.sin(i * 0.95), y: i * ROW_H + 22 }));
  const d = points.slice(1).reduce((path, b, i) => {
    const a = points[i], my = (a.y + b.y) / 2;
    return `${path} C${a.x} ${my} ${b.x} ${my} ${b.x} ${b.y}`;
  }, `M${points[0].x} ${points[0].y}`);
  return (
    <section className="planner-order" aria-label="Planner's order">
      <Eyebrow>PLANNER'S ORDER · LIVE</Eyebrow>
      {confidence === 'LOW' && <p className="muted small">Low confidence: some times are unknown or only a forecast (training before a fight), so another order may be faster.</p>}
      <div className="la-road" style={{ height: box }}>
        <svg width="64" height={box} aria-hidden="true">
          <path d={d} fill="none" stroke="#8a6d3a" strokeWidth="2" />
          {points.map(({ x, y }, i) => i === 0 ? (
            <g key={i}>
              <circle cx={x} cy={y} r="14" fill="#c4512a30" />
              <circle cx={x} cy={y} r="9" fill="#c4512a" stroke="#2b1d11" strokeWidth="1.5" />
            </g>
          ) : <circle key={i} cx={x} cy={y} r="7" fill={rows[i].stepId ? '#e9dec2' : '#8a7a60'} stroke="#2b1d11" strokeWidth="1.5" />)}
        </svg>
        <ol className="la-rows">
          {rows.map((row, i) => (
            <li key={row.id} data-objective={row.id}>
              <button type="button" className={`la-rrow planner-row${i === 0 ? ' la-cur' : ''}${row.stepId ? '' : ' la-locked'}${row.stepId === selectedId ? ' la-sel' : ''}`}
                style={{ top: i * ROW_H, paddingLeft: 64 }} data-step={row.stepId ?? ''} disabled={!row.stepId} title={row.verdict}
                aria-current={row.stepId === selectedId ? 'step' : undefined} onClick={() => row.stepId && onSelect(row.stepId)}>
                <span className="planner-text">
                  <span className="la-nm">{row.rank}. {row.title}</span>
                  <span className="la-m planner-why">{row.verdict}</span>
                </span>
                {i === 0 && <span className="la-ypl" aria-hidden="true">YOU ARE HERE</span>}
                {row.minutes !== null && <span className="la-qp">{hoursText(row.minutes / 60).toUpperCase()}</span>}
              </button>
            </li>
          ))}
        </ol>
      </div>
      <p className="muted small planner-replan">{updatesWhen.length ? `Done when: ${updatesWhen.join('; ')}. ` : ''}The plan also updates when your levels, items, coins, quests or goal change.</p>
    </section>
  );
}
