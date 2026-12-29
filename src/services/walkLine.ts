// The walk the game shows on the ground. The plugin asks (a WALK event) when its arrow points across the surface,
// and the app answers with the bends of the real walk: the arrow leads around rivers and walls instead of through them.
import { defaultTransport, parseTile, type BridgeTransport } from './runeliteBridge';
import { requestWorldRoutes } from './worldRoutes';

/** Geometry belongs to no character or snapshot. */
const SCOPE = { characterId: 'map', mode: 'members' as const, gameSessionId: 'map', snapshotRevision: 0 };

export async function answerWalk(asked: { from?: unknown; to?: unknown; level?: unknown; agility?: unknown; plain?: unknown }, transport: BridgeTransport = defaultTransport()): Promise<void> {
  const from = parseTile(asked.from), to = parseTile(asked.to);
  const batch = from && to && await requestWorldRoutes(SCOPE, from, [to], 'corners', { level: typeof asked.level === 'number' ? asked.level : undefined, ...(typeof asked.agility === 'number' ? { agility: asked.agility } : {}), plain: asked.plain === true });
  // A newer question took this one's place, or the worker is gone: the plugin asks again after a few steps.
  if (!batch) return;
  await transport.request('POST', '/walk', { to, way: (batch.corners ?? []).map(p => `${p.x},${p.y},${p.plane}`).join(' '), ...(batch.apart ? { apart: true } : {}), ...(batch.cave ? { cave: true } : {}), ...(batch.acts?.length ? { acts: batch.acts } : {}), ...(batch.foes ? { foes: batch.foes.text, foesLeft: batch.foes.left } : {}) });
}
