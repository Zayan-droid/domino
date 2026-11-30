/* Acceptance test for the one-route proof (tools/lib/route.mjs): the first Super
   Hard pond of the every-patch banks must FAIL with exactly three minimal routes,
   of 9, 7 and 7 pads. */
import { minimalRoutes, provesOneRoute } from '../lib/route.mjs';

const GRID = ['777066333', '777066333', '770006333', '772066535', '442002555',
  '442222255', '442121155', '441111115', '444111115'];
const n = 9;
const regions = [];
GRID.forEach((row, r) => [...row].forEach((ch, c) => { (regions[+ch] ||= []).push([r, c]); }));
const level = { n, regions: regions.filter(Boolean), start: [2, 1], goal: [2, 7] };
const locked = [[2, 6], [4, 4], [4, 6], [6, 3], [7, 3]];

const all = minimalRoutes(level, locked, { limit: 100 });
// pads the player lays: the route minus the 7 locked pads (frog, flower and the five)
const sizes = all.routes.map((r) => r.length - 7).sort((a, b) => b - a);
for (const r of all.routes) console.log(r.length, r.map((i) => `(${(i / n) | 0},${i % n})`).join(' '));
console.log(`nodes ${all.nodes}`);
const two = minimalRoutes(level, locked, { limit: 2 });
const ok = all.routes.length === 3 && sizes.join() === '9,7,7' && two.routes.length === 2
  && provesOneRoute(level, locked, all.routes[0]) === false;
console.log(ok ? 'PASS: Super Hard #0 fails the proof with 3 minimal routes (9, 7, 7 pads)'
  : `FAIL: got ${all.routes.length} routes, sizes ${sizes}`);
process.exit(ok ? 0 : 1);
