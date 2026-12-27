import { methodById } from './methods';
import { GRAND_EXCHANGE } from './plan';
import type { FundingMethod, Place } from './types';

export type Work = Pick<FundingMethod, 'guide' | 'clicks'> & { spot?: Place };
/** Coins the planner finds outside the catalogue (planning/earn.ts), by their source. */
const OTHER_WORK: Record<string, Work> = {
  heldProducts: { spot: GRAND_EXCHANGE, guide: [{ kind: 'sell', text: 'Withdraw them from the bank and sell them at the Grand Exchange.' }] },
  cropRuns: { guide: [
    { kind: 'perform', text: 'Harvest and replant every herb patch of the run: the Advice tab lists them.' },
    { kind: 'sell', text: 'Sell the herbs at the Grand Exchange.' },
  ] },
};
/** How a planned action earns its coins: a money method's source is `funding:<method>`. */
export const methodOf = (sourceIds: readonly string[] = []): Work | undefined => OTHER_WORK[sourceIds[0]] ?? methodById(sourceIds.find((id) => id.startsWith('funding:'))?.slice(8) ?? '');
