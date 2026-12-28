// The plan's mode is the player's choice, but the game knows the membership: after a Bond, or once it is over, the plan stayed in the
// wrong mode until the player found the switch.
import { useState } from 'react';
import { STORAGE_KEYS } from '../domain/persistence/storageKeys';
import { useBridge } from '../state/bridge';
import { useStore } from '../state/store';
import { Icon } from '../ledger';

const kept = () => { try { return localStorage.getItem(STORAGE_KEYS.modeKept); } catch { return null; } };

export function ModeNotice() {
  const { gear, player } = useBridge(), { mode, setMode } = useStore(), member = gear?.member;
  // Asked once per character and situation: some members follow the free plan on purpose.
  const [keep, setKeep] = useState(kept), now = `${player}|${member}`;
  if (member === undefined || member === (mode === 'members') || keep === now) return null;
  return <div className="plaque la-notice" role="status" aria-label="Membership">
    <div className="la-shield" aria-hidden="true"><Icon name="shield" size={24} strokeWidth={1.4} /></div>
    <div className="la-notice-text"><b>{member ? 'Your character is a member' : 'Your membership is over'}</b>{member ? 'The plan still has only free quests and places.' : 'The plan still leads to quests and places for members.'}</div>
    <button type="button" className="btn btn-primary btn-sm" onClick={() => setMode(member ? 'members' : 'f2p')}>{member ? 'Switch to Members' : 'Switch to Free'}</button>
    <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setKeep(now); try { localStorage.setItem(STORAGE_KEYS.modeKept, now); } catch { /* asked again after a restart */ } }}>Keep this plan</button>
  </div>;
}
