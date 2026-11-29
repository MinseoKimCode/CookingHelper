import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startTestServer } from './test-server.mjs';

test('official food composition scales carrot 20g, servings and units; unknowns never become zero totals', async () => {
  const db = JSON.parse(await readFile('src/main/resources/food-composition.json', 'utf8'));
  const carrot = db.foods.find((food) => food.name === '당근, 뿌리, 생것');
  const storage = await mkdtemp(join(tmpdir(), 'hankki-composition-'));
  let server;
  try {
    server = await startTestServer(storage, ['--STARTER_RECIPES=true', '--PUBLIC_RECIPES=true']);
    async function calculate(ingredients, servings = 1) {
      const response = await fetch(server.base + '/api/recipes/nutrition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: '영양 계산 시험',
          ingredients,
          seasonings: [],
          servings,
          calories: 9999,
          nutrition: { carbs: 999, protein: 999, fat: 999, sodium: 999 },
          diet: ['저칼로리', '고단백'],
        }),
      });
      assert.equal(response.status, 200);
      return response.json();
    }
    const result = await calculate([{ name: '당근', amount: 20, unit: 'g' }]);
    assert.equal(result.nutritionCalculation.status, 'complete');
    assert.equal(result.nutritionCalculation.ingredients[0].foodCode, carrot.code);
    assert.equal(result.calories, Math.round(carrot.calories * 0.2 * 10) / 10);
    assert.equal(result.nutrition.protein, Math.round(carrot.protein * 0.2 * 100) / 100);
    assert.equal(
      (await calculate([{ name: '당근', amount: 0.02, unit: 'kg' }])).calories,
      result.calories,
    );
    assert.equal(
      (await calculate([{ name: '당근', amount: 40, unit: 'g' }], 2)).calories,
      result.calories,
    );
    const partial = await calculate([
      { name: '당근', amount: 20, unit: 'g' },
      { name: '비밀 소스', amount: 10, unit: 'g' },
    ]);
    assert.equal(partial.calories, undefined);
    assert.equal(partial.nutrition, undefined);
    assert.equal(partial.nutritionCalculation.status, 'partial');
    assert.equal(partial.nutritionCalculation.matched, 1);
    assert.equal(partial.nutritionCalculation.missing[0].name, '비밀 소스');
    assert.deepEqual(partial.diet, []);
    const unknownUnit = await calculate([{ name: '당근', amount: 1, unit: '덩어리' }]);
    assert.equal(unknownUnit.nutritionCalculation.status, 'partial');
    assert.equal(unknownUnit.calories, undefined);
    const measures = JSON.parse(await readFile('src/main/resources/food-measures.json', 'utf8'));
    const egg = await calculate([{ name: '달걀', amount: 1, unit: '개' }]);
    assert.equal(egg.nutritionCalculation.ingredients[0].grams, measures.measures['달걀|개'].grams);
    assert.equal(egg.nutritionCalculation.ingredients[0].weightEstimated, true);
    const lowSodium = await calculate([
      { name: '간장', nutritionName: '저염간장', amount: 20, unit: 'g' },
    ]);
    assert.equal(lowSodium.nutritionCalculation.status, 'partial');
    const cooked = await calculate([
      { name: '시금치', nutritionName: '데친 시금치', amount: 20, unit: 'g' },
    ]);
    assert.equal(cooked.nutritionCalculation.ingredients[0].foodName, '시금치, 데친것');
    const all = [];
    for (let page = 0; ; page++) {
      const body = await (await fetch(`${server.base}/api/recipes?size=40&page=${page}`)).json();
      all.push(...body.recipes.map((row) => row.recipe));
      if (!body.hasMore) break;
    }
    for (const recipe of all) {
      assert.equal(recipe.nutritionCalculation.version, 1, recipe.name);
      if (recipe.nutritionCalculation.status === 'partial') {
        assert.equal(recipe.nutrition, undefined, recipe.name);
        assert.equal(recipe.calories, undefined, recipe.name);
      }
    }
    for (const diet of ['lowcal', 'highprotein']) {
      const filtered = await (
        await fetch(`${server.base}/api/recipes?diet=${diet}&size=40`)
      ).json();
      assert.ok(
        filtered.recipes.every((row) => row.recipe.nutritionCalculation.status === 'complete'),
      );
      assert.ok(
        filtered.recipes.every((row) =>
          diet === 'lowcal' ? row.recipe.calories <= 500 : row.recipe.nutrition.protein >= 20,
        ),
      );
    }
    console.log(
      JSON.stringify({
        missing: Object.entries(
          all
            .flatMap((r) => r.nutritionCalculation.missing)
            .reduce((out, item) => {
              out[item.name] = (out[item.name] || 0) + 1;
              return out;
            }, {}),
        )
          .sort((a, b) => b[1] - a[1])
          .slice(0, 30),
        recipes: all.length,
        complete: all.filter((r) => r.nutritionCalculation.status === 'complete').length,
        partial: all.filter((r) => r.nutritionCalculation.status === 'partial').length,
        carrot20g: { calories: result.calories, ...result.nutrition },
      }),
    );
  } finally {
    await server?.stop();
    await rm(storage, { recursive: true, force: true });
  }
});
