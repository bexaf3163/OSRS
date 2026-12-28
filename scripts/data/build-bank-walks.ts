// Writes `walk` into the spots of skilling.json, trainers.json and processing.json: the real steps between the way
// in and the spot's bank, on the walking map (worldRouting.json). Writes `bankOf` into majorLocations.json: the banks
// of the quest places whose nearest bank by the straight line is a clearly longer walk. It needs no network.
// Run after any of those files, the quest places or the map changed: npm run build-bank-walks.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bankTable, bankWalks, questPlaces, walkingMap } from '../../src/domain/travel/worldRouting.ts';

const dir = `${fileURLToPath(new URL('../..', import.meta.url))}src/data/generated/`;
const read = (file: string) => JSON.parse(readFileSync(dir + file, 'utf8'));
const map = await walkingMap(read('worldRouting.json')), major = read('majorLocations.json'), { locations } = major;
for (const [file, list] of [['skilling.json', 'spots'], ['trainers.json', 'trainers'], ['processing.json', 'stations']] as const) {
  const data = read(file);
  const walks = bankWalks(map, data[list], locations, read('../authored/transport.json').boats);
  data[list] = data[list].map(({ walk: _, ...spot }: { walk?: number }, i: number) => (walks[i] === null ? spot : { ...spot, walk: walks[i] }));
  writeFileSync(dir + file, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`${file}: ${walks.filter((w) => w !== null).length} of ${walks.length} spots have a walk to their bank`);
}
const banks = Object.values<{ kind: string; needs?: string } & Parameters<typeof bankTable>[2][number]>(locations).filter((l) => l.kind === 'bank' && !l.needs);
major.bankOf = bankTable(map, questPlaces(read('../authored/steps.json'), read('../authored/questStages.json').quests), banks, 15);
writeFileSync(`${dir}majorLocations.json`, `${JSON.stringify(major, null, 2)}\n`);
console.log(`majorLocations.json: ${Object.keys(major.bankOf).length} places have another nearest bank than the straight line says`);
