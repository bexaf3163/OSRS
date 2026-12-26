import type { DecisionScope } from './contracts';

export function sameSession(a: DecisionScope, b: DecisionScope): boolean {
  return a.characterId === b.characterId && a.mode === b.mode && a.gameSessionId === b.gameSessionId;
}
/** Guard success and failure continuations alike; an older snapshot is not current even within the same login. */
export function acceptsDecision(current: DecisionScope, candidate: DecisionScope): boolean {
  return sameSession(current, candidate) && current.snapshotRevision === candidate.snapshotRevision;
}
