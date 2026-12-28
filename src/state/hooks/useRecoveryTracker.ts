// The recovery mode for screens: watches the MOVED events from the game (death, teleport), decides whether it is a derailment
// (lib/recovery.ts); while it is a derailment, asks the plugin every half minute where the player is: near the step — the mode ends.
// "This is not a derailment" is remembered: whatever happened before that button no longer counts.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useBridge } from '../bridge';
import { useStore } from '../store';
import { detectRecovery, type Point, type Recovery } from '../../domain/travel/recovery';
const POLL_MS = 30_000;

export interface ActiveRecovery {
  stepId: string;
  recovery: Recovery;
}

export function useRecoveryTracker(): { active: ActiveRecovery | null; dismiss: () => void } {
  const { moves, activeStepId, locate, state, gear, dismissedAt, dismissSetback } = useBridge();
  const { steps } = useStore();
  // The plan leads to the grave itself, and with the things back the death is over.
  const grave = gear ? !!gear.grave : null, stood = useRef(false);
  const [collectedAt, setCollectedAt] = useState(0);
  useEffect(() => {
    if (stood.current && grave === false) setCollectedAt(Date.now());
    if (grave !== null) stood.current = grave;
  }, [grave]);
  const [here, setHere] = useState<Point | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const step = activeStepId ? steps.find((s) => s.id === activeStepId) ?? null : null;

  const candidate = useMemo(
    () => (step && !grave ? detectRecovery({ moves, step, now, dismissedAt: Math.max(dismissedAt, collectedAt), here }) : null),
    [moves, step, now, dismissedAt, collectedAt, here, grave],
  );

  // While derailed, we check whether the player has reached the step; every half minute, no more often.
  const active = Boolean(candidate);
  useEffect(() => {
    if (!active || state !== 'online') return undefined;
    let alive = true;
    const tick = () => {
      setNow(Date.now());
      void locate().then((p) => { if (alive && p) setHere(p); });
    };
    tick();
    const t = setInterval(tick, POLL_MS);
    return () => { alive = false; clearInterval(t); };
  }, [active, state, locate]);

  // A new jump: the previous "where am I" is out of date.
  useEffect(() => { setHere(null); }, [moves.length]);

  const value = useMemo<ActiveRecovery | null>(() => (step && candidate ? { stepId: step.id, recovery: candidate } : null), [step, candidate]);
  return { active: value, dismiss: dismissSetback };
}
