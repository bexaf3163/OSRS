// The herb, tree and bird house runs for the card in the game (snapshot part "runs", plugin 2.312.0 and later). It draws nothing.
import { useEffect, useRef } from 'react';
import { useBridge } from '../../state/bridge';
import { useRuns } from '../../state/hooks/useRuns';
import { gateAllows } from '../../domain/persistence/profiles';
import { clipText } from '../../domain/text/format';
import { supportsSnapshot } from '../../services/runeliteBridge';

export function RunSync() {
  const { state, plugin, gate, setPrepPart } = useBridge();
  const runs = useRuns();
  const snapshot = supportsSnapshot(plugin?.protocol ?? null);
  const payload = gateAllows(gate) ? runs.map(({ id, title, crop, places, everyMinutes, text, kit, readyAt }) => ({
    id, title, crop, every: everyMinutes, text: clipText(text), places: places.map(({ name, tile }) => ({ label: name, x: tile.x, y: tile.y, plane: tile.plane })), ...kit,
    ...(readyAt ? { readyAt: Date.parse(readyAt) } : {}),
  })) : [];
  const key = JSON.stringify(payload);
  const sent = useRef<string | null>(null);

  useEffect(() => {
    if (state !== 'online' || !snapshot) {
      sent.current = null;
      return;
    }
    if (key === sent.current) return;
    sent.current = key;
    setPrepPart('runs', payload);
    // payload is described by key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, snapshot, key, setPrepPart]);

  return null;
}
