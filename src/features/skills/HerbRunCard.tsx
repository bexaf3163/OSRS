// The herb run (Members): the best paying herb over the open patches at live prices, and when the herbs have grown again.
// "Planted" starts the timer; the card stays quiet while nothing pays or Farming is not known yet.
import { useEffect, useState } from 'react';
import { useBridge } from '../../state/bridge';
import { useStore } from '../../state/store';
import { usePriceView } from '../../state/hooks/usePriceView';
import { herbRun } from '../../domain/training/cropRuns';
import { NavigateButton } from '../../ui/NavigateButton';

export function HerbRunCard() {
  const { mode, progress, setHerbRun } = useStore();
  const { stats, questsDone, enabled } = useBridge();
  const prices = usePriceView(mode === 'members');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(tick);
  }, []);
  const farming = stats?.farming ?? progress.levels.farming;
  const run = mode === 'members' && farming ? herbRun(farming, new Set(questsDone ?? []), prices) : null;
  if (!run) return null;
  const planted = progress.herbRunAt ? Date.parse(progress.herbRunAt) : null;
  const left = planted === null ? 0 : Math.ceil((planted + run.everyMinutes * 60_000 - now) / 60_000);
  const herb = run.herb.seed.replace(/ seed$/, '');
  return (
    <section className="plaque plaque-tip" aria-label="Herb run">
      <p><strong>{left > 0 ? `Herb run in ${left} min` : 'Herb run ready'}</strong> · {herb} in {run.patches.map((p, i) => (
        <span key={p.name}>{i ? ', ' : ''}{p.name}{enabled && <> <NavigateButton target={{ label: `${p.name} herb patch`, ...p.tile }} compact /></>}</span>
      ))}</p>
      <p className="muted small">
        About {run.net.toLocaleString('en-US')} gp and {run.xp.toLocaleString('en-US')} Farming XP after seeds, ultracompost and tax;
        {' '}{run.minutes.fast} to {run.minutes.slow} minutes. <a href={run.herb.url} target="_blank" rel="noreferrer">{herb} on the Wiki</a>
      </p>
      {left <= 0 && <div className="actions"><button type="button" className="btn btn-primary" onClick={() => setHerbRun(new Date(now).toISOString())}>Planted</button></div>}
    </section>
  );
}
