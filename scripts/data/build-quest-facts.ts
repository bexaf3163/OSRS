// Refresh canonical quest requirements/rewards; authored walkthroughs and historical step IDs stay in place.
import { readFileSync, writeFileSync } from 'node:fs';
import { wikiArticle } from './wiki.ts';
import { activityFacts, questFacts } from './quest-facts.ts';
import { REVIEWED_FLOWS } from './reviewed-flows.ts';
import { deriveQuests } from '../../src/data/quests.ts';
import type { Step } from '../../src/types/index.ts';

const steps = JSON.parse(readFileSync(new URL('../../src/data/authored/steps.json', import.meta.url), 'utf8')) as Step[];
// A step with an explicit "qp": 0 is a miniquest (Alfred Grimhand's Barcrawl); parts without qp belong to their quest.
const quests = deriveQuests(steps).filter(q => q.qp > 0 || steps.find(s => s.id === q.stepId)?.qp === 0);
const items = [];
const retrievedAt = new Date().toISOString();
for (const quest of quests) {
  const step = steps.find(s => s.id === quest.stepId)!;
  // A step that covers one subquest ("Recipe for Disaster — Another Cook's Quest") reads that subquest's own card.
  const sub = step.title.split(' — ');
  const page = sub.length === 2 ? sub.join('/') : decodeURIComponent(new URL(step.wikiUrl!).pathname.split('/').pop()!).replaceAll('_', ' ');
  // Membership comes from the route step (checked against Quest Helper): many Members cards do not state it.
  const article = await wikiArticle(page), ids = quest.parts.length ? quest.parts : [step.id];
  const facts = { ...(step.activity ? activityFacts(article, ids, retrievedAt, step.activity) : questFacts(article, ids, retrievedAt)), members: step.membersOnly === true };
  // A step that only starts a quest still needs its requirements (the Legends' Guild admits only players who meet them all), but fights nothing, earns nothing and takes minutes.
  // It keeps its own title once the whole quest is on the route too, so a quest that names the quest asks for the whole one.
  const startOnly = / \(the start only\)$/.test(step.title);
  items.push(startOnly
    ? { ...facts, ...(steps.some((s) => s.title === facts.id) ? { id: step.title } : {}), requirements: { ...facts.requirements, ...(step.startFree ? { skills: {} } : {}), capabilities: [] }, length: 'Very Short', rewards: { questPoints: 0, xp: {}, coins: 0 } } : facts);
}
if (!items.length || new Set(items.map(q => q.id)).size !== quests.length) throw new Error('Incomplete or duplicated quest catalogue');
writeFileSync(new URL('../../src/data/generated/questFacts.json', import.meta.url), JSON.stringify({ items }, null, 2) + '\n');
console.log(`Verified ${items.length} quests with source revisions`);
// A Wiki edit drops a reviewed flow (fail closed), which leaves the route short of that quest's items: say so here, not in a route gate run.
for (const { source } of items) {
  const reviewed = REVIEWED_FLOWS[source.title]?.revision;
  if (reviewed && reviewed !== source.revision) console.warn(`Reviewed flow dropped: ${source.title} was reviewed at ${reviewed}, the Wiki is at ${source.revision}; diff them and update reviewed-flows.ts`);
}
