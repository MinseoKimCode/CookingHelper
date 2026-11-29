import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startTestServer } from './test-server.mjs';

test('pantry matching searches public recipes without AI and preserves servings, constraints and paging', async () => {
  const recipes = JSON.parse(await readFile('src/main/resources/public-recipes.json', 'utf8'));
  const target = [...recipes].sort((a, b) => b.ingredients.length - a.ingredients.length)[0];
  const storage = await mkdtemp(join(tmpdir(), 'hankki-stored-'));
  let server;
  try {
    server = await startTestServer(storage, ['--STARTER_RECIPES=true', '--PUBLIC_RECIPES=true']);
    const settings = {
      mode: 'stored',
      ingredients: target.ingredients.map((item) => item.name),
      pantry: [],
      excluded: [],
      level: 2,
      servings: 4,
      resultCount: 12,
      maxExtraIngredients: 0,
      cuisine: 'all',
      diet: 'none',
      filter: 'all',
    };
    async function search(change = {}) {
      const response = await fetch(server.base + '/api/recipes/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...settings, ...change }),
      });
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal(result.mode, 'stored');
      return result;
    }
    const first = await search();
    // The catalog route cannot be turned into an unmetered AI-generation endpoint.
    assert.equal((await search({ mode: 'ai' })).mode, 'stored');
    assert.ok(first.recipes.length > 0);
    const found = first.recipes.find((recipe) => recipe.name === target.name);
    assert.ok(found, target.name);
    assert.equal(found.source, 'public');
    assert.equal(found.servings, 4);
    assert.equal(found.ingredients[0].amount, target.ingredients[0].amount * 2);
    assert.deepEqual(found.photo, target.photo);
    assert.ok(first.recipes.every((recipe) => recipe.missing.length === 0 && recipe.matched > 0));
    const next = await search({
      more: true,
      recentMenus: first.recipes.map((recipe) => recipe.name),
    });
    const ids = new Set(first.recipes.map((recipe) => recipe.id));
    assert.ok(next.recipes.every((recipe) => !ids.has(recipe.id)));
    const excluded = await search({ excluded: settings.ingredients });
    assert.deepEqual(excluded.recipes, []);
    const vegan = await search({ diet: 'vegan', maxExtraIngredients: 10 });
    assert.ok(vegan.recipes.every((recipe) => recipe.diet.includes('비건')));
    const priority = target.ingredients[0].name;
    const prioritized = await search({ priorityIngredient: priority });
    assert.ok(prioritized.recipes.length > 0);
    for (const recipe of prioritized.recipes) {
      assert.ok(
        [...recipe.ingredients, ...recipe.seasonings].some((item) => item.name === priority),
      );
    }
  } finally {
    await server?.stop();
    await rm(storage, { recursive: true, force: true });
  }
});
