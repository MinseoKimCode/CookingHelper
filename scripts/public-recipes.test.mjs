import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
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
      const source = imported.find((row) => row.name === recipe.name);
      assert.deepEqual(recipe.nutritionInfo, source.nutritionInfo);
      assert.equal(recipe.nutritionCalculation.version, 1);
      if (recipe.nutritionCalculation.status === 'partial') {
        assert.equal(recipe.nutrition, undefined);
        assert.equal(recipe.calories, undefined);
      }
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

test('existing public recipes receive nutrition corrections without losing reviews', async () => {
  const source = imported.find((recipe) => recipe.nutritionInfo.status === 'withheld');
  const bytes = createHash('md5')
    .update('starter:' + source.name)
    .digest();
  bytes[6] = (bytes[6] & 15) | 48;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.toString('hex');
  const id =
    'ai-' +
    [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join(
      '-',
    );
  const storage = await mkdtemp(join(tmpdir(), 'hankki-nutrition-refresh-'));
  let server;
  try {
    await mkdir(join(storage, 'stats'));
    await writeFile(
      join(storage, 'stats', id + '.json'),
      JSON.stringify({
        recipe: {
          ...source,
          id,
          source: 'public',
          servings: 2,
          calories: 999,
          nutrition: { carbs: 1, protein: 1, fat: 1, sodium: 1 },
        },
        createdAt: '2026-01-01T00:00:00Z',
        views: [],
        reviews: [{ rating: 5 }],
        reports: [],
      }),
    );
    server = await startTestServer(storage, ['--STARTER_RECIPES=true', '--PUBLIC_RECIPES=true']);
    const result = await (
      await fetch(server.base + '/api/recipes?q=' + encodeURIComponent(source.name))
    ).json();
    const found = result.recipes.find((row) => row.recipe.id === id);
    assert.ok(found);
    assert.equal(found.recipe.calories, undefined);
    assert.equal(found.recipe.nutrition, undefined);
    assert.equal(found.recipe.nutritionInfo.status, 'withheld');
    assert.equal(found.reviewCount, 1);
    assert.equal(found.rating, 5);
  } finally {
    await server?.stop();
    await rm(storage, { recursive: true, force: true });
  }
});
