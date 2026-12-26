// The training advice in words: rates, hours and why a method was picked.
import type { MethodView, TimeEstimate, TrainingMethod } from './trainingRouter';
import { hoursText } from '../text/format';
import type { ToolUpgrade } from './toolUpgrade';
import { toolUse } from '../items/toolTiers';

const fmtK = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

/** "≈ 8k–11k XP per hour", "for you" when it is the model's figure for this player. */
export const rateText = (m: TrainingMethod) => {
  const r = m.xph!;
  return `${fmtK(r[0]) === fmtK(r[1]) ? `≈ ${fmtK(r[0])}` : `≈ ${fmtK(r[0])}–${fmtK(r[1])}`} XP per hour${m.rateSource === 'model' ? ' for you' : ''}`;
};

export function reasonFor(v: MethodView, level: number, upgrade: ToolUpgrade | null = null): string {
  const m = v.method;
  const parts: string[] = [];
  if (m.xph) parts.push(rateText(m));
  parts.push(m.effort === 'afk' ? 'almost no clicks' : m.effort === 'low' ? 'few clicks' : m.effort === 'medium' ? 'steady clicking' : 'needs full attention');
  if (m.risk !== 'none') parts.push(m.risk === 'high' ? 'risky' : 'small risk');
  if (m.lootPerHour && m.lootName) parts.push(`${m.lootName} ≈ +${fmtK(Math.round(m.lootPerHour / 100) * 100)} gp per hour`);
  if (m.spot?.how === 'drop') parts.push('drop when full');
  if (m.rateWarning) parts.push(m.rateWarning);
  if (m.costPerHour) parts.push(`${m.costName ?? (m.skills.includes('magic') ? 'runes' : 'arrows')} ≈ ${fmtK(Math.round(m.costPerHour / 100) * 100)} gp per hour`);
  else if (m.cost === 'cost') parts.push('material costs');
  else if (m.cost === 'profit') parts.push('can end in profit');
  // The money comparison of the methods: what an hour nets and what each XP costs or earns, at the market prices the choice used.
  if (m.xph && typeof m.costPerHour === 'number' && (m.costPerHour > 0 || (m.lootPerHour ?? 0) > 0)) {
    const net = m.marketNetPerHour ?? (m.lootPerHour ?? 0) - m.costPerHour;
    const perXp = net / ((m.xph[0] + m.xph[1]) / 2);
    const k = Math.abs(net) >= 1000 ? `${Math.round(Math.abs(net) / 1000)}k` : String(Math.round(Math.abs(net)));
    parts.push(`net ≈ ${net < 0 ? '−' : '+'}${k} gp per hour${Math.abs(perXp) < 0.005 ? '' : `, ${perXp < 0 ? '−' : '+'}${Math.abs(perXp).toFixed(2)} gp per XP`}`);
  }
  if (v.fundingShortfall) parts.push(`earn at least ${v.fundingShortfall.toLocaleString('en-US')} gp for the missing next-trip kit first`);
  if (v.status === 'PREP' && v.missing.length) parts.push(`first: ${v.missing.map((x) => x.label).join(', ')}`);
  if (v.status === 'LOCKED') parts.push(`locked: ${v.missing.map((x) => x.label).join(', ')}`);
  if (level < m.from) parts.push(`from level ${m.from}`);
  if (upgrade) parts.push(`${/^[aeiou]/i.test(upgrade.tool) ? 'an' : 'a'} ${upgrade.tool} (≈ ${fmtK(upgrade.price)} gp${upgrade.short !== undefined ? `; you have ${fmtK(upgrade.short)}` : upgrade.afterKit !== undefined ? `; only ${fmtK(upgrade.afterKit)} gp after the kit` : ''}) saves ≈ ${upgrade.coinsSaved !== undefined ? `${fmtK(Math.round(upgrade.coinsSaved))} gp after its price` : hoursText(upgrade.hours)} ${toolUse(upgrade.tool) ? 'until the next tier, the trip to buy it included' : 'on this method'}${upgrade.kitCost === null ? '; check kit stock and prices before buying' : ''}`);
  return parts.join('; ');
}

/** "about 3–4 h" / "≈ 2 h"; under an hour — in minutes. */
export function formatHours(t: TimeEstimate): string {
  const f = (h: number) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : `${h < 10 ? Math.round(h * 10) / 10 : Math.round(h)} h`);
  if (t.minHours === t.maxHours || f(t.minHours) === f(t.maxHours)) return `${t.source === 'measured' ? '≈' : 'about'} ${f(t.maxHours)}`;
  return `about ${f(t.minHours)}–${f(t.maxHours)}`;
}
