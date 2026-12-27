// Runs that grow on their own (Members): herbs pay coins; trees, fruit trees and bird houses give XP.
// "Planted" starts the timer. A run stays quiet while it is not open or its level is not known.
import { useEffect, useState } from 'react';
import { useBridge } from '../../state/bridge';
import { useStore } from '../../state/store';
import { usePriceView } from '../../state/hooks/usePriceView';
import { coinsPerMinute } from '../../domain/market/lootValue';
import { herbRun, xpRuns, type HerbRun } from '../../domain/training/cropRuns';
import { hoursText } from '../../domain/text/format';
import { NavigateButton } from '../../ui/NavigateButton';

interface Row { id: string; title: string; crop: string; url: string; places: HerbRun['patches']; everyMinutes: number; text: string }

const count = (n: number) => Math.round(n).toLocaleString('en-US');

/** With a skill: every run of it. Without one (Path): the herb run and the runs whose timer the player has started. */
export function RunCards({ skill }: { skill?: string }) {
  const { mode, progress, setRunReady } = useStore();
  const { stats, questsDone, enabled } = useBridge();
  const prices = usePriceView(mode === 'members');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(tick);
  }, []);
  if (mode !== 'members') return null;
  const done = new Set(questsDone ?? []), ready = progress.runReadyAt ?? {};
  const levelOf = (name: string) => stats?.[name] ?? progress.levels[name];
  const farming = levelOf('farming'), herb = farming && (skill ?? 'farming') === 'farming' ? herbRun(farming, done, prices) : null;
  const rows: Row[] = [
    ...(herb ? [{ id: 'herb', title: 'Herb run', crop: herb.herb.seed.replace(/ seed$/, ''), url: herb.herb.url, places: herb.patches, everyMinutes: herb.everyMinutes,
      text: `About ${count(herb.net)} gp and ${count(herb.xp)} Farming XP after seeds, ultracompost and tax; ${herb.minutes.fast} to ${herb.minutes.slow} minutes.` }] : []),
    ...(skill ? [skill] : ['farming', 'hunter']).flatMap(name => xpRuns(name, levelOf(name) ?? 0, done, prices, coinsPerMinute(prices, 'members')))
      .filter(({ run }) => skill || ready[run.id]).map(({ run, crop, places, xp, cost }) => ({ id: run.id, title: run.title, crop: crop.name, url: crop.url, places, everyMinutes: crop.growMinutes,
        text: `${count(xp)} ${run.skill === 'hunter' ? 'Hunter' : 'Farming'} XP for about ${count(cost)} gp; ${run.minutes.join(' to ')} minutes. Each place takes ${crop.kit.map(item => `${item.count} ${item.name}`).join(' and ')}. ${run.tools.length ? `Bring a ${run.tools.join(' and a ').toLowerCase()}. ` : ''}${run.note}` })),
  ];
  return <>{rows.map(row => {
    const left = Math.ceil((Date.parse(ready[row.id] ?? '') - now) / 60_000);
    return (
      <section key={row.id} className="plaque plaque-tip" aria-label={row.title}>
        <p><strong>{left > 0 ? `${row.title} in ${hoursText(left / 60)}` : `${row.title} ready`}</strong> · {row.crop} in {row.places.map((p, i) => (
          <span key={p.name}>{i ? ', ' : ''}{p.name}{enabled && <> <NavigateButton target={{ label: `${p.name}: ${row.title.toLowerCase()}`, ...p.tile }} compact /></>}</span>
        ))}</p>
        <p className="muted small">{row.text} <a href={row.url} target="_blank" rel="noreferrer">{row.crop} on the Wiki</a></p>
        {!(left > 0) && <div className="actions"><button type="button" className="btn btn-primary" onClick={() => setRunReady(row.id, new Date(Date.now() + row.everyMinutes * 60_000).toISOString())}>Planted</button></div>}
      </section>
    );
  })}</>;
}
