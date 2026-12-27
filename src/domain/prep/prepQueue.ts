// The auto-queue for preparation: it lines up what to do before the step and leads the arrow first to the first thing, then to the second,
// until nothing is left, and then returns to the step. The player does not need to press "Start preparing".
//
// Safety rules:
//  - the arrow is set only when the task has a place (a bank, a shop, a training place) and the player has no other target;
//  - if the player removed the arrow themselves, the queue is paused until they press "Continue";
//  - "unknown" starts nothing and closes nothing (no data: we stay silent);
//  - repeats and loops are forbidden by the same detour rules (prepRoute.startDetour); what was done is not offered again;
//  - nothing is bought and nothing is done in the game for the player: an arrow and a hint, they decide.

import type { GameMode } from '../../types';
import type { ReadinessAction } from '../readiness/readiness';
import { navKeyOf, startDetour, type DetourFrame, type PrepRoute, type PrepState, type PrepTask } from './prepRoute';
import { lineAmount, type PrepLine } from './prepPlan';
import type { PlayerState } from '../player/playerState';
import { adviseTraining } from '../training/trainingRouter';
import { exchangeNav, trainingNav } from '../training/trainingNav';

export interface QueueTask extends PrepTask {
  /** Where to lead the arrow; null means there is no place (a quest, a step, coins): only a hint. */
  guide: ReadinessAction | null;
  /** The training method's name, for the "reach the level" tasks. */
  method?: string;
}

export interface PrepQueue {
  stepId: string;
  tasks: QueueTask[];
  ready: boolean;
}

export interface QueueContext {
  state: PlayerState;
  mode: GameMode;
  /** The step's plan: it has the source and the missing amount of each item. */
  lines?: readonly PrepLine[];
}

/** Adds "where to lead" to the preparation route: a bank as is, a level is the method's place, a purchase its shop or the Grand Exchange. */
export function buildQueue(route: PrepRoute, ctx: QueueContext): PrepQueue {
  const tasks = route.tasks.map((t): QueueTask => {
    if (t.action?.kind === 'nav') return { ...t, guide: t.action };
    if (t.kind === 'stat' && t.stat) {
      const advice = adviseTraining({ skill: t.stat.skill, target: t.stat.min, state: ctx.state, mode: ctx.mode });
      const best = advice.best;
      if (best) {
        const nav = trainingNav(best.method);
        return { ...t, method: best.method.name, guide: nav ? { kind: 'nav', label: `Go to: ${nav.label}`, target: nav } : null };
      }
      return { ...t, guide: null };
    }
    if (t.kind === 'buy' && t.items?.length) {
      // Duke Horacio hands out the Anti-dragon shield: the arrow must not lead to the exchange for it.
      const lines = t.items.flatMap((name) => ctx.lines?.find((l) => l.name === name && l.where === 'MISSING') ?? []);
      const label = lines.length === t.items.length
        ? `${lines.every((l) => l.action?.purchase) ? 'Buy' : 'Get'}: ${lines.map((l) => l.name + lineAmount(l, l.toGet ?? l.count)).join(', ')}` : t.label;
      const source = lines.find((l) => l.action?.nav)?.action, nav = source?.nav ?? (lines.some((l) => l.action?.kind === 'EARN') ? null : exchangeNav(t.items[0])); // no coins, no trip
      return { ...t, label, guide: nav ? { kind: 'nav', label: source && source.purchase?.source !== 'ge' ? source.label : `To the exchange: ${nav.itemName ?? t.items[0]}`, target: nav } : null };
    }
    return { ...t, guide: null };
  });
  return { stepId: route.stepId, tasks, ready: route.ready };
}

// ---------------------------------------------------------------------------
// Decision: what the queue does now

export interface AutoInput {
  queue: PrepQueue | null;
  stepId: string;
  prep: PrepState;
  /** There is a live connection to the game: without it "lacking" may turn out to be "unknown". */
  online: boolean;
  /** Some arrow target is already set in the game. */
  navActive: boolean;
  /** That arrow target, when there is one: a detour's own arrow whose task has changed is taken over, any other is left alone. */
  standing?: { x: number; y: number; itemName?: string | null } | null;
  now: number;
  /** When this task was last retargeted: key to time. Not more than once a minute. */
  recent: ReadonlyMap<string, number>;
  /** The player's refusals in this session: "step:task". */
  declined: ReadonlySet<string>;
  /** A tracked skill plan leads the game (skillTrack.ts): the quest route waits, and so does its preparation — no arrow to its purchases. */
  routeWaits?: boolean;
}

export type AutoDecision =
  /** Start a detour and set the arrow. */
  | { kind: 'start'; task: QueueTask; frame: DetourFrame; state: PrepState }
  /** A detour is going on and the plugin cleared the arrow (the item was taken, the place reached), the task is not done yet: set it to the next. */
  | { kind: 'renav'; task: QueueTask; key: string; frame: DetourFrame }
  /** The arrow standing is this detour's own, but its task now points elsewhere (the step's requirement changed with the level): move the arrow. */
  | { kind: 'retarget'; task: QueueTask; key: string; frame: DetourFrame }
  /** A skill plan took over the game while a detour's own arrow stands: take that arrow down (the player's own arrow is never touched). */
  | { kind: 'release'; frame: DetourFrame };

export const RENAV_GAP_MS = 60_000;

const targetKey = (a: ReadinessAction | null): string => (a?.kind === 'nav' ? `${a.target.x},${a.target.y},${a.target.itemName ?? ''}` : '');

export function decideAuto(i: AutoInput): AutoDecision | null {
  const { queue, stepId } = i;
  if (i.routeWaits) {
    const own = i.standing ? i.prep.stack.find((f) => f.nav !== undefined && f.nav === navKeyOf(i.standing!)) : undefined;
    return own ? { kind: 'release', frame: own } : null;
  }
  if (!i.online || !queue || queue.stepId !== stepId || queue.ready) return null;
  const mine = i.prep.stack.filter((f) => f.sourceStepId === stepId);
  if (mine.some((f) => f.paused)) return null;

  if (mine.length) {
    // A detour is going on: we retarget only if there is no arrow while the task is still open and has a place.
    const top = mine[mine.length - 1];
    const task = queue.tasks.find((t) => t.id === top.detourId);
    if (!task || task.guide?.kind !== 'nav') return null;
    const key = `${stepId}:${task.id}:${targetKey(task.guide)}`;
    if (i.navActive) {
      // Only an arrow this detour set itself, and only when its task now leads elsewhere: the arrow of the player's own choosing stays.
      const own = top.nav !== undefined && i.standing ? navKeyOf(i.standing) === top.nav : false;
      if (!own || top.nav === targetKey(task.guide)) return null;
      const lastMove = i.recent.get(key);
      if (lastMove !== undefined && i.now - lastMove < RENAV_GAP_MS) return null;
      return { kind: 'retarget', task, key, frame: top };
    }
    const last = i.recent.get(key);
    if (last !== undefined && i.now - last < RENAV_GAP_MS) return null;
    return { kind: 'renav', task, key, frame: top };
  }

  const task = queue.tasks.find((t) => t.need === 'REQUIRED');
  if (!task || i.declined.has(`${stepId}:${task.id}`)) return null;
  if (i.navActive) return null;
  if (task.guide?.kind === 'nav') {
    const frame: DetourFrame = {
      sourceStepId: stepId, detourId: task.id, reason: task.label, startedAt: i.now,
      returnCondition: `${task.label} - done`,
      ...(task.guide.target ? { nav: navKeyOf(task.guide.target) } : {}),
    };
    const res = startDetour(i.prep, frame);
    return res.ok ? { kind: 'start', task, frame, state: res.state } : null;
  }
  return null;
}
