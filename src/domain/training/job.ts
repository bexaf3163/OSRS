// Work whose target the game assigns on the spot: the customer of a Mahogany Homes contract, the house to steal an artefact from.
// The plugin reads the variable or hears the name (jobs in trainingMethods.json), and the step leads there, not back to the giver.
import { trainingMethodsJson } from '../../data';
import type { AssignedVar, Step } from '../../types';
import { ledTo, trainingMethodIdOf } from './methodStep';

interface Job { read: AssignedVar; /** By the variable's value, or by the name heard. */ at: Record<string, { label: string; x: number; y: number; npcs?: string[]; objects?: string[]; how: string }> }

const JOBS = trainingMethodsJson.jobs as unknown as Record<string, Job>;
const METHODS = new Map((trainingMethodsJson.methods as { id: string; name: string; job?: string }[]).map(m => [m.id, m]));
const methodOf = (step: Step) => METHODS.get(trainingMethodIdOf(step) ?? '');

/** What the plugin has to read for the work of this step; null when nobody assigns it. */
export function jobVars(step: Step): AssignedVar[] | null {
  const job = JOBS[methodOf(step)?.job ?? ''];
  return job ? [job.read.said ? { ...job.read, names: Object.keys(job.at) } : job.read] : null;
}

/** read: the values the plugin sent, by step. */
export function withJob(step: Step, read: Readonly<Record<string, readonly number[]>> | undefined): Step {
  const method = methodOf(step), job = JOBS[method?.job ?? ''], value = read?.[step.id]?.[0] ?? 0;
  const at = job && value > 0 ? (job.read.said ? Object.values(job.at)[value - 1] : job.at[value]) : undefined;
  return at ? ledTo(step, method!.name, `${at.label}. ${at.how}`, { ...at, plane: 0 }) : step;
}
