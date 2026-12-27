// The runs that grow on their own (Members), for the cards of the app and the card in the game. Herbs pay coins, the others give XP.
import { useBridge } from '../bridge';
import { useStore } from '../store';
import { usePriceView } from './usePriceView';
import { coinsPerMinute } from '../../domain/market/lootValue';
import { herbRun, xpRuns, type HerbRun } from '../../domain/training/cropRuns';

export interface Run { id: string; title: string; crop: string; url: string; places: HerbRun['patches']; everyMinutes: number; text: string; readyAt?: string }

const count = (n: number) => Math.round(n).toLocaleString('en-US');

/** With a skill: every run of it. Without one: the herb run and the runs whose timer the player has started. */
export function useRuns(skill?: string): Run[] {
  const { mode, progress } = useStore();
  const { stats, questsDone } = useBridge();
  const prices = usePriceView(mode === 'members');
  if (mode !== 'members') return [];
  const done = new Set(questsDone ?? []), ready = progress.runReadyAt ?? {};
  const levelOf = (name: string) => stats?.[name] ?? progress.levels[name];
  const farming = levelOf('farming'), herb = farming && (skill ?? 'farming') === 'farming' ? herbRun(farming, done, prices) : null;
  return [
    ...(herb ? [{ id: 'herb', title: 'Herb run', crop: herb.herb.seed.replace(/ seed$/, ''), url: herb.herb.url, places: herb.patches, everyMinutes: herb.everyMinutes,
      text: `About ${count(herb.net)} gp and ${count(herb.xp)} Farming XP after seeds, ultracompost and tax; ${herb.minutes.fast} to ${herb.minutes.slow} minutes.` }] : []),
    ...(skill ? [skill] : ['farming', 'hunter']).flatMap(name => xpRuns(name, levelOf(name) ?? 0, done, prices, coinsPerMinute(prices, 'members')))
      .filter(({ run }) => skill || ready[run.id]).map(({ run, crop, places, xp, cost }) => ({ id: run.id, title: run.title, crop: crop.name, url: crop.url, places, everyMinutes: crop.growMinutes,
        text: `${count(xp)} ${run.skill === 'hunter' ? 'Hunter' : 'Farming'} XP for about ${count(cost)} gp; ${run.minutes.join(' to ')} minutes. Each place takes ${crop.kit.map(item => `${item.count} ${item.name}`).join(' and ')}. ${run.tools.length ? `Bring a ${run.tools.join(' and a ').toLowerCase()}. ` : ''}${run.note}` })),
  ].map((run) => ({ ...run, ...(ready[run.id] ? { readyAt: ready[run.id] } : {}) }));
}
