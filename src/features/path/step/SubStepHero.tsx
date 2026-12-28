// The step view's hero: ONLY the sub-step the player is on (found from the arrow the game follows), what to do and say there, and the one button that leads
// the arrow to it; then the items that very sub-step asks for. The full walkthrough is a collapsed reference, never the thing you must read.

import { useMemo } from 'react';
import type { Step } from '../../../types';
import { useBridge } from '../../../state/bridge';
import { useStore } from '../../../state/store';
import { useQuestCursor } from '../../../state/hooks/useStageScope';
import { isClosed } from '../../../domain/quests/next-step';
import { usePlayerState } from '../../../state/playerStateContext';
import { findSubStep, instructionSubStep, itemStatus, subStepItems, type ItemStatus, type SubStep } from '../../../domain/quests/subStep';
import { Inline } from '../../../ui/Inline';
import { NavigateButton } from '../../../ui/NavigateButton';
import { ItemIcon } from '../../reference/WikiDrawer';
import { ItemMarketPrice } from '../prep/ItemMarketPrice';
import { findLocalItem } from '../../../domain/items/localItem';

/** The sub-step the arrow is on for this step; null while closed, offline, or on a detour. */
export function useSubStep(step: Step): SubStep | null {
  const { navTarget } = useBridge(), { cursor } = useQuestCursor(step);
  const { progress } = useStore();
  const closed = isClosed(progress, step.id);
  return useMemo(() => {
    if (closed) return null;
    if (cursor) return instructionSubStep(step, cursor);
    return findSubStep(step, navTarget);
  }, [step, navTarget, cursor, closed]);
}

/** bare: the title is already the current action of the workspace, so only the detail (what to say, the lead button) is drawn. */
export function SubStepHero({ step, sub, bare = false }: { step: Step; sub: SubStep; bare?: boolean }) {
  const { live } = useQuestCursor(step);
  const showAction = sub.action && sub.action.replace(/[.\s]+$/, '') !== sub.title.replace(/[….\s]+$/, '');
  return (
    <section className={`sub-hero ${bare ? 'is-bare' : ''}`} aria-label="Current sub-step">
      {!bare && (
        <>
          <p className="sub-hero-kicker">
            <span className="badge badge-now">Step {sub.index} of {sub.size}</span>
            <span className="muted small">{live ? 'in the game now' : 'you stopped here'}</span>
          </p>
          <h3 className="sub-hero-title">{sub.title}</h3>
        </>
      )}
      {showAction && <p className="sub-hero-action"><Inline text={sub.action} /></p>}
      {sub.dialogue.length > 0 && (
        <div className="sub-hero-say">
          <p className="subhead">Say in the dialogue</p>
          <ol className="sub-hero-options">
            {sub.dialogue.map((o, i) => <li key={i}><span>“{o}”</span></li>)}
          </ol>
        </div>
      )}
      {sub.target && (
        <div className="sub-hero-actions">
          <NavigateButton target={{ ...sub.target, stepId: step.id }} label="Lead to the target in the game" className="sub-hero-nav" />
        </div>
      )}
    </section>
  );
}

const STATUS_TEXT: Record<ItemStatus, string> = { bag: 'In Bag', bank: 'In Bank', missing: 'Missing', unknown: 'Not checked' };

export function SubStepItems({ step, sub }: { step: Step; sub: SubStep }) {
  const { state } = usePlayerState();
  const items = useMemo(() => subStepItems(step, sub), [step, sub]);
  if (!items.length) return null;
  return (
    <ul className="sub-items" aria-label="Items for this sub-step">
      {items.map((it) => {
        const status = itemStatus(state, it.name);
        return (
          <li key={it.name} className={`sub-item is-${status}`}>
            <ItemIcon src={it.iconUrl} alt="" size={24} />
            <span className="sub-item-name">{it.name}{it.count > 1 ? ` ×${it.count}` : ''}<br /><ItemMarketPrice name={it.name} id={step.itemsRequired?.find(r => r.nameEn === it.name)?.wikiItemId ?? findLocalItem(it.name)?.id} quantity={it.count} /></span>
            <span className={`sub-item-badge is-${status}`}>{STATUS_TEXT[status]}</span>
          </li>
        );
      })}
    </ul>
  );
}
