import { useCallback, useState } from 'react';
import { STORAGE_KEYS } from '../../domain/persistence/storageKeys';

/** "This is not a setback": deaths and teleports before that moment no longer count. */
export function useDismissal(): { dismissedAt: number; dismissSetback: () => void } {
  const [dismissedAt, setDismissedAt] = useState(() => { try { return Number(localStorage.getItem(STORAGE_KEYS.recoveryDismissed)) || 0; } catch { return 0; } });
  const dismissSetback = useCallback(() => {
    const t = Date.now();
    setDismissedAt(t);
    try { localStorage.setItem(STORAGE_KEYS.recoveryDismissed, String(t)); } catch { /* it is remembered until a restart */ }
  }, []);
  return { dismissedAt, dismissSetback };
}
