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
