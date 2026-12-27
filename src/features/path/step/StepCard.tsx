// The step details by section: one view of the Path workspace at a time.

import { Fragment, useState, type ReactNode } from 'react';
import type { Field, Step, StepItemRequirement } from '../../../types';
import { levelById, stepTitle } from '../../../data';
import { useStore } from '../../../state/store';
import { useQuestPoints } from '../../../state/hooks/useQuestPoints';
import { blockerParts, blockersOf, isClosed } from '../../../domain/quests/next-step';
import { levelOf } from '../../../domain/persistence/progress';
import { IconCheck, IconExternal, TYPE_LABEL } from '../../../ui/Icons';
import { Inline } from '../../../ui/Inline';
import { LevelInput } from '../../../ui/LevelInput';
import { StepImage } from './StepImage';
import { StepMap } from '../../map/StepMap';
import { InGamePanel } from '../InGamePanel';
import { TravelPlan } from '../prep/TravelPlan';
import { FoodAdvice } from '../combat/FoodAdvice';
import { BranchSuggestions } from '../BranchSuggestions';
import { UpgradePrompt } from '../combat/UpgradePrompt';
import { GearPrompt } from '../../gear/GearPrompt';
import { ReadinessPanel } from '../prep/ReadinessPanel';
import { OneTripCard } from '../prep/OneTripCard';
import { useReadinessEngine } from '../../../state/readinessContext';
import { StepTasks } from './StepTasks';
import { StepTraining } from '../../skills/TrainingCard';
import { ItemIcon, useWiki } from '../../reference/WikiDrawer';
import { plural } from '../../../domain/text/format';
import { LiveXp } from '../../../ui/LiveXp';
import { SubStepHero, SubStepItems, useSubStep } from './SubStepHero';
import { QuestOverview } from '../QuestOverview';
import { overviewOf } from '../../../domain/quests/subStep';
import { CarryNote, LoadoutsCard } from '../RouteNotes';
import { TravelTip } from '../prep/TravelTip';
import { ItemMarketPrice } from '../prep/ItemMarketPrice';
import { parseAmount } from '../../../domain/items/checklist';
import { hrefTo } from '../../../domain/pages/pages';
import { Icon } from '../../../ledger';

const WARN_LABELS = new Set(['Dangerous', 'Attention', 'Combat']);

function amountText(a: string | number): string {
  return typeof a === 'number' ? `×${a.toLocaleString('en-US')}` : /^\d/.test(a) ? `×${a}` : a;
}

function ItemChip({ item }: { item: StepItemRequirement }) {
  const { openItem } = useWiki();
  return (
    <li>
      <button type="button" className="item-chip" onClick={() => openItem(item.wikiItemId ?? item.nameEn, item.nameEn)}
        title="Open in the OSRS Wiki inspector">
        <span className="item-chip-head">
          <ItemIcon src={item.iconUrl} alt="" />
          <span className="item-chip-name">
            <strong>{item.nameEn}</strong> <strong className="item-amount">{amountText(item.amount)}</strong>
            {item.heals ? <span className="badge badge-heal" title={`Restores ${item.heals} ${plural(item.heals, 'hitpoint', 'hitpoints')}`}>+{item.heals} HP</span> : null}
          </span>
          <span className="item-chip-lens" aria-hidden="true"><Icon name="search" size={13} /></span>
        </span>
        {item.howToGet && <span className="item-chip-how"><Inline text={item.howToGet} /></span>}
        <ItemMarketPrice name={item.nameEn} id={item.wikiItemId} quantity={parseAmount(item.amount)} />
      </button>
    </li>
  );
}

/** A collapsed section ("[+] Future Preparation"): its content mounts on the first opening, so a closed one costs nothing. */
function Fold({ title, hint, children, open }: { title: string; hint?: string; children: ReactNode; open?: boolean }) {
  const [opened, setOpened] = useState(!!open);
  return (
    <details className="step-fold" open={open || undefined} onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) setOpened(true); }}>
      <summary><span className="step-fold-title">{title}</span>{hint && <span className="muted small"> · {hint}</span>}</summary>
      {opened && <div className="step-fold-body">{children}</div>}
    </details>
  );
}

function FieldRow({ field }: { field: Field }) {
  return (
    <div className={`field ${WARN_LABELS.has(field.label) ? 'is-warn' : ''}`}>
      <dt>{field.label}</dt>
      <dd><Inline text={field.text} /></dd>
    </div>
  );
}

export type StepTab = 'steps' | 'prep' | 'travel' | 'details';

/** mapShown: the workspace already draws the map and the travel tip above this view. */
export function StepBody({ step, tab, mapShown = false }: { step: Step; tab: StepTab | 'safety'; mapShown?: boolean }) {
  const { progress, mode } = useStore();
  const qp = useQuestPoints();
  const { openNpc } = useWiki();
  const engine = useReadinessEngine();
  const recovering = engine.ctx.recovery?.stepId === step.id;
  const sub = useSubStep(step);
  const dependencyBlockers = blockersOf(step, progress, qp, engine.dependencies);
  const blockers = isClosed(progress, step.id) ? null : dependencyBlockers;
  const links = [
    step.wikiUrl && { href: step.wikiUrl, label: 'Wiki' },
    step.quickGuideUrl && { href: step.quickGuideUrl, label: 'Quick Guide' },
    step.mapUrl && { href: step.mapUrl, label: 'Wiki map' },
  ].filter(Boolean) as { href: string; label: string }[];

  // Shared blocks are composed into the current step tabs; calculations stay independent of presentation.
  const metaRow = (
    <div className="step-meta-row">
      <span className="muted small">{TYPE_LABEL[step.type]}</span>
      {links.length > 0 && (
        <span className="link-chips">
          {links.map((l) => (
            <a key={l.label} className="link-chip" href={l.href} target="_blank" rel="noopener noreferrer">
              {l.label} <IconExternal />
            </a>
          ))}
        </span>
      )}
    </div>
  );


  const where = (
    <>
      {step.npc ? (
        <section className="plaque plaque-npc" aria-label="NPC and start point">
          <button type="button" className="npc-name" onClick={() => openNpc(step.npc!)} title="Open in the OSRS Wiki inspector">
            {step.npc.nameEn} <Icon name="search" size={13} />
          </button>
          {step.npc.location && <p><Inline text={step.npc.location} /></p>}
          <p className="npc-badges">
            {step.npc.floor && <span className="badge badge-floor">Floor: {step.npc.floor}</span>}
            {step.npc.dialogue && <span className="badge badge-dialogue">Dialogue: {step.npc.dialogue}</span>}
          </p>
        </section>
      ) : step.where ? (
        <section className="plaque plaque-npc" aria-label="Place">
          <p><Inline text={step.where} /></p>
          {step.floor && <p className="npc-badges"><span className="badge badge-floor">Floor: {step.floor}</span></p>}
        </section>
      ) : null}
      {step.npc && step.where && <p><Inline text={step.where} /></p>}
    </>
  );

  const warning = step.warning && <div className="plaque plaque-warning" role="note"><Inline text={step.warning} /></div>;

  const how = step.how && <p className="step-how"><Inline text={step.how} /></p>;
  const bring = step.bring && <p className="small"><span className="muted">Bring: </span><Inline text={step.bring} /></p>;

  const items = (
    <>
      {step.itemsRequired && step.itemsRequired.length > 0 && (
        <section className="step-section">
          <h4 className="subhead">Required items and food</h4>
          <ul className="item-grid">{step.itemsRequired.map((it, i) => <ItemChip key={`${it.nameEn}-${i}`} item={it} />)}</ul>
        </section>
      )}
      {step.itemsRecommended && step.itemsRecommended.length > 0 && (
        <section className="step-section">
          <h4 className="subhead">Recommended to bring</h4>
          <ul className="item-grid">{step.itemsRecommended.map((it, i) => <ItemChip key={`${it.nameEn}-${i}`} item={it} />)}</ul>
        </section>
      )}
      {step.type === 'gear' && step.itemsRequired?.length ? (
        <p className="muted small"><a href={hrefTo.shopping()}>Grand Exchange shopping list</a> — buying for the planner's next steps at once.</p>
      ) : null}
    </>
  );

  const image = step.imageUrl && <StepImage src={step.imageUrl} caption={step.imageCaption} />;

  const parts = step.questStages?.route?.length ? step.questStages.route : [{ title: '', steps: step.quickSteps ?? [] }];
  // Lines such as "see the table on the Wiki" need the way there.
  const pictures = step.quickGuideUrl && / on the Wiki|see the Wiki/.test(JSON.stringify(parts)) && step.quickGuideUrl;
  const quick = !!step.quickSteps?.length && <>
    {parts.map((part, p) => (
      <Fragment key={p}>
        {parts.length > 1 && <h4 className="subhead">{part.title}</h4>}
        {part.items && <p className="muted small">For this part: <Inline text={part.items} /></p>}
        <ol className="quick-steps" start={1 + parts.slice(0, p).reduce((n, before) => n + before.steps.length, 0)}>
          {part.steps.map((q, i) => <li key={i}><Inline text={q} />{part.notes?.[i] && <ul className="quick-notes">{part.notes[i].map((note, n) => <li key={n}><Inline text={note} /></li>)}</ul>}</li>)}
        </ol>
      </Fragment>
    ))}
    {pictures && <p className="small"><a href={pictures} target="_blank" rel="noopener noreferrer">Pictures and tables: quick guide on the Wiki <IconExternal /></a></p>}
  </>;

  const nQuick = step.quickSteps?.length ?? 0;
  // The critical field warnings ("Dangerous", "Attention", "Combat") are always visible, the other fields — in the details.
  const fieldsAll = step.fields ?? [];
  const fieldsWarn = fieldsAll.filter((f) => WARN_LABELS.has(f.label));
  const fieldsRest = fieldsAll.filter((f) => !WARN_LABELS.has(f.label));
  const fieldList = (list: Field[]) => list.length > 0 && <dl className="fields">{list.map((f, i) => <FieldRow key={i} field={f} />)}</dl>;

  const notes = (
    <>
      {step.proTip && <div className="plaque plaque-tip"><strong>Tip:</strong> <Inline text={step.proTip} /></div>}
      {step.safespot && <div className="plaque plaque-safespot"><strong>Safespot:</strong> <Inline text={step.safespot} /></div>}
      {mode === 'members' && step.membersAlternative && (
        <div className="plaque plaque-members"><Inline text={step.membersAlternative} /></div>
      )}
    </>
  );

  const requires = (
    <>
      {(step.requires.length > 0 || step.minQp !== undefined) && (
        <p className="requires small">
          <span className="muted">Depends on: </span>
          {step.requires.map((r, i) => (
            <span key={r}>
              {i > 0 && ', '}
              <a href={hrefTo.step(r)} className={`step-ref ${!dependencyBlockers?.steps.includes(r) ? 'is-met' : ''}`}>{stepTitle(r)}</a>
              {!dependencyBlockers?.steps.includes(r) && <span className="visually-hidden"> (met)</span>}
            </span>
          ))}
          {step.minQp !== undefined && (
            <span className={qp >= step.minQp ? 'is-met' : ''}>{step.requires.length ? ', ' : ''}quest points ≥ {step.minQp} (now {qp})</span>
          )}
        </p>
      )}
      {blockers && <p className="notice small">The step can be marked now too, but by the plan first: {blockerParts(blockers).join(', ')}.</p>}
    </>
  );

  const targets = step.targets && step.targets.length > 0 && (
    <div className="targets">
      <h4 className="subhead">Levels</h4>
      <div className="targets-grid">
        {step.targets.map((t) => {
          const name = levelById.get(t.skill)?.name ?? t.skill;
          const reached = levelOf(progress, t.skill) >= t.level;
          return (
            <div key={t.skill} className={`target ${reached ? 'is-reached' : ''}`}>
              <LevelInput id={t.skill} label={name} compact />
              <span className="target-goal">goal {t.level}{reached && <IconCheck />}</span>
            </div>
          );
        })}
      </div>
      <LiveXp targets={step.targets} />
    </div>
  );

  const doneWhen = <div className="plaque plaque-done"><strong>Done when:</strong> <Inline text={step.doneWhen} /></div>;

  if (tab === 'safety') return <div className="workspace-safety">{warning}{fieldList(fieldsWarn)}</div>;
  if (tab === 'steps') {
    // A step without a walkthrough and without a current line has nothing for the walkthrough panel: it is not drawn as an empty box.
    const walkthrough = !!sub || overviewOf(step).length > 0;
    return (
      <div className="step-details is-tab">
        {walkthrough && (
          <div className="quest-panel quest-walkthrough">
            <QuestOverview step={step} sub={sub} />
            {sub && <SubStepHero step={step} sub={sub} bare />}
            {sub && <SubStepItems step={step} sub={sub} />}
          </div>
        )}
        {/* The walkthrough of a training step already has its method. */}
        {!sub && !step.questStages && !step.followsMethod && (recovering ? (
          <details className="zen-more"><summary className="small">What to do on the step — after returning</summary>{how}</details>
        ) : how)}
        {/* No stage data and no live line: the quick path is the walkthrough itself, so it is open, not folded away as a reference. */}
        {!walkthrough && quick && (
          <section className="quest-panel quest-quick" aria-label="Walkthrough">
            <h3 className="overview-title">Walkthrough</h3>
            {quick}
          </section>
        )}
        {doneWhen}
        <CarryNote step={step} />
        <StepTasks step={step} />
        {walkthrough && (quick || (sub && how)) && (
          <Fold title="Full walkthrough and dialogue" hint={nQuick ? `${nQuick} ${nQuick === 1 ? 'step' : 'steps'}, with detailed instructions` : 'for reference'}>
            {sub && how}
            {step.questStages && !sub && how}
            {quick}
          </Fold>
        )}
        {!step.questStages && !sub && !quick && where}
      </div>
    );
  }
  if (tab === 'prep') {
    return (
      <div className="step-details is-tab">
        <ReadinessPanel step={step} />
        <LoadoutsCard step={step} />
        <CarryNote step={step} />
        <StepTasks step={step} />
        <OneTripCard step={step} />
        <StepTraining step={step} />
        <UpgradePrompt step={step} />
        <GearPrompt step={step} />
        <FoodAdvice step={step} />
        <BranchSuggestions step={step} />
        {bring}
        {/* "What you need" above names every item and its state once; the cards with where to get each one are a click away. */}
        {(step.itemsRequired?.length || step.itemsRecommended?.length) ? (
          <details className="zen-more item-sources">
            <summary className="small">Where to get each item</summary>
            {items}
          </details>
        ) : null}
      </div>
    );
  }
  if (tab === 'travel') {
    return (
      <div className="step-details is-tab">
        {!mapShown && <TravelTip step={step} />}
        {!mapShown && <StepMap step={step} />}
        <InGamePanel step={step} />
        <TravelPlan step={step} />
      </div>
    );
  }
  // details: rewards, requirements, sources, notes and the raw step data
  return (
    <div className="step-details is-tab">
      {where}
      <p className="small related-reference">
        <span className="muted">Reference: </span>
        <a href={hrefTo.reference('transport')}>Teleports, canoes and boats</a> · <a href={hrefTo.reference('plugins')}>RuneLite plugins</a> · <a href={hrefTo.reference('stuck')}>If you do not know what to do</a>
      </p>
      {metaRow}
      {notes}
      {requires}
      {targets}
      {(step.itemsRequired?.length || step.itemsRecommended?.length || image || fieldsRest.length > 0) && (
        <Fold title="Items, details and fields" hint="the raw step data">
          {items}
          {image}
          {fieldList(fieldsRest)}
        </Fold>
      )}
    </div>
  );
  
}
