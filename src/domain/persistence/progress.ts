// Progress: storage, JSON export and import, migration of old saves, pure updates.
// Shared format constants also protect native backup selection.

import type { GameMode, ManualOwned, Progress, StepStatus, TrainingGoal } from '../../types/index.ts';
import { EXPORT_APP, PROGRESS_VERSION } from '../../../electron/saved-data.mjs';
import { STORAGE_KEYS } from './storageKeys.ts';

export const STORAGE_KEY = STORAGE_KEYS.progress;
export { EXPORT_APP, PROGRESS_VERSION };
const MAX_NOTE = 5000;

export interface Known {
  stepIds: Set<string>;
  levelIds: Set<string>;
}

/**
 * The old route (V1, from the old guide) to the current one. A step counts as done if all the listed V1 steps are done.
 * Only what is the same in substance by the "Done when" condition is carried over. The rest lies in progress.legacy.
 */
export const V2_FROM_V1: Record<string, string[]> = {
  'S1-01': ['S1-01'], 'S1-02': ['S1-02'], 'S1-03': ['S1-03'], 'S1-04': ['S1-04'], 'S1-05': ['S1-05'],
  'S1-06': ['S1-06'], 'S1-07': ['S1-07'], 'S1-08': ['S1-10'], 'S1-09': ['S2-02'], 'S1-12': ['S1-11'],
  'S2-01': ['S2-03'], 'S2-02': ['S2-07'], 'S2-03': ['S2-09'], 'S2-05': ['S2-04'], 'S2-06': ['S2-01'],
  'S2-07': ['S3-03'], 'S2-08': ['S3-05'], 'S2-09': ['S2-05'], 'S2-10': ['S2-06'], 'S2-11': ['S2-08'],
  'S2-12': ['S2-10'],
  'S3-01': ['S3-01'], 'S3-02': ['S3-06'], 'S3-03': ['S3-08'], 'S3-04': ['S3-09'], 'S3-05': ['S3-07'],
  'S3-08': ['S3-10'],
  'S4-01': ['S4-01'], 'S4-02': ['S4-02'], 'S4-03': ['S4-03'], 'S4-04': ['S4-06'], 'S4-05': ['S4-07', 'S4-08'],
  'S5-01': ['S5-01'], 'S5-02': ['S5-03'], 'S5-03': ['S5-04'], 'S5-04': ['S5-05'], 'S5-05': ['S5-06'],
  'S5-06': ['S5-07'], 'S5-07': ['S5-08'], 'S5-08': ['S5-10'], 'S5-09': ['S5-11'],
  'S6-03': ['S6-06'],
};

/** Historical step IDs: retained as history when absent from the current route, never treated as active completion facts. */
export const RETIRED_STEPS = ['S1-11', 'S2-13', 'S3-09',
  // The old route's skill steps (2.84.0): the training engine plans skills now.
  'S1-08', 'S1-12', 'S2-04', 'S3-08', 'S4-03', 'S6-01', 'S6-02', 'S6-03', 'S6-04', 'S7-04', 'S8-03', 'S8-04', 'S8-06',
  // Its preparation, money and shopping steps: the preparation and funding engines plan them now.
  'S1-01', 'S1-02', 'S1-10', 'S1-13', 'S2-01', 'S3-06', 'S3-07', 'S4-04', 'S4-05', 'S5-02', 'S6-05'];

/**
 * The V2 route (2.0.0) to V2.1: steps with the same content got new numbers: money before purchases,
 * the members quest requirements in order. Version 2 saves are renamed by this table.
 */
export const V3_FROM_V2: Record<string, string> = {
  'S1-06': 'S1-10', 'S1-07': 'S1-06', 'S1-08': 'S1-07', 'S1-09': 'S1-08', 'S1-10': 'S1-09',
  'S3-06': 'S3-07', 'S3-07': 'S3-08', 'S3-08': 'S3-09',
  'S7-04': 'S7-05', 'S8-01': 'S8-03', 'S8-02': 'S8-01', 'S8-03': 'S9-02', 'S8-04': 'S9-03',
  'S9-02': 'S9-04', 'S9-03': 'S9-05',
};

function renamed<T>(map: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(map).map(([id, v]) => [V3_FROM_V2[id] ?? id, v]));
}

export function emptyProgress(): Progress {
  return { version: 3, steps: {}, levels: {}, notes: {}, updatedAt: new Date().toISOString() };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStatus = (v: unknown): v is StepStatus => v === 'done' || v === 'skipped';

function clampLevel(n: number): number {
  return Math.min(99, Math.max(1, Math.floor(n)));
}

function stringMap(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (isObject(v)) for (const [k, s] of Object.entries(v)) if (typeof s === 'string' && s.trim()) out[k] = s.slice(0, MAX_NOTE);
  return out;
}

function statusMap(v: unknown): Record<string, StepStatus> {
  const out: Record<string, StepStatus> = {};
  if (isObject(v)) for (const [k, s] of Object.entries(v)) if (isStatus(s)) out[k] = s;
  return out;
}

/** V1 to V2: carries over the marks and notes by the table, and puts a full copy of the old progress into legacy. */
export function migrateV1(steps: Record<string, StepStatus>, notes: Record<string, string>) {
  const out: { steps: Record<string, StepStatus>; notes: Record<string, string> } = { steps: {}, notes: {} };
  for (const [v2, from] of Object.entries(V2_FROM_V1)) {
    const statuses = from.map((id) => steps[id]);
    if (statuses.every(isStatus)) out.steps[v2] = statuses.every((s) => s === 'skipped') ? 'skipped' : 'done';
    const text = from.map((id) => notes[id]).filter(Boolean).join('\n');
    if (text) out.notes[v2] = text.slice(0, MAX_NOTE);
  }
  return out;
}

export interface Normalized {
  progress: Progress;
  /** Invalid records discarded; valid retired marks and notes are preserved in legacy history. */
  dropped: number;
  /** A save of the route's first version (V1): the marks were carried over by the table. */
  migrated: boolean;
}

/** Brings something that looks like progress to the current shape. null if it is not progress at all. */
export function normalizeProgress(raw: unknown, known: Known): Normalized | null {
  if (!isObject(raw)) return null;
  if (raw.version !== undefined && raw.version !== 1 && raw.version !== 2 && raw.version !== PROGRESS_VERSION) return null;
  if (!isObject(raw.steps) && !isObject(raw.levels) && !isObject(raw.notes)) return null;
  const p = emptyProgress();
  let dropped = 0;

  let steps = statusMap(raw.steps);
  let notes = stringMap(raw.notes);
  const fromV2 = raw.version === 2;
  const migrated = raw.version !== PROGRESS_VERSION && !fromV2;
  if (migrated) {
    p.legacy = { steps, notes };
    ({ steps, notes } = migrateV1(steps, notes));
  } else if (fromV2) {
    steps = renamed(steps);
    notes = renamed(notes);
  }

  const rawStepCount = isObject(raw.steps) ? Object.keys(raw.steps).length : 0;
  for (const [id, status] of Object.entries(steps)) {
    if (known.stepIds.has(id)) p.steps[id] = status;
  }
  if (!migrated) dropped += rawStepCount - Object.keys(steps).length;

  for (const [id, level] of Object.entries(isObject(raw.levels) ? raw.levels : {})) {
    const n = typeof level === 'number' ? level : typeof level === 'string' && level.trim() ? Number(level) : NaN;
    if (known.levelIds.has(id) && Number.isFinite(n)) p.levels[id] = clampLevel(n);
    else dropped++;
  }
  for (const [id, note] of Object.entries(notes)) {
    if (known.stepIds.has(id)) p.notes[id] = note;
  }
  // Notes that are not a string (or are empty) were dropped on reading: we count them too.
  if (!migrated && isObject(raw.notes)) dropped += Object.keys(raw.notes).length - Object.keys(notes).length;
  if (typeof raw.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt))) p.updatedAt = raw.updatedAt;
  // The times of completions: only for known steps that are done, and only real dates.
  if (isObject(raw.doneAt)) {
    const doneAt: Record<string, string> = {};
    for (const [id, at] of Object.entries(raw.doneAt)) {
      const sid = fromV2 ? V3_FROM_V2[id] ?? id : id;
      if (!migrated && known.stepIds.has(sid) && p.steps[sid] === 'done' && typeof at === 'string' && !Number.isNaN(Date.parse(at))) doneAt[sid] = at;
    }
    if (Object.keys(doneAt).length) p.doneAt = doneAt;
  }

  if (!migrated) {
    if (raw.gameMode === 'f2p' || raw.gameMode === 'members') p.gameMode = raw.gameMode;
    const ids = (v: unknown) => (Array.isArray(v)
      ? [...new Set(v.filter((x): x is string => typeof x === 'string').map((x) => (fromV2 ? V3_FROM_V2[x] ?? x : x)).filter((x) => known.stepIds.has(x)))]
      : []);
    const kept = ids(raw.qpKept);
    if (kept.length) p.qpKept = kept;
    const dismissed = ids(raw.upgradeDismissedForSteps);
    if (dismissed.length) p.upgradeDismissedForSteps = dismissed;
    const manual = ownedManualOf(raw.ownedManual);
    if (Object.keys(manual).length) p.ownedManual = manual;
    if (raw.sellRestrictions === 'lifted' || raw.sellRestrictions === 'active') p.sellRestrictions = raw.sellRestrictions;
    // herbRunAt (before 2.305.0) was the planting time of the herbs, which grow for 80 minutes.
  const herbs = typeof raw.herbRunAt === 'string' ? Date.parse(raw.herbRunAt) : NaN;
  const runs = { ...(Number.isNaN(herbs) ? {} : { herb: new Date(herbs + 80 * 60_000).toISOString() }),
    ...Object.fromEntries(Object.entries(isObject(raw.runReadyAt) ? raw.runReadyAt : {}).filter(([, at]) => typeof at === 'string' && !Number.isNaN(Date.parse(at)))) } as Record<string, string>;
  if (Object.keys(runs).length) p.runReadyAt = runs;
  if (isObject(raw.waitStartedAt)) {
    const started = Object.fromEntries(Object.entries(raw.waitStartedAt).filter(([id, at]) => known.stepIds.has(id) && typeof at === 'string' && !Number.isNaN(Date.parse(at))));
    if (Object.keys(started).length) p.waitStartedAt = started as Record<string, string>;
  }
    if (isObject(raw.questMinutes)) {
    const minutes = Object.entries(raw.questMinutes).filter((e): e is [string, number] => Number.isFinite(e[1]) && (e[1] as number) >= 0);
    if (minutes.length) p.questMinutes = Object.fromEntries(minutes);
  }
  const goals = isObject(raw.trainingGoals)
      ? Object.fromEntries(Object.entries(raw.trainingGoals).filter(([, g]) => g === 'xp' || g === 'coins')) as Record<string, TrainingGoal> : {};
    if (Object.keys(goals).length) p.trainingGoals = goals;
    if (isObject(raw.tasksDone)) {
      const ticks: Record<string, true> = {};
      for (const [key, v] of Object.entries(raw.tasksDone)) {
        const m = /^(S\d{1,2}-\d{2,3}):[a-z0-9-]{1,40}$/.exec(key);
        if (!m || v !== true) continue;
        const id = fromV2 ? V3_FROM_V2[m[1]] ?? m[1] : m[1];
        if (known.stepIds.has(id)) ticks[`${id}${key.slice(m[1].length)}`] = true;
      }
      if (Object.keys(ticks).length) p.tasksDone = ticks;
    }
    if (isObject(raw.legacy)) p.legacy = { steps: statusMap(raw.legacy.steps), notes: stringMap(raw.legacy.notes) };
  }
  // Content retirement must not erase historical player input during an otherwise valid autosave.
  // History is deliberately separate: it never supplies quest prerequisites or active route completion.
  if (!migrated) {
    const old = p.legacy ?? { steps: {}, notes: {} };
    const retired = (id: string) => !known.stepIds.has(id);
    const archivedSteps = Object.fromEntries(Object.entries(steps).filter(([id]) => retired(id)));
    const archivedNotes = Object.fromEntries(Object.entries(notes).filter(([id]) => retired(id)));
    const times = isObject(raw.doneAt) ? raw.doneAt : {};
    const archivedTimes = Object.fromEntries(Object.entries(fromV2 ? renamed(times) : times)
      .filter(([id, at]) => retired(id) && typeof at === 'string' && !Number.isNaN(Date.parse(at)))) as Record<string, string>;
    const priorTimes = isObject(raw.legacy) && isObject(raw.legacy.doneAt)
      ? Object.fromEntries(Object.entries(raw.legacy.doneAt).filter(([, at]) => typeof at === 'string' && !Number.isNaN(Date.parse(at)))) as Record<string, string>
      : {};
    if (p.legacy || Object.keys(archivedSteps).length || Object.keys(archivedNotes).length || Object.keys(archivedTimes).length) {
      const doneAt = { ...priorTimes, ...archivedTimes };
      p.legacy = { steps: { ...old.steps, ...archivedSteps }, notes: { ...old.notes, ...archivedNotes },
        ...(Object.keys(doneAt).length ? { doneAt } : {}) };
    }
  }
  return { progress: p, dropped, migrated };
}

export function loadProgress(storage: Pick<Storage, 'getItem'> | undefined, known: Known, key: string = STORAGE_KEY): Progress {
  try {
    const text = storage?.getItem(key);
    if (text) return normalizeProgress(JSON.parse(text), known)?.progress ?? emptyProgress();
  } catch {
    // A damaged record or unavailable storage: we start from a clean slate.
  }
  return emptyProgress();
}

export function saveProgress(storage: Pick<Storage, 'setItem'> | undefined, p: Progress, key: string = STORAGE_KEY): boolean {
  try {
    if (!storage) return false;
    storage.setItem(key, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}

export function exportProgress(p: Progress): string {
  return JSON.stringify({ app: EXPORT_APP, ...p }, null, 2) + '\n';
}

export function exportFileName(date = new Date()): string {
  return `osrs-put-progress-${date.toISOString().slice(0, 10)}.json`;
}

export interface ImportStats {
  done: number;
  skipped: number;
  levels: number;
  notes: number;
  dropped: number;
  migrated: boolean;
}

export type ImportResult =
  | { ok: true; progress: Progress; stats: ImportStats }
  | { ok: false; error: string };

export function importProgress(text: string, known: Known): ImportResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This is not JSON. Choose a file saved with the "Export progress" button.' };
  }
  if (isObject(raw) && 'app' in raw && raw.app !== EXPORT_APP) {
    return { ok: false, error: 'The file was saved by another app.' };
  }
  if (isObject(raw) && typeof raw.version === 'number' && raw.version > PROGRESS_VERSION) {
    return { ok: false, error: 'The file was saved by a newer version of the app. Update the app and try again.' };
  }
  const n = normalizeProgress(raw, known);
  if (!n) return { ok: false, error: 'There is no progress in the file: no steps, levels or notes were found.' };
  const statuses = Object.values(n.progress.steps);
  return {
    ok: true,
    progress: n.progress,
    stats: {
      done: statuses.filter((s) => s === 'done').length,
      skipped: statuses.filter((s) => s === 'skipped').length,
      levels: Object.keys(n.progress.levels).length,
      notes: Object.keys(n.progress.notes).length,
      dropped: n.dropped,
      migrated: n.migrated,
    },
  };
}

const touch = (p: Progress): Progress => ({ ...p, updatedAt: new Date().toISOString() });
const without = (list: string[] | undefined, id: string) => (list ?? []).filter((x) => x !== id);

/** Marking a step. A step done again clears "points kept": they are counted from the mark again. */
export function withStep(p: Progress, id: string, status: StepStatus | null, opts: { stamp?: boolean } = {}): Progress {
  const steps = { ...p.steps };
  if (status) steps[id] = status;
  else delete steps[id];
  const next: Progress = { ...p, steps };
  // The time of a real completion, for the splits. Skipping or unmarking drops it; a bulk mark (stamp: false) has no time of its own.
  const doneAt = { ...p.doneAt };
  if (status === 'done' && opts.stamp !== false) doneAt[id] = new Date().toISOString();
  else if (status !== 'done') delete doneAt[id];
  if (Object.keys(doneAt).length) next.doneAt = doneAt;
  else delete next.doneAt;
  if (status === 'done' && p.qpKept?.includes(id)) next.qpKept = without(p.qpKept, id);
  return touch(next);
}

export function withLevel(p: Progress, id: string, level: number): Progress {
  return touch({ ...p, levels: { ...p.levels, [id]: clampLevel(level) } });
}

/** Several levels at once (levels from the game). With no changes it returns the same object: no file write is needed. */
export function withLevels(p: Progress, levels: Readonly<Record<string, number>>): Progress {
  const next = { ...p.levels };
  let changed = false;
  for (const [id, level] of Object.entries(levels)) {
    const v = clampLevel(level);
    if (next[id] !== v) { next[id] = v; changed = true; }
  }
  return changed ? touch({ ...p, levels: next }) : p;
}

export function withNote(p: Progress, id: string, note: string): Progress {
  const notes = { ...p.notes };
  if (note.trim()) notes[id] = note.slice(0, MAX_NOTE);
  else delete notes[id];
  return touch({ ...p, notes });
}

export function withGameMode(p: Progress, mode: GameMode): Progress {
  return touch({ ...p, gameMode: mode });
}

/** Ticks or unticks a step's task (key "<stepId>:<taskId>"). */
export function withTaskDone(p: Progress, key: string, done: boolean): Progress {
  const { tasksDone, ...rest } = p;
  const next = { ...(tasksDone ?? {}) };
  if (done) next[key] = true;
  else delete next[key];
  return touch(Object.keys(next).length ? { ...rest, tasksDone: next } : rest);
}

/** The player's word on the sale restrictions; null goes back to deciding from the game. */
/** The player's training goal for one skill; balanced is the default and is not stored. */
export function withTrainingGoal(p: Progress, skill: string, goal: TrainingGoal): Progress {
  const { [skill]: _drop, ...rest } = p.trainingGoals ?? {};
  const goals = goal === 'balanced' ? rest : { ...rest, [skill]: goal };
  const { trainingGoals: _old, ...base } = p;
  return touch(Object.keys(goals).length ? { ...base, trainingGoals: goals } : base);
}

/** A waiting step was first seen started in the game at this time. */
export function withWaitStarted(p: Progress, stepId: string, at: string): Progress {
  return touch({ ...p, waitStartedAt: { ...p.waitStartedAt, [stepId]: at } });
}

/** Minutes on a quest: 0 opens its count at the start; a quest first seen in progress has none and stays out. */
export function withQuestMinutes(p: Progress, quest: string, minutes: number): Progress {
  const had = p.questMinutes?.[quest];
  if (minutes ? had === undefined : had === 0) return p;
  return touch({ ...p, questMinutes: { ...p.questMinutes, [quest]: minutes ? had! + minutes : 0 } });
}

/** The crops of a run will have grown at this time. */
export function withRunReady(p: Progress, run: string, at: string): Progress {
  return touch({ ...p, runReadyAt: { ...p.runReadyAt, [run]: at } });
}

export function withSellRestrictions(p: Progress, value: 'lifted' | 'active' | null): Progress {
  const { sellRestrictions: _drop, ...rest } = p;
  return touch(value === null ? rest : { ...rest, sellRestrictions: value });
}

/** "✕ Skip" on a gear upgrade hint: on this step it is no longer shown. The step's progress is not touched. */
export function withUpgradeDismissed(p: Progress, stepId: string, dismissed = true): Progress {
  const set = new Set(p.upgradeDismissedForSteps ?? []);
  if (dismissed) set.add(stepId);
  else set.delete(stepId);
  const next: Progress = { ...p };
  if (set.size) next.upgradeDismissedForSteps = [...set];
  else delete next.upgradeDismissedForSteps;
  return touch(next);
}

/** How much of an item the player can enter manually: there is no more in the game (a stack is up to 2,147,483,647). */
export const MAX_OWNED = 2_147_483_647;
/** An item by id or name; a potion by its doses across all four sizes ("dose:strength potion", 2.73.0). */
const OWNED_KEY = /^(id:\d{1,9}|name:.{1,200}|dose:.{1,200})$/;

/** The manual "already have" values from a save: only valid keys and whole quantities from 0; the rest is dropped. */
export function ownedManualOf(v: unknown): Record<string, ManualOwned> {
  const out: Record<string, ManualOwned> = {};
  if (!isObject(v)) return out;
  for (const [key, raw] of Object.entries(v)) {
    if (!OWNED_KEY.test(key) || !isObject(raw)) continue;
    const count = raw.count;
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 0 || count > MAX_OWNED) continue;
    const at = typeof raw.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt)) ? raw.updatedAt : new Date(0).toISOString();
    out[key] = { count, updatedAt: at };
  }
  return out;
}

/**
 * "I already have it": how much of an item the player has, by their word. null removes the mark (count by the game again).
 * Junk (NaN, a fraction, a minus, infinity) is not saved: the progress does not change.
 */
export function withOwnedManual(p: Progress, key: string, count: number | null): Progress {
  const next: Record<string, ManualOwned> = { ...(p.ownedManual ?? {}) };
  if (count === null) {
    if (!(key in next)) return p;
    delete next[key];
  } else {
    if (!OWNED_KEY.test(key) || !Number.isFinite(count) || count < 0) return p;
    const n = Math.min(MAX_OWNED, Math.floor(count));
    if (next[key]?.count === n) return p;
    next[key] = { count: n, updatedAt: new Date().toISOString() };
  }
  const out: Progress = { ...p };
  if (Object.keys(next).length) out.ownedManual = next;
  else delete out.ownedManual;
  return touch(out);
}

export function levelOf(p: Progress, id: string): number {
  return p.levels[id] ?? 1;
}

export function gameModeOf(p: Progress): GameMode {
  return p.gameMode ?? 'f2p';
}
