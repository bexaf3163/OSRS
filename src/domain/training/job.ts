// Work the game assigns on the spot: the customer of a Mahogany Homes contract, the house to steal an artefact from, Kovac's sword.
// The plugin reads the variables or hears the name (jobs in trainingMethods.json), and the step tells the work, not only its giver.
import { trainingMethodsJson } from '../../data';
import type { AssignedVar, Step } from '../../types';
import { ledTo, trainingMethodIdOf } from './methodStep';

interface Work { label: string; how: string; /** Absent: where the step already is. */ x?: number; y?: number; npcs?: string[]; objects?: string[] }
interface Job { read: AssignedVar[]; /** By the name heard, or by the values, lowest first. */ at: Record<string, Work> }

const JOBS = trainingMethodsJson.jobs as unknown as Record<string, Job>;
const METHODS = new Map((trainingMethodsJson.methods as { id: string; name: string; job?: string }[]).map(m => [m.id, m]));
const methodOf = (step: Step) => METHODS.get(trainingMethodIdOf(step) ?? '');

/** What the plugin has to read for the work of this step; null when nobody assigns it. */
export function jobVars(step: Step): AssignedVar[] | null {
  const job = JOBS[methodOf(step)?.job ?? ''];
  return job ? job.read.map(v => (v.said ? { ...v, names: Object.keys(job.at) } : v)) : null;
}

/** read: the values the plugin sent, by step. */
export function withJob(step: Step, read: Readonly<Record<string, readonly number[]>> | undefined): Step {
  const method = methodOf(step), job = JOBS[method?.job ?? ''], values = read?.[step.id] ?? [];
  const work = !job ? undefined : job.read[0].said ? Object.values(job.at)[values[0] - 1] : job.at[[...values].sort((a, b) => a - b).join()];
  if (!work || !step.mapLocation) return step;
  const at = work.x === undefined ? { ...step.mapLocation, npcs: step.inGame?.npcNames, objects: step.inGame?.objectNames } : { ...work, x: work.x, y: work.y!, plane: 0 };
  return ledTo(step, method!.name, `${work.label}. ${work.how}`, at);
}
