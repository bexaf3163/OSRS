import { describe, expect, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { allSteps, majorLocationsJson, processingJson, questStagesJson, skillingJson, trainersJson } from '../../data';
import { STAIRS_TILES_PER_FLOOR, nearestBank } from './banks';
import { TRANSPORT } from './network';
import { worldRoutingJson } from '../../data/worldRouting';
import { actsOnWalk, apartOnFoot, bankTable, bankWalks, caveRooms, foesOnWalk, collisionSubset, questPlaces, walkCorners, walkingMap, walkRoutes, waysIn, type CollisionSubset } from './worldRouting';

const point = (x: number, y: number) => ({ x, y, plane: 0 });
/** One region drawn from rows of text, the first row in the south. Two letters side by side are joined, a dot is blocked. */
function drawn(rows: string[], extra: Partial<CollisionSubset> = {}) {
  const bits = new Uint8Array(1024), open = (x: number, y: number) => (rows[y]?.[x] ?? '.') !== '.';
  rows.forEach((row, y) => [...row].forEach((_, x) => {
    if (open(x, y)) bits[(y * 64 + x) >> 2] |= ((open(x, y + 1) ? 1 : 0) | (open(x + 1, y) ? 2 : 0)) << (((y * 64 + x) & 3) * 2);
  }));
  return collisionSubset({ source: { revision: 'fixture' }, regions: [0], bits, ...extra });
}
const field = (width: number, height: number) => Array.from({ length: height }, () => 'x'.repeat(width));

describe('walking on the map', () => {
  it('walks a real detour instead of passing through a wall or cutting its corner', () => {
    const map = drawn(['x.x', 'x.x', 'xxx']);
    expect(map.canStep(0, 0, 1, 0)).toBe(false);
    expect(map.canStep(0, 1, 1, 1)).toBe(false);
    expect(walkRoutes(map, point(0, 0), [point(2, 0)])).toEqual([expect.objectContaining({ status: 'ESTIMATED', tiles: 6 })]);
  });
  it('takes a slide down and never up', () => {
    const map = drawn(['xxxx', '....', 'xxxx'], { links: [[3, 2, 3, 0, 1]] });
    expect(walkRoutes(map, point(0, 2), [point(0, 0)])[0]).toMatchObject({ status: 'ESTIMATED', tiles: 7 });
    expect(walkRoutes(map, point(0, 0), [point(0, 2)])[0].status).toBe('UNKNOWN');
    expect(walkCorners(map, point(0, 2), point(0, 0))).toEqual([point(0, 2), point(3, 2), point(3, 0), point(0, 0)]);
  });
  it('takes a shortcut with the Agility level, when it is quicker than the way around', () => {
    const wall = ['x'.repeat(12), ...Array<string>(9).fill('xxxxx.xxxxxx')], map = (steps: number) => drawn(wall, { climbs: [[4, 9, 6, 9, 20, steps]] });
    const tiles = (steps: number, agility: number) => walkRoutes(map(steps), point(4, 9), [point(6, 9)], agility)[0].tiles;
    // Around the wall it is 20 steps.
    expect([tiles(8, 19), tiles(8, 20), tiles(30, 20)]).toEqual([20, 8, 20]);
    const bends = walkCorners(map(8), point(0, 9), point(11, 9), [], 20)!;
    expect(bends).toEqual([point(0, 9), point(4, 9), point(6, 9), point(11, 9)]);
    // The game's words for it reach the plugin, for the outline and the card.
    const named = drawn(wall, { climbs: [[4, 9, 6, 9, 20, 8]], acts: { 'Climb-over Crumbling wall 24222': [4, 9] } });
    walkCorners(named, point(0, 9), point(11, 9), [], 20);
    expect(actsOnWalk(named, bends, point(11, 9))).toEqual([{ i: 1, id: 24222, action: 'Climb-over Crumbling wall' }]);
    // Nothing else leads there: the name tells the level that is missing.
    const only = drawn(['xxxxx.xxxxxx'], { climbs: [[4, 0, 6, 0, 20, 8]], gated: [[4, 0, 6, 0]], acts: { 'Climb-over Crumbling wall 24222': [4, 0] } });
    expect(actsOnWalk(only, walkCorners(only, point(0, 0), point(11, 0), [], 19)!, point(11, 0))[0].action).toBe('Climb-over Crumbling wall (20 Agility)');
  });
  it('goes through a cave at its real length, one way, and ends the arrow at its hole', () => {
    const wall = ['x'.repeat(12), ...Array<string>(9).fill('xxxxx.xxxxxx'), 'xxxxx.xxxxxx'], tunnels = [[4, 9, 6, 9, 7]];
    const steps = (map: ReturnType<typeof drawn>, a: [number, number], b: [number, number]) => walkRoutes(map, point(...a), [point(...b)])[0].tiles;
    // Around the wall it is 20 steps, through the cave 7.
    expect(steps(drawn(wall, { tunnels }), [4, 9], [6, 9])).toBe(7);
    expect(steps(drawn(wall, { tunnels }), [6, 9], [4, 9])).toBe(20);
    expect(steps(drawn(wall, { tunnels: [[4, 9, 6, 9, 40]] }), [4, 9], [6, 9])).toBe(20);
    const lands = drawn(wall.slice(1), { tunnels });
    expect(steps(lands, [0, 8], [11, 8])).toBe(4 + 7 + 5);
    expect(apartOnFoot(lands, point(0, 8), point(11, 8))).toBe(false);
    expect(walkCorners(lands, point(0, 8), point(11, 8))?.at(-1)).toEqual(point(4, 9));
    expect(lands.isHole(point(4, 9))).toBe(true);
  });
  it('gives each cave room its own exits', () => {
    // The bank basement beside the Varrock Sewers has a staircase that the sewers do not reach.
    const caves = drawn(['x'.repeat(30) + '..' + 'x'.repeat(20)], { regions: [100] }), way = { plane: 0, toX: 0, toY: 3400, toPlane: 0, id: 1, action: 'Climb-up Ladder', req: '' };
    expect(caveRooms(caves, [{ ...way, x: 2, y: 6400 }, { ...way, x: 9, y: 3400, toY: 6400 }, { ...way, x: 40, y: 6400 }, { ...way, x: 45, y: 6400, plane: 1 }]))
      .toEqual([[[0], [400, 1424]], [[2, 3], [2448, 3472]]]);
  });
  it('leads around monsters that attack, unless the way around is long or they stand at its end', () => {
    // The dark wizards stand beside the road from Lumbridge to Varrock.
    const open = drawn(field(60, 40)), foe = { x: 30, y: 10 };
    const around = walkCorners(open, point(10, 10), point(50, 10), [foe])!;
    expect(around.length).toBeGreaterThan(2);
    for (let i = 1; i < around.length; i++) {
      const [a, b] = [around[i - 1], around[i]], n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      for (let k = 0; k <= n; k++) expect(Math.max(Math.abs(a.x + Math.round((b.x - a.x) * k / n) - 30), Math.abs(a.y + Math.round((b.y - a.y) * k / n) - 10))).toBeGreaterThan(4);
    }
    const straight = [point(10, 10), point(50, 10)];
    expect(walkCorners(drawn(field(60, 9)), point(10, 4), point(50, 4), [{ x: 30, y: 4 }])).toEqual([point(10, 4), point(50, 4)]);
    expect(walkCorners(open, point(10, 10), point(33, 10), [foe])).toEqual([point(10, 10), point(33, 10)]);
    // Without a way around the walk names them, until they are behind.
    const wolf = { x: 30, y: 4, level: 25, name: 'White wolf' };
    expect(foesOnWalk([point(10, 4), point(50, 4)], point(50, 4), [wolf, { ...wolf, level: 38 }, { ...wolf, x: 12, name: 'Bear' }])).toEqual({ text: 'White wolf (level 38)', left: 16 });
    expect(foesOnWalk([point(10, 4), point(50, 4)], point(50, 4), [wolf, { ...wolf, x: 52 }])).toBeNull(); // to the wolves
    expect(foesOnWalk(around, point(50, 10), [{ ...wolf, y: 10 }])).toBeNull();
    // The next walk starts with every tile open again.
    expect(walkCorners(open, point(10, 10), point(50, 10))).toEqual(straight);
    // Upstairs in a cave: the mark lies 4,096 tiles east.
    const up = (x: number) => ({ x, y: 9500, plane: 1 }), shade = { x: 3050 + 4096, y: 9500, level: 73, name: 'Shadow' };
    expect(foesOnWalk([up(3000), up(3100)], up(3100), [shade])?.text).toBe('Shadow (level 73)');
    expect(foesOnWalk([{ ...up(3000), plane: 0 }, { ...up(3100), plane: 0 }], up(3100), [shade])).toBeNull();
  });
  it('tells two caves apart, and passes a locked door only when nothing else leads there', () => {
    const rows = ['xxx..xxx'];
    expect(apartOnFoot(drawn(rows), point(0, 0), point(7, 0))).toBe(true);
    expect(walkCorners(drawn(rows), point(0, 0), point(7, 0))).toBeNull();
    expect(walkCorners(drawn(rows, { gated: [[2, 0, 5, 0]] }), point(0, 0), point(7, 0))).toEqual([point(0, 0), point(2, 0), point(5, 0), point(7, 0)]);
    // One way only: nobody comes back through it.
    expect(walkCorners(drawn(rows, { gated: [[2, 0, 5, 0, 1]] }), point(7, 0), point(0, 0))).toBeNull();
    // With a free way around, the door stays closed.
    expect(walkRoutes(drawn(['x.x', 'x.x', 'xxx'], { gated: [[0, 0, 2, 0]] }), point(0, 0), [point(2, 0)])[0].tiles).toBe(6);
    expect(apartOnFoot(drawn(rows), point(0, 0), point(30, 0))).toBe(false);
  });
  it('names the hole whose cave reaches the place, not the nearest one', () => {
    // The wall at 5 keeps the first hole's room apart from the long cave.
    const caves = drawn(['x'.repeat(5) + '.' + 'x'.repeat(40)], { regions: [100] }), hole = { plane: 0, toY: 6400, toPlane: 0, id: 1, action: 'Climb-down Ladder', req: '' };
    const found = waysIn(drawn(field(40, 40)), caves, caves, [{ ...hole, x: 5, y: 5, toX: 1 }, { ...hole, x: 20, y: 5, toX: 38 }]);
    expect(found).toEqual({ '20,5': [400, 29, 1424, 16, 2448, 5] });
  });
  it('ends next to a counter or a closed room, as an allowance only', () => {
    const map = drawn(['xxxx.x']);
    expect(walkRoutes(map, point(0, 0), [point(4, 0)])[0]).toMatchObject({ status: 'UNKNOWN', tiles: null, nearest: { tiles: 3, gap: 1 } });
    expect(walkRoutes(map, point(0, 0), [point(5, 0)])[0]).toMatchObject({ status: 'UNKNOWN', nearest: { tiles: 3, gap: 2 } });
    expect(walkRoutes(map, point(0, 0), [point(30, 0)])[0].nearest).toBeUndefined();
  });
  it('starts from the nearest open tile when the origin is enclosed (the Grand Exchange centre)', () => {
    expect(walkRoutes(drawn(['.xxxx']), point(0, 0), [point(4, 0)])[0]).toMatchObject({ status: 'UNKNOWN', nearest: { tiles: 3, gap: 1 } });
  });
  it('starts below an upper floor and above a dungeon', () => {
    // After a quest that ended upstairs in Lumbridge Castle no place had a walking time.
    const map = drawn(['', 'xxxx']);
    expect(walkRoutes(map, { ...point(0, 1), plane: 1 }, [point(3, 1)])[0]).toMatchObject({ status: 'UNKNOWN', nearest: { tiles: 3, gap: 0 } });
    expect(walkRoutes(map, point(0, 6401), [point(3, 6401)])[0].nearest).toEqual({ tiles: 3, gap: 0 });
  });
  it('knows when water lies between two lands, and does not end on the wrong bank', () => {
    const rows = field(53, 20).map(row => `${row.slice(0, 25)}...${row.slice(28)}`);
    const [route] = walkRoutes(drawn(rows), point(20, 5), [point(30, 5)]);
    expect(route).toMatchObject({ status: 'UNKNOWN', apart: true });
    expect(route.nearest).toBeUndefined();
    // A stile or a rope bridge joins them. One that needs a quest is only an estimate.
    expect(walkRoutes(drawn(rows, { links: [[24, 5, 28, 5]] }), point(20, 5), [point(30, 5)])[0]).toMatchObject({ status: 'ESTIMATED', tiles: 7 });
    const [gated] = walkRoutes(drawn(rows, { gated: [[24, 5, 28, 5]] }), point(20, 5), [point(30, 5)]);
    expect(gated.status).toBe('UNKNOWN');
    expect(gated).toEqual(expect.objectContaining({ nearest: { tiles: 7, gap: 0 } }));
    expect(gated.apart).toBeUndefined();
  });
  it('gives the game the bends of a walk, never a line through a wall', () => {
    const map = drawn(['x.x', 'x.x', 'xxx']);
    expect(walkCorners(map, point(0, 0), point(2, 0))).toEqual([point(0, 0), point(0, 2), point(2, 2), point(2, 0)]);
    expect(walkCorners(drawn(field(30, 30)), point(0, 0), point(20, 7))).toEqual([point(0, 0), point(20, 7)]);
    expect(walkCorners(drawn(['xx.xx'.padEnd(20, '.') + 'xx']), point(0, 0), point(21, 0))).toBeNull();
  });
  it('ends at a ladder whose other end is far away: the way goes on from there', () => {
    const rows = field(60, 3).map(row => `${row.slice(0, 20)}....................${row.slice(40)}`);
    expect(walkCorners(drawn(rows, { links: [[10, 0, 50, 0]] }), point(0, 0), point(55, 0))).toEqual([point(0, 0), point(10, 0)]);
  });
  it('invents nothing off the map', () => {
    const map = drawn(['xx']);
    expect(walkRoutes(map, point(0, 0), [point(70, 1)])[0]).toMatchObject({ status: 'UNKNOWN', tiles: null });
    expect(walkRoutes(map, point(70, 1), [point(0, 0)])[0]).toMatchObject({ status: 'UNKNOWN', tiles: null });
  });
});

describe('the shipped map', async () => {
  const map = await walkingMap(worldRoutingJson);
  const tiles = (from: ReturnType<typeof point>, to: ReturnType<typeof point>) => {
    const [route] = walkRoutes(map, from, [to]);
    return route.apart ? 'apart' : route.tiles ?? (route.nearest ? route.nearest.tiles + route.nearest.gap : null);
  };
  it('reaches Members lands through their gates and passes', () => {
    expect(map.covers(point(3208, 3214))).toBe(true);
    expect(map.covers({ ...point(3208, 3214), plane: 2 })).toBe(false);
    const near = (a: ReturnType<typeof point>, b: ReturnType<typeof point>, most: number) => {
      const walked = tiles(a, b);
      expect(typeof walked).toBe('number');
      expect(walked as number).toBeGreaterThanOrEqual(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) - 10);
      expect(walked as number).toBeLessThan(most);
    };
    near(point(3222, 3218), point(3213, 3424), 330); // Lumbridge to Varrock
    near(point(2965, 3380), point(2895, 3455), 250); // Falador to Taverley, through the gate
    near(point(3304, 3190), point(3311, 3109), 140); // Al Kharid to the desert, through the Shantay Pass
    near(point(3253, 3420), point(3493, 3480), 350); // Varrock to Canifis, under the Paterdomus temple
    near(point(2660, 3300), point(2461, 3440), 400); // East Ardougne to the Gnome Stronghold
  });
  it('tells islands from the mainland, and a cliff from a short walk', () => {
    expect(tiles(point(3222, 3218), point(2540, 2850))).toBe('apart'); // Corsair Cove: the shortcut from the Feldip Hills is no way for a free player
    expect(tiles(point(2354, 3170), point(2268, 3204))).toBeLessThan(150); // Lletya to the tracker of Regicide, through the traps
    expect(tiles(point(3222, 3218), point(3680, 2970))).toBe('apart'); // Mos Le'Harmless
    expect(tiles(point(3045, 3235), point(2925, 3150))).toBe('apart'); // Karamja: a ship goes there
    expect(tiles(point(3405, 3157), point(3361, 3147))).toBeGreaterThan(250); // down from the Eagles' Eyrie, where the necklace of passage lands: 44 tiles in a straight line
  });
  it('crosses no guild that needs a level', () => {
    const inGuild = (from: ReturnType<typeof point>, to: ReturnType<typeof point>) => walkCorners(map, from, to)!.some(p => p.x > 2585 && p.x < 2596 && p.y > 3082 && p.y < 3093);
    expect(inGuild(point(2570, 3087), point(2612, 3092))).toBe(false);
    expect(inGuild(point(2570, 3087), point(2590, 3087))).toBe(true);
  });
  it('leads the arrow of the game around rivers and walls', () => {
    const stiles = new Set(worldRoutingJson.links.flatMap(([ax, ay, bx, by]) => [`${ax},${ay}>${bx},${by}`, `${bx},${by}>${ax},${ay}`]));
    for (const [a, b] of [[point(3222, 3218), point(3213, 3424)], [point(3093, 3243), point(2965, 3380)], [point(3109, 3364), point(3185, 3440)]]) {
      const bends = walkCorners(map, a, b)!;
      expect(bends.length).toBeGreaterThan(2);
      expect(bends.length).toBeLessThan(60);
      bends.slice(1).forEach((to, i) => {
        const from = bends[i];
        if (stiles.has(`${from.x},${from.y}>${to.x},${to.y}`)) return;
        const dx = to.x - from.x, dy = to.y - from.y, n = Math.max(Math.abs(dx), Math.abs(dy));
        for (let k = 0, x = from.x, y = from.y; k < n; k++) {
          const nx = from.x + Math.round(dx * (k + 1) / n), ny = from.y + Math.round(dy * (k + 1) / n);
          expect(map.canStep(x, y, nx - x, ny - y)).toBe(true);
          x = nx; y = ny;
        }
      });
    }
  });
  it('knows the caves too', async () => {
    const below = await walkingMap({ ...worldRoutingJson.below, source: worldRoutingJson.source });
    // The Dwarven Mine: from the Falador staircase to the iron rocks, and up to the Ice Mountain ladder.
    const bends = walkCorners(below, point(3058, 9776), point(3018, 9850))!;
    expect(bends.length).toBeGreaterThan(3);
    expect(bends[bends.length - 1]).toMatchObject({ plane: 0 });
    expect(walkCorners(below, point(3222, 3218), point(3018, 9850))).toBeNull();
    // Cam Torum lies on an upper floor. The entrance in its north opens with the quest, and the way out is free.
    const torum = { x: 1439, y: 9509, plane: 1 }, moons = { x: 1433, y: 9632, plane: 1 };
    expect(walkCorners(below, torum, moons)?.at(-1)).toEqual({ x: 1439, y: 9599, plane: 1 });
    // The stairs of Dorgesh-Kaan: the walk ends at their foot.
    expect(walkCorners(below, point(2747, 5374), { x: 2702, y: 5350, plane: 1 })?.at(-1)).toEqual(point(2721, 5358));
  });
  it('gives the training spots their real walk to the bank (npm run build-bank-walks)', () => {
    const spots = [...skillingJson.spots, ...trainersJson.trainers, ...processingJson.stations] as Parameters<typeof bankWalks>[1];
    expect(spots.map(spot => (spot as { walk?: number }).walk ?? null)).toEqual(bankWalks(map, spots, majorLocationsJson.locations, TRANSPORT.boats));
    // The willows of Port Sarim: 67 tiles in a straight line, but the walk goes around the bay.
    expect(walkRoutes(map, point(3027, 3176), [point(3093, 3243)])[0].nearest?.tiles).toBeGreaterThan(140);
  });
  it('names the bank with the shortest walk where the straight line is wrong (npm run build-bank-walks)', () => {
    const banks = Object.values(majorLocationsJson.locations as Record<string, Parameters<typeof bankTable>[2][number] & { kind: string; needs?: string }>).filter(l => l.kind === 'bank' && !l.needs);
    const table: Record<string, string> = majorLocationsJson.bankOf, places = questPlaces(allSteps, questStagesJson.quests as never);
    const known = new Set(places.map(p => `${p.x},${p.y}`));
    expect(Object.keys(table).filter(key => !known.has(key))).toEqual([]);
    for (const place of places.filter((_, i) => i % 149 === 0)) {
      const key = `${place.x},${place.y}`;
      expect({ key, bank: bankTable(map, [place], banks, STAIRS_TILES_PER_FLOOR)[key] }).toEqual({ key, bank: table[key] });
    }
    // Draynor Manor: Varrock's bank is 76 tiles away through the river, 246 on foot.
    const manor = point(3109, 3364);
    expect(nearestBank(manor, { members: false })?.label).toBe('Draynor Bank');
    // From the player the live walk decides.
    const from = point(3111, 3371);
    expect(nearestBank(from, { members: false })?.label).toBe('Varrock West Bank');
    expect(nearestBank(from, { members: false }, (a, b) => { const [r] = walkRoutes(map, a, [b]); return r.tiles ?? r.nearest?.tiles ?? null; })?.label).toBe('Draynor Bank');
  });
  it('answers a batch over the whole mainland in time (p50 under 0.5 s, p95 under 1 s; the guard has load margin)', () => {
    // Varrock square, Falador park, Draynor bank, Al Kharid bank, Edgeville bank, Port Sarim docks, the Gnome Stronghold.
    const targets = [point(3213, 3424), point(2994, 3376), point(3092, 3245), point(3269, 3167), point(3094, 3493), point(3029, 3217), point(2461, 3440)];
    const times = Array.from({ length: 9 }, () => {
      const start = performance.now();
      expect(walkRoutes(map, point(3222, 3218), targets).every(route => route.status === 'ESTIMATED' || route.nearest)).toBe(true);
      return performance.now() - start;
    }).sort((a, b) => a - b);
    if (process.env.PROBE) appendFileSync(process.env.PROBE, `routes p50=${times[4].toFixed(0)} p95=${times[8].toFixed(0)} ms\n`);
    expect(times[4]).toBeLessThan(500);
    expect(times[8]).toBeLessThan(1_000);
  }, 60_000);
});
