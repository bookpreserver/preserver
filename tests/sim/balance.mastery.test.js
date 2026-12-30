// The balance rule for weapon masteries. On its own, since it needs none of the slow measurements in balance.test.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { masteryAgainstBetter } from '../../tools/guns.js';

const pairs = masteryAgainstBetter(2000, 1);

for (const { id, above, mastered, better, isCheaper, isSafer } of pairs) {
  test(`${id} with level 20 mastery is no better choice than ${above} with none`, () => {
    assert.ok(!isCheaper, `a fight costs ${mastered.cost.toFixed(2)} against ${better.cost.toFixed(2)}`);
    assert.ok(!isSafer, `lost ${(mastered.lost * 100).toFixed(2)}% against ${(better.lost * 100).toFixed(2)}%`);
  });
}

test('every gun with one two further up is compared', () => {
  assert.equal(pairs.length, 12);
});
