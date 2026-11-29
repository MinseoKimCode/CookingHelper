import test from 'node:test';
import assert from 'node:assert/strict';
import { groupByShelf, ingredientInfo } from '../mobile/ingredientInfo.ts';

test('common ingredients land on the right shelf with a matching emoji', () => {
  const cases = {
    달걀: ['🥚', 'dairy'],
    계란: ['🥚', 'dairy'],
    두부: ['🧈', 'dairy'],
    토마토: ['🍅', 'veg'],
    대파: ['🌿', 'veg'],
    양파: ['🧅', 'veg'],
    돼지고기: ['🥓', 'protein'],
    닭고기: ['🍗', 'protein'],
    소고기: ['🥩', 'protein'],
    참치: ['🐟', 'protein'],
    밥: ['🍚', 'grain'],
    김치: ['🥬', 'etc'],
  };
  for (const [name, [emoji, shelf]] of Object.entries(cases))
    assert.deepEqual(ingredientInfo(name), { emoji, shelf }, name);
});

test('specific words win over the short words they contain', () => {
  assert.equal(ingredientInfo('파스타').shelf, 'grain');
  assert.equal(ingredientInfo('파프리카').emoji, '🫑');
  assert.equal(ingredientInfo('양배추').emoji, '🥬');
  assert.equal(ingredientInfo('고추장').shelf, 'etc');
  assert.equal(ingredientInfo('굴소스').shelf, 'etc');
  assert.equal(ingredientInfo('청양 고추').emoji, '🌶️');
});

test('unknown names still get a place, and shelves keep their order', () => {
  assert.deepEqual(ingredientInfo('뭔지모를재료'), { emoji: '🥫', shelf: 'etc' });
  const groups = groupByShelf(['김치', '달걀', '토마토', '돼지고기']);
  assert.deepEqual(
    groups.map((g) => g.id),
    ['veg', 'protein', 'dairy', 'etc'],
  );
  assert.deepEqual(
    groups[0].items.map((i) => i.name),
    ['토마토'],
  );
  assert.deepEqual(groupByShelf([]), []);
});
