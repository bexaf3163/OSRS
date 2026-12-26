// The first screen for a new player: what this is and the three things to do. It goes away on its own with the first mark or on "Got it".

import { useState } from 'react';
import { useStore } from '../../state/store';
import { hrefTo } from '../../domain/pages/pages';
import { STORAGE_KEYS } from '../../domain/persistence/storageKeys';

const KEY = STORAGE_KEYS.welcomeDone;

function dismissed(): boolean {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

export function Welcome({ compact = false }: { compact?: boolean }) {
  const { progress, mode } = useStore();
  const [hidden, setHidden] = useState(dismissed);
  if (hidden || Object.keys(progress.steps).length > 0) return null;
  const close = () => {
    try { localStorage.setItem(KEY, '1'); } catch { /* it comes back next time, which is harmless */ }
    setHidden(true);
  };
  return (
    <section className={`welcome-card ${compact ? 'is-compact' : ''}`} aria-label="Welcome">
      <div>
        <h2>Welcome to OSRS Path</h2>
        {compact
          ? <p className="muted">Do what the big heading says, press Done, and the page moves on.</p>
          : <p className="muted">{mode === 'f2p' ? 'All free-to-play quests' : 'All quests'} in the order that takes the least time, with the training and items they need.</p>}
        {!compact && <ol>
          <li><strong>Read the big heading.</strong> It is what to do right now.</li>
          <li><strong>Press Done</strong> when you have finished. The page moves to the next step.</li>
          <li><strong>Optional:</strong> connect RuneLite to see arrows and highlights in the game and to have steps tick themselves.</li>
        </ol>}
        {/* The Reference has no place on the rail: its two beginner sections are named here, where a new player looks first (2.94.3). */}
        <p className="small welcome-help">New to the game? <a href={hrefTo.reference('setup')}>Signing in and setup</a> · <a href={hrefTo.reference('stuck')}>If you do not know what to do</a></p>
      </div>
      <div className="welcome-actions">
        <button type="button" className="btn btn-primary" onClick={close}>Got it</button>
        <a className="btn btn-ghost" href={hrefTo.settings()} onClick={() => { try { localStorage.setItem(STORAGE_KEYS.settingsTab, 'game'); } catch { /* the tab opens on its own */ } }}>Set up RuneLite</a>
      </div>
    </section>
  );
}
