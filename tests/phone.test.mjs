// Run: node tests/phone.test.mjs
import assert from 'node:assert/strict';
import { groupPresets } from '../web/phone.js';

const items = [{ n: 5, name: 'UK OD' }, { n: 151, name: 'My Lead' }, { n: 152, name: 'Clean' }];
const ns = (l) => l.map((i) => i.n);
let g = groupPresets(items, '');
assert.deepEqual([ns(g.user), ns(g.factory)], [[151, 152], [5]]);
g = groupPresets(items, ' LEAD ');
assert.deepEqual([ns(g.user), ns(g.factory)], [[151], []]);
g = groupPresets(items, '005');
assert.deepEqual([ns(g.user), ns(g.factory)], [[], [5]]);
g = groupPresets(items, '15');
assert.deepEqual([ns(g.user), ns(g.factory)], [[151, 152], []]);
console.log('phone ok');

// Preset favourites: numbers 1-200, at most 5, no doubles.
const { cleanFavs, toggleFav, MAX_FAVS } = await import('../web/presetfavs.js');
assert.equal(MAX_FAVS, 5);
assert.deepEqual(cleanFavs([153, '7', 0, 201, 1.5, 153, 5, 6, 7, 8, 9]), [153, 5, 6, 7, 8]);
assert.deepEqual(cleanFavs({ evil: 1 }), []);
assert.deepEqual(toggleFav([153, 5], 5), { list: [153], full: false });
assert.deepEqual(toggleFav([153], 12), { list: [153, 12], full: false });
assert.deepEqual(toggleFav([1, 2, 3, 4, 5], 6), { list: [1, 2, 3, 4, 5], full: true });
console.log('favs ok');
