// What a quest stage asks for. The quest has one item list for the whole quest; every stage may carry its own list ("what is needed in this very stage":
// no field means the quest's list, [] means nothing). The game guide already shows only the current stage's list. The desktop did not, so at the last
// stage of Below Ice Mountain it still said "Beer, Cooked meat, Bread, Knife: missing" for things the quest had used up long ago.
//
// The scope is known only when the game confirms the line the player is on; with no link nothing is hidden (a doubtful value means "show").

import type { Step } from '../../types';
import type { QuestInstruction } from '../../services/runeliteBridge';
import { nameKey } from '../items/itemKey';
import type { RequirementStatus, StepReadiness } from '../readiness/readiness';

export interface StageScope {
  stageAt: number;
  /** The quest's own items (nameKey) that this stage does not ask for any more. */
  out: ReadonlySet<string>;
  /** Items the lines ahead need fewer of than the quest's list names. */
  left: ReadonlyMap<string, number>;
}

/**
 * The scope of the stage the confirmed quest cursor is in, or null when it cannot be told.
 * An item is out when the cursor has passed the last line that uses it (QuestStages.until), when the data places it in an earlier stage only, or when the stage is past every stage that asks for any item
 * (nothing is needed from the quest's list any more). An item that no stage lists at all stays until then: it is bought or found inside a line
 * ("buy an ale for Burntof"), so its absence from a stage's list proves nothing.
 */
export function stageScope(step: Step, instruction: QuestInstruction | null): StageScope | null {
  if (!instruction || instruction.peeking || instruction.stepId !== step.id || !step.questStages) return null;
  const { stages, until } = step.questStages;
  const current = stages.find((s) => s.at === instruction.stageAt);
  if (!current) return null;
  const out = new Set<string>(), left = new Map<string, number>();
  const keep = new Set((current.items ?? []).map((i) => nameKey(i.name)));
  const later = new Set<string>(), open = stages.some((s) => s.at > current.at && !s.items);
  const earlier = new Set<string>();
  for (const s of stages) {
    if (!s.items?.length) continue;
    const into = s.at > current.at ? later : s.at < current.at ? earlier : null;
    if (into) for (const i of s.items) into.add(nameKey(i.name));
  }
  for (const [key, rows] of Object.entries(until ?? {})) {
    if (keep.has(key) || later.has(key)) continue;
    const row = rows.find(([at, line]) => at > instruction.stageAt || (at === instruction.stageAt && line >= instruction.lineIndex));
    if (!row) out.add(key);
    else if (row[2]) left.set(key, row[2]);
    // A later stage with no list of its own goes by the quest's list (Fight Arena: "nothing now" between two fights).
    if (row && open) keep.add(key);
  }
  if (current.items) for (const k of earlier) if (!keep.has(k) && !later.has(k)) out.add(k);
  if (current.items && !current.items.length && !later.size && !open) {
    for (const i of step.itemsRequired ?? []) {
      const k = nameKey(i.nameEn);
      if (!keep.has(k)) out.add(k);
    }
  }
  // What the game counts itself: 28 of the 50 essence for Drezel were handed in, and the plan still asked for 50 (Priest in Peril).
  for (const [key, due] of Object.entries(instruction.left ?? {})) {
    const handIn = step.questStages.counts?.[key]?.say?.some((words) => current.do.some((line) => line.t.includes(words))), n = handIn ? oneTrip(due) : due;
    if (!n) out.add(key);
    else if (!out.has(key)) left.set(key, Math.min(left.get(key) ?? n, n));
  }
  return out.size || left.size ? { stageAt: current.at, out, left } : null;
}

/** More than a bag holds is handed in over equal trips: with 25 of the 50 essence at Drezel the plan must not send for more. The plugin has the same rule (QuestCount.trip). */
const oneTrip = (due: number): number => (due > 27 ? Math.ceil(due / Math.ceil(due / 27)) : due);

export function isOutOfStage(scope: StageScope | null, name: string): boolean {
  return !!scope && scope.out.has(nameKey(name));
}

/** "Done out of what can be checked" for the lines the stage still asks for (the engine's score counts the whole quest list). */
export function scopedPercent(lines: readonly { name: string; where: string; timing: string; equip?: boolean }[], scope: StageScope | null, fallback: number | null): number | null {
  if (!scope) return fallback;
  const mine = lines.filter((l) => l.timing === 'NOW' && !scope.out.has(nameKey(l.name)));
  if (!mine.length) return 100;
  const checkable = mine.filter((l) => l.where !== 'UNKNOWN');
  if (!checkable.length) return null;
  return Math.round((100 * checkable.filter(prepSatisfied).length) / checkable.length);
}

/** The readiness without the quest items this stage no longer asks for; the same object when nothing is dropped. */
export function scopeReadiness(r: StepReadiness, scope: StageScope | null): StepReadiness {
  if (!scope) return r;
  const drop = (x: RequirementStatus) => x.kind === 'item' && !!x.item && scope.out.has(nameKey(x.item));
  const problems = r.problems.filter((x) => !drop(x));
  const unknown = r.unknown.filter((x) => !drop(x));
  const dropped = r.problems.length - problems.length + r.unknown.length - unknown.length;
  if (!dropped) return r;
  const status = problems.length === 0 ? (unknown.length ? 'UNKNOWN' : 'READY') : r.status;
  return { ...r, problems, unknown, requirements: r.requirements.filter((x) => !drop(x)), status };
}

export const prepSatisfied = (l: { where: string; equip?: boolean }) => l.where === 'EQUIPPED' || (l.where === 'INVENTORY' && !l.equip);
