// Writes `waysIn` into portals.json: which hole above ground leads to each 16 by 16 square of the caves by the
// shortest walk on the cave map (worldRouting.json), and `rooms`: which ways lead out of each room of squares.
// Into worldRouting.json go the `tunnels`: the ways through a cave between two lands.
// It needs no network.
// Run after the map or the portals changed: npm run build-ways-in.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fromRow } from '../../src/domain/travel/portals.ts';
import { caveRooms, tunnelsOf, walkingMap, waysIn } from '../../src/domain/travel/worldRouting.ts';

const dir = `${fileURLToPath(new URL('../..', import.meta.url))}src/data/generated/`;
const read = (file: string) => JSON.parse(readFileSync(dir + file, 'utf8'));
const whole = read('worldRouting.json'), file = read('portals.json'), { below, ...world } = { ...whole, tunnels: [] };
// The rifts of the Abyss lead to every altar, but nobody goes to an altar through the Wilderness mage.
// Nor does anybody go to Dorgesh-Kaan through the Kalphite Lair.
const AVOIDED = [[3008, 4800, 3071, 4863], [2711, 5206, 2711, 5207]];
const walks = (rows: number[][]) => rows.filter(([x, y]) => !AVOIDED.some(([left, bottom, right, top]) => x >= left && x <= right && y >= bottom && y <= top));
const caves = { ...below, links: walks(below.links), source: world.source };
const free = await walkingMap(caves), surface = await walkingMap(world), portals = file.portals.map(fromRow);
file.waysIn = waysIn(surface, free, await walkingMap({ ...caves, links: walks([...below.links, ...below.gated]) }), portals);
file.rooms = caveRooms(free, portals);
writeFileSync(`${dir}portals.json`, `${JSON.stringify(file, null, 0).replace(/\],\[/g, '],\n[')}\n`);
whole.tunnels = tunnelsOf(surface, free, portals, below.gated);
writeFileSync(`${dir}worldRouting.json`, `${JSON.stringify(whole)}\n`);
console.log(`rooms: ${file.rooms.length}, ways in: ${Object.keys(file.waysIn).length} holes, ${Object.values<number[]>(file.waysIn).flat().length / 2} squares, tunnels: ${whole.tunnels.length}`);
