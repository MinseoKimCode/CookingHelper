import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INGREDIENT_ALIASES, ingredientSet, sameIngredient } from '../mobile/ingredientNames.ts';
import { personalize } from '../mobile/recipeTools.ts';

test('the app compares ingredients with the same aliases as the server', () => {
  const server = JSON.parse(
    readFileSync(new URL('../src/main/resources/ingredient-names.json', import.meta.url), 'utf8'),
  ).aliases;
  assert.deepEqual(INGREDIENT_ALIASES, server);
});

test('계란 in the fridge covers a recipe that asks for 달걀', () => {
  assert.ok(sameIngredient('계란', '달걀'));
  assert.ok(ingredientSet(['계란 ', '쪽파']).has('대파'));
  assert.ok(!sameIngredient('달걀', '메추리알'));
  const recipe = {
    id: 'r',
    name: '달걀말이',
    ingredients: [
      { name: '달걀', amount: 3, unit: '개' },
      { name: '대파', amount: 0.5, unit: '대' },
      { name: '당근', amount: 0.3, unit: '개' },
    ],
    seasonings: [{ name: '소금', amount: 1, unit: '꼬집' }],
    missing: ['달걀', '대파', '당근'],
    missingSeasonings: [],
  };
  const mine = personalize(recipe, ['계란', '파'], ['소금']);
  assert.deepEqual(mine.missing, ['당근']);
  assert.deepEqual(
    mine.ingredients.map((i) => [i.name, i.owned]),
    [
      ['달걀', true],
      ['대파', true],
      ['당근', false],
    ],
  );
  assert.deepEqual(
    mine.seasonings.map((i) => i.name),
    ['소금'],
  );
});

test('spaces do not make a different ingredient', async () => {
  const { canonicalIngredient } = await import('../mobile/ingredientNames.ts');
  assert.equal(canonicalIngredient('닭 가슴살'), canonicalIngredient('닭가슴살'));
  assert.equal(canonicalIngredient(' 쇠고기 '), '소고기');
  assert.equal(canonicalIngredient('후춧가루'), '후추');
});

test('the same ingredient is not listed twice in the fridge or the shopping list', async () => {
  const { mergeIngredientNames } = await import('../mobile/types.ts');
  const { mergeShopping } = await import('../mobile/recipeTools.ts');
  assert.deepEqual(mergeIngredientNames(['계란', '양파'], ['달걀', '대파', '파']), [
    '계란',
    '양파',
    '대파',
  ]);
  const list = mergeShopping(
    [{ name: '계란', checked: true }],
    [{ name: '달걀', recipe: '달걀말이' }],
  );
  assert.equal(list.length, 1);
  assert.equal(list[0].name, '계란');
  assert.equal(list[0].checked, false);
  assert.equal(list[0].recipe, '달걀말이');
});
