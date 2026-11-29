import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startTestServer } from './test-server.mjs';

const starters = JSON.parse(await readFile('src/main/resources/starter-recipes.json', 'utf8'));
const names = (recipe) => recipe.ingredients.map((item) => item.name);

test('diet and allergy settings hide unsuitable recipes from the catalog and rankings', async () => {
  const storage = await mkdtemp(join(tmpdir(), 'hankki-diet-'));
  let server;
  try {
    server = await startTestServer(storage, ['--STARTER_RECIPES=true']);
    const browse = async (params) => {
      const response = await fetch(`${server.base}/api/recipes?size=40&${params}`);
      assert.equal(response.status, 200, params);
      return response.json();
    };
    const all = await browse('');
    assert.equal(all.total, starters.length);

    // Vegan: only recipes tagged 비건. Vegetarian also allows 채식.
    const vegan = await browse('diet=vegan');
    assert.equal(vegan.total, starters.filter((r) => r.diet.includes('비건')).length);
    assert.ok(vegan.total > 0);
    for (const row of vegan.recipes) assert.ok(row.recipe.diet.includes('비건'), row.recipe.name);
    const vegetarian = await browse('diet=vegetarian');
    assert.ok(vegetarian.total >= vegan.total);
    for (const row of vegetarian.recipes)
      assert.ok(
        row.recipe.diet.some((tag) => ['채식', '비건'].includes(tag)),
        row.recipe.name,
      );

    // An egg allergy (labelled 난류) also catches recipes that list 달걀 as an ingredient.
    const noEgg = await browse(`avoid=${encodeURIComponent('난류')}`);
    assert.ok(noEgg.total < all.total);
    for (const row of noEgg.recipes) {
      assert.ok(!row.recipe.allergens.includes('난류'), row.recipe.name);
      assert.ok(!names(row.recipe).includes('달걀'), row.recipe.name);
    }

    // 밀 widens to soy sauce and other wheat ingredients through the alias table.
    const noWheat = await browse(`avoid=${encodeURIComponent('밀')}`);
    for (const row of noWheat.recipes)
      assert.ok(!names(row.recipe).includes('간장'), row.recipe.name);

    // A plain disliked ingredient works too, and several combine.
    const withTomato = starters.filter((r) => names(r).includes('토마토')).length;
    assert.ok(withTomato > 0);
    const combined = await browse(`diet=vegetarian&avoid=${encodeURIComponent('토마토,새우')}`);
    for (const row of combined.recipes) {
      assert.ok(!names(row.recipe).includes('토마토') && !names(row.recipe).includes('새우'));
      assert.ok(row.recipe.diet.some((tag) => ['채식', '비건'].includes(tag)));
    }

    // Paging stays consistent with the filtered total.
    const seen = new Set();
    for (let page = 0; page * 3 < noEgg.total; page++) {
      const part = await browse(`avoid=${encodeURIComponent('난류')}&size=3&page=${page}`);
      assert.equal(part.total, noEgg.total);
      part.recipes.forEach((row) => seen.add(row.recipe.id));
    }
    assert.equal(seen.size, noEgg.total);

    // Rankings accept the same filter, and bad input is rejected.
    const rankings = await fetch(`${server.base}/api/rankings?period=all&diet=vegan`);
    assert.equal(rankings.status, 200);
    assert.equal((await fetch(`${server.base}/api/recipes?diet=keto`)).status, 400);
  } finally {
    await server?.stop();
    await rm(storage, { recursive: true, force: true });
  }
});
