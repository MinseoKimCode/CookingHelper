import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startTestServer } from './test-server.mjs';

const imported = JSON.parse(await readFile('src/main/resources/public-recipes.json', 'utf8'));

test('식약처 recipes join the catalog with their photo, source and allergens from ingredients', async () => {
  assert.ok(imported.length > 0, 'run scripts/import-cookrcp.mjs first');
  const storage = await mkdtemp(join(tmpdir(), 'hankki-public-'));
  let server;
  try {
    server = await startTestServer(storage, ['--STARTER_RECIPES=true', '--PUBLIC_RECIPES=true']);
    const all = [];
    for (let page = 0; ; page++) {
      const body = await (await fetch(`${server.base}/api/recipes?size=40&page=${page}`)).json();
      all.push(...body.recipes.map((row) => row.recipe));
      if (!body.hasMore) break;
    }
    const publicRecipes = all.filter((recipe) => recipe.source === 'public');
    assert.ok(publicRecipes.length > 0);
    for (const recipe of publicRecipes) {
      assert.match(recipe.id, /^ai-[0-9a-f-]{36}$/);
      assert.equal(recipe.servings, 2);
      if (recipe.photo) assert.match(recipe.photo.url, /^https:\/\//);
      const names = recipe.ingredients.map((item) => item.name);
      // Allergens are filled in by the server even though the import leaves them empty.
      if (names.some((name) => name.includes('새우')))
        assert.ok(recipe.allergens.includes('새우'), recipe.name);
      if (names.some((name) => ['달걀', '계란'].includes(name)))
        assert.ok(recipe.allergens.includes('난류'), recipe.name);
    }
    // They are searchable like any catalog recipe.
    const first = publicRecipes[0];
    const found = await (
      await fetch(`${server.base}/api/recipes?q=${encodeURIComponent(first.name)}`)
    ).json();
    assert.ok(found.recipes.some((row) => row.recipe.id === first.id));
  } finally {
    await server?.stop();
    await rm(storage, { recursive: true, force: true });
  }
});
