// Runs that grow on their own (Members): herbs pay coins; trees, fruit trees and bird houses give XP.
// "Planted" starts the timer. A run stays quiet while it is not open or its level is not known.
import { useEffect, useState } from 'react';
import { useBridge } from '../../state/bridge';
import { useStore } from '../../state/store';
import { useRuns } from '../../state/hooks/useRuns';
import { hoursText } from '../../domain/text/format';
import { NavigateButton } from '../../ui/NavigateButton';

/** With a skill: every run of it. Without one (Path): the herb run and the runs whose timer the player has started. */
export function RunCards({ skill }: { skill?: string }) {
  const { setRunReady } = useStore();
  const { enabled } = useBridge();
  const rows = useRuns(skill);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(tick);
  }, []);
  return <>{rows.map(row => {
    const left = Math.ceil((Date.parse(row.readyAt ?? '') - now) / 60_000);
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
