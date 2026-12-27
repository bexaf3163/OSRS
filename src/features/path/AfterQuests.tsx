// After the last quest: what to train next, by the same training engine as Skills. One click follows a goal through the
// ordinary training lifecycle (Path card, preparation, HUD); nothing is forced.

import { useMemo } from 'react';
import { usePlayerState } from '../../state/playerStateContext';
import { usePriceView } from '../../state/hooks/usePriceView';
import { useTradeRestriction } from '../../state/hooks/useTradeRestriction';
import { useExactXp } from '../../state/hooks/useExactXp';
import { checkpointsAfterQuests } from '../../domain/training/trackedTraining';
import { Eyebrow } from '../../ledger';
import { CheckpointList } from '../skills/CheckpointList';

const TEXT = {
  f2p: {
    eyebrow: 'F2P QUESTS COMPLETE', title: 'Next in F2P', label: 'F2P checkpoints',
    lead: 'Skill checkpoints for your account: one at a time in four phases. Skills that earn coins come first, so the skills that spend coins are paid from that profit. Follow one and the plan, the kit and the game lead you there.',
    none: 'Every F2P quest and skill checkpoint is done. Combat past 40 is optional: the Skills page compares each target\'s XP and coins for your levels, Ogress Warriors for Ranged among them. With membership, switch to Members at the top and the plan goes on.',
  },
  members: {
    eyebrow: 'EVERY QUEST COMPLETE', title: 'Next skill goals', label: 'Members skill goals',
    lead: 'Each skill to its next ten levels, then to 99. The plans that earn coins come first, so the ones that spend are paid from that profit. Follow one and the plan, the kit and the game lead you there.',
    none: 'Every quest is done, and so is every skill that the app plans.',
  },
};

export function AfterQuests({ waiting = null }: { waiting?: string | null }) {
  const { state } = usePlayerState();
  const prices = usePriceView(true);
  const trade = useTradeRestriction();
  const xp = useExactXp();
  const text = TEXT[state.mode];
  const rows = useMemo(() => checkpointsAfterQuests(state, { prices, restriction: trade.state }, xp),
    [state, prices, trade.state, xp]);
  return <>
    <Eyebrow>{text.eyebrow}{waiting && ` · ${waiting.toUpperCase()} OPTIONAL`}</Eyebrow>
    <h1 className="la-t">{text.title}</h1>
    {rows.length ? <>
      <p className="muted f2p-next-lead">{text.lead}</p>
      <CheckpointList rows={rows} label={text.label} />
    </> : <p className="muted">{text.none}</p>}
  </>;
}
