import type { Step } from '../../../types';
import type { TacticalFrame, TacticalInput } from '../tactical';
import type { CandidateAction, Minutes, PlanningSnapshot } from '../contracts';
import { createReadinessEngine } from '../../readiness/readinessEngine';
import { buildNeed } from '../../economy/funding/need';
import { buildSnapshot } from '../../economy/funding/snapshot';
import { buildBudget } from '../../economy/funding/budget';
import { resolvePreparation } from '../preparation';
import { preparationTime } from '../preparationTime';
import { bankAccess } from '../../travel/banks';
import { sumMinutes, SWITCH_THRESHOLD } from '../cost';
import { levelOf } from '../../player/playerState';
import { xpForLevel } from '../../player/xp';
import type { TrainingCandidate } from '../training';
import { completedQuests, encounterSetups, evaluateSetups, type EncounterSetup } from './setups';
import { estimateStepFights } from '../../combat/fightEstimate';
import { withFightNotes } from '../../quests/fightNotes';
import { safetyBlockers } from '../../prep/prepPlan';
import { coinsPerMinute } from '../../market/lootValue';
import { EARN_CAP, strain } from '../../combat/kitPick';

export interface EncounterFrame extends TacticalFrame {
  encounter: NonNullable<TacticalFrame['encounter']>;
}

/** Cost alternative preparations of this encounter through the SAME engines used for ordinary requirements.
 * Hypothetical stats never leave the estimator; the executable frame always has observed inventory/equipment/levels. */
export function chooseEncounter(input: TacticalInput, step: Step, goalId: string,
  resolveTraining: (step: Step) => TacticalFrame,
  trainingCandidate: (skill: string, target: number) => TrainingCandidate | null, committedReserve: number): EncounterFrame | null {
  const { snapshot } = input;
  const origin = snapshot.player.position.known ? snapshot.player.position.value : null;
  const finish = step.mapLocation ? { x: step.mapLocation.x, y: step.mapLocation.y, plane: step.mapLocation.plane } : null;
  const walk = input.walk ?? (() => null);
  function context(execution: Step, facts: PlanningSnapshot = snapshot) {
    const window = [execution]; // Price this encounter only; the committed window's fees are retained separately below.
    const engine = createReadinessEngine({ steps: window, window, progress: { ...input.progress, steps: {} }, qp: snapshot.questPoints.known ? snapshot.questPoints.value : 0,
      mode: snapshot.scope.mode, state: facts.player, prices: input.prices, questInstruction: null });
    const plan = engine.plan(execution), readiness = engine.readiness(execution);
    const need = buildNeed({ step: execution, prep: plan, prices: input.prices, owned: facts.player.owned, manual: facts.player.manual });
    const snap = buildSnapshot({ state: facts.player, window: input.window, questPoints: snapshot.questPoints.known ? snapshot.questPoints.value : null,
      ironman: input.ironman, position: origin });
    const baseBudget = buildBudget({ snap, need, prices: input.prices, recs: [], bankValue: null, committedWindow: true });
    const reserve = Math.max(baseBudget.reserve, committedReserve);
    const budget = { ...baseBudget, reserve, spendable: baseBudget.liquid.amount === null ? null : Math.max(0, baseBudget.liquid.amount - reserve) };
    return { step: execution, plan, readiness, budget, need };
  }
  function prepare(execution: Step, facts: PlanningSnapshot = snapshot) {
    const frame = context(execution, facts);
    const action = resolvePreparation({ snapshot: facts, goalId, ...frame, coinsRequired: frame.need.fees.now, ironman: input.ironman,
      train: () => null, gather: input.gather, earn: required => input.earn(execution, required, frame.budget, goalId) });
    return { ...frame, action };
  }
  const rate = coinsPerMinute(input.prices, snapshot.scope.mode);
  function evaluate(setup: EncounterSetup) {
    // Raising only the planned skills enables their later purchase; the copied state still owns/wears ONLY real items.
    const future = setup.targets.length ? { ...snapshot, player: { ...snapshot.player, levels: { ...snapshot.player.levels,
      ...Object.fromEntries(setup.targets.map(t => [t.skill, { known: true as const, value: t.level, source: 'profile' as const }])) } } } : snapshot;
    const supplies = prepare(setup.step, future);
    if (safetyBlockers(supplies.plan.safety ?? [], supplies.plan.lines, true).length || supplies.plan.slots.over > 0) return null;
    const { need, budget } = supplies;
    const priced = need.minimum.unpriced === 0 && need.unknown === 0;
    // Price the whole kit, not just whichever missing line happened to be first. Never spend unsold loot or unread bank GP.
    const required = priced ? need.minimum.cost + budget.reserve : null;
    const gap = required !== null && budget.liquid.amount !== null ? Math.max(0, required - budget.liquid.amount) : null;
    const earning = gap && budget.liquid.complete ? input.earn(setup.step, required!, budget, goalId) : null;
    if (gap && budget.liquid.complete && !earning) return null;
    let action = earning ?? supplies.action;
    let active: TacticalFrame | null = null, from = origin, unmeasuredXp = 0, train = 0;
    const parts: (Minutes | null)[] = [];
    const share = setup.targets.length > 1 ? input.trainShare?.(setup.targets) ?? 1 : 1;
    for (const target of setup.targets) {
      const candidate = trainingCandidate(target.skill, target.level);
      // Magic is only trained for a safespot spell fight (setups.ts): nothing reaches the player there, so the
      // Hitpoints that combat training earns do not matter and any Magic method serves.
      // A protection prayer earns no Hitpoints either, so any Prayer method serves too.
      if (!candidate?.step || (!candidate.combatXp && target.skill !== 'magic' && target.skill !== 'prayer')) return null;
      // XP work comes from trainingRouter; actual current-kit preparation and every walking leg are separate.
      const at = candidate.step.mapLocation, spot = at ? { x: at.x, y: at.y, plane: at.plane } : null;
      if (!active) {
        active = resolveTraining(candidate.step);
        if (active.action?.kind === 'VERIFY' || active.action?.kind === 'MANUAL_WAIT') return null;
        action = active.action ?? { ...candidate.action, feasibility: 'READY' as const };
        parts.push(spot ? preparationTime(active, origin, walk, input.gather, spot, snapshot.quests, bankAccess(snapshot.player)) : null);
      } else parts.push(spot ? walk(from, spot) : null);
      const work = candidate.remaining && { ...candidate.remaining, fast: candidate.remaining.fast * share, typical: candidate.remaining.typical * share, slow: candidate.remaining.slow * share };
      parts.push(work);
      train += work?.typical ?? 0;
      if (!candidate.remaining) unmeasuredXp += xpForLevel(target.level) - xpForLevel(levelOf(snapshot.player, target.skill) ?? 1);
      from = spot;
    }
    const pricedFrame = { ...supplies, action: earning ?? supplies.action };
    parts.push(finish ? preparationTime(pricedFrame, from, walk, input.gather, finish, snapshot.quests, bankAccess(snapshot.player)) : null);
    const preparation = sumMinutes(parts);
    const total = sumMinutes([preparation, setup.fight]);
    const actual = active ?? supplies;
    const coins = budget.liquid.amount ?? 0, spent = Math.min(required ?? 0, coins);
    return { setup, action, actual, preparation, total, train, gp: required,
      // Coins at hand were earned too, past the half hour that a kit may cost and by the share of them it takes:
      // 13.5 of 14.7 million gp to save 6 minutes lose to 3,000 gp, but a rich player buys instead of training.
      coinTime: rate ? strain(spent, coins, EARN_CAP[snapshot.scope.mode]) / rate : 0, unmeasuredXp, unknown: parts.filter(part => !part).length,
      known: setup.fight.typical + parts.reduce((sum, part) => sum + (part?.typical ?? 0), 0) };
  }
  const before = input.lastAction?.goalId === goalId ? input.lastAction : undefined;
  const baseline = encounterSetups(step, snapshot, input.prices, input.ironman, { currentOnly: true });
  // Already safe and supplied: do not spend money or start training just for a marginal faster kill.
  const current = baseline[0];
  const ready = current && evaluate(current);
  const needsCheck = (kind?: string) => kind === 'VERIFY' || kind === 'MANUAL_WAIT';
  const rows = ready && !ready.action ? [ready] : evaluateSetups(encounterSetups(step, snapshot, input.prices, input.ironman, { keep: before?.kit, trains: before?.trains, hides: true }), snapshot,
    setup => setup.current ? ready || null : evaluate(setup),
    row => row.total && !needsCheck(row.action?.kind) ? { train: row.train, total: row.total.typical + row.coinTime } : null);
  // Complete rows compare by total time. An incomplete row never wins by what it leaves out: an unknown part is not zero
  // minutes. Something the player can do now comes before a check, then the smallest unmeasured training (its XP is known),
  // then fewer unknown parts, then known minutes.
  const check = (row: typeof rows[number]) => Number(needsCheck(row.action?.kind));
  rows.sort((a, b) => Number(!a.total) - Number(!b.total) || check(a) - check(b) || a.unmeasuredXp - b.unmeasuredXp || a.unknown - b.unknown
    || (a.total?.typical ?? a.known) + a.coinTime - (b.total?.typical ?? b.known) - b.coinTime
    || (a.gp ?? Infinity) - (b.gp ?? Infinity) || a.setup.label.localeCompare(b.setup.label));
  // Without memory of the last plan a bow and a melee plan each looked faster in the other's body armour, so the two were
  // equipped in turns for good. As for goals (decision.ts), another way must be clearly faster.
  const skills = (targets: EncounterSetup['targets']) => targets.map(t => t.skill).join(' ');
  const time = (row: typeof rows[number]) => row.total!.typical + row.coinTime;
  // The kit too: a power amulet with a platebody and a strength amulet with a chainbody took turns for good (In Search of the Myreque).
  const kit = (row: typeof rows[number]) => (row.setup.gear.equipment ?? []).map(p => p.name).sort();
  const was = before?.trains, same = was ? rows.filter(row => row.total && !check(row) && skills(row.setup.targets) === skills(was)) : [];
  // The way as it was wins by its time alone: kept for its own sake, it held F2P to levels a better kit had made too high (1 h).
  const fresh = same.filter(row => !row.setup.again), last = fresh.find(row => kit(row).join() === before!.kit?.join()) ?? fresh[0];
  const chosen = last && time(rows[0]) >= time(last) * (1 - SWITCH_THRESHOLD) ? last : rows[0];
  if (!chosen) return null;
  const describe = (row: typeof chosen) => `${row.setup.label}: ${row.preparation ? `${row.preparation.fast.toFixed(1)}–${row.preparation.slow.toFixed(1)} min preparation/travel` : 'preparation/travel time unknown'} + ${row.setup.fight.fast.toFixed(1)}–${row.setup.fight.slow.toFixed(1)} min combat${row.gp === null ? '; cost unknown' : `; ${row.gp.toLocaleString('en-US')} gp required including reserves`}`;
  const unknown = rows.filter(r => !r.total);
  const reasons = [`Combat strategy: ${chosen.setup.label}. ${chosen !== rows[0] ? 'Kept from the last plan, as no other way is clearly faster.' : chosen.total ? 'Lowest estimated complete time among costed safe alternatives, counting the coins they use.' : 'Time comparison incomplete; verify the unpriced parts.'}`,
    ...(!current ? ['Current equipment: the conservative food estimate does not fit the encounter inventory.'] : []),
    describe(chosen), ...rows.filter(r => r !== chosen).slice(0, 3).map(describe),
    ...(chosen.setup.targets.length ? ['Training pace and later kit changes are phased forecasts; each phase is checked again against observed levels and possessions.'] : []),
    ...(unknown.length && chosen.total ? [`Not fully compared: ${unknown.slice(0, 3).map(r => r.setup.label).join('; ')}; missing travel, supply or earning time.`] : [])];
  const { setup } = chosen;
  const told = withFightNotes(chosen.actual.step, estimateStepFights(setup.step, setup.stats, setup.gear, undefined, completedQuests(snapshot)));
  const action: CandidateAction | null = chosen.action ? { ...chosen.action, trains: chosen.setup.targets, kit: kit(chosen), executionStep: told,
    reasons: [...chosen.action.reasons, ...reasons] } : null;
  return { ...chosen.actual, step: told, action, preparationMinutes: chosen.preparation, encounter: { work: chosen.setup.fight, reasons,
    uncertain: unknown.length > 0 || chosen.setup.targets.length > 0 } };
}
