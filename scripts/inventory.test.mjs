import test from 'node:test';
import assert from 'node:assert/strict';
import { deduct, restore } from '../mobile/inventory.ts';
const settings = {
  ingredients: ['달걀', '두부'],
  stock: [{ name: '달걀', quantity: 3, unit: '개', expires: '' }],
};
test('confirmed quantities deduct and restore, including depleted inventory', () => {
  for (const used of [2, 3]) {
    const next = deduct(settings, { 달걀: used });
    assert.equal(next.stock[0]?.quantity ?? 0, 3 - used);
    assert.equal(next.ingredients.includes('달걀'), used < 3);
    const restored = restore(next);
    assert.deepEqual(restored.stock, settings.stock);
    assert.deepEqual(new Set(restored.ingredients), new Set(settings.ingredients));
    assert.equal(restore(restored), restored);
  }
});
test('untracked ingredients and excessive quantities never change stock', () => {
  assert.equal(deduct(settings, { 두부: 2 }), settings);
  assert.equal(deduct(settings, { 달걀: 4 }), settings);
});

test('finishing a dish takes what it used out of the fridge without asking', async () => {
  const { takeUsed } = await import('../mobile/inventory.ts');
  const fridge = {
    ingredients: ['계란', '두부', '양파', '우유'],
    stock: [
      { name: '계란', quantity: 10, unit: '개', expires: '' },
      { name: '두부', quantity: 1, unit: '모', expires: '' },
      { name: '우유', quantity: 2, unit: '개', expires: '' },
    ],
  };
  const { settings, summary } = takeUsed(fridge, [
    { name: '달걀', amount: 2, unit: '개' }, // same ingredient as 계란: 10 → 8
    { name: '두부', amount: 1, unit: '모' }, // used up: leaves the fridge
    { name: '양파', amount: 1, unit: '개' }, // no quantity recorded: leaves the fridge
    { name: '우유', amount: 200, unit: 'ml' }, // other unit: amount unknown, kept as is
    { name: '소금', amount: 1, unit: '작은술' }, // not in the fridge
  ]);
  assert.deepEqual(settings.ingredients, ['계란', '우유']);
  assert.deepEqual(
    settings.stock.map((row) => `${row.name}${row.quantity}`),
    ['계란8', '우유2'],
  );
  assert.deepEqual(summary, ['계란 2개', '두부 1모', '양파']);
  assert.equal(takeUsed(fridge, [{ name: '소금', amount: 1, unit: 'g' }]).settings, fridge);
});
