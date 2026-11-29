import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startTestServer } from './test-server.mjs';

const starters = JSON.parse(await readFile('src/main/resources/starter-recipes.json', 'utf8'));
const schema = JSON.parse(await readFile('src/main/resources/recipe-schema.json', 'utf8'));
const item = schema.properties.recipes.items;
const techniques = new Set(['basic', 'heat_control', 'timing', 'precision', 'coordination']);
const methods = new Set([
  '볶음',
  '구이',
  '조림',
  '찜',
  '국물',
  '무침',
  '부침',
  '튀김',
  '밥',
  '면',
  '제빵',
  '기타',
]);

test('starter recipes follow the AI recipe schema and add up', () => {
  assert.ok(starters.length >= 20);
  assert.equal(new Set(starters.map((r) => r.name)).size, starters.length, 'unique names');
  for (const r of starters) {
    const where = r.name;
    for (const key of item.required) assert.ok(key in r, `${where}: missing ${key}`);
    assert.ok(item.properties.cuisine.enum.includes(r.cuisine), `${where}: cuisine`);
    assert.ok(methods.has(r.method), `${where}: method`);
    assert.ok([0, 1, 2].includes(r.level), `${where}: level`);
    for (const d of r.diet)
      assert.ok(item.properties.diet.items.enum.includes(d), `${where}: ${d}`);
    for (const a of r.allergens)
      assert.ok(item.properties.allergens.items.enum.includes(a), `${where}: ${a}`);
    assert.ok(r.ingredients.length >= 1 && r.ingredients.length <= 20, `${where}: ingredients`);
    for (const i of r.ingredients)
      assert.ok(i.name && i.amount > 0 && i.unit, `${where}: ${i.name}`);
    assert.ok(r.steps.length >= 2 && r.steps.length <= 12, `${where}: steps`);
    for (const s of r.steps) {
      assert.ok(Number.isInteger(s.minutes) && s.minutes >= 1, `${where}: ${s.title} minutes`);
      assert.ok(techniques.has(s.technique), `${where}: ${s.title} technique`);
      assert.equal(typeof s.passive, 'boolean', `${where}: ${s.title} passive`);
    }
    assert.equal(
      r.steps.reduce((sum, s) => sum + s.minutes, 0),
      r.time,
      `${where}: time is the sum of step minutes`,
    );
    const { carbs, protein, fat } = r.nutrition;
    const fromMacros = carbs * 4 + protein * 4 + fat * 9;
    assert.ok(
      Math.abs(fromMacros - r.calories) / r.calories < 0.1,
      `${where}: ${r.calories}kcal vs ${fromMacros}kcal from macros`,
    );
    assert.ok(r.emoji && /^#[0-9A-F]{6}$/i.test(r.color), `${where}: emoji and color`);
  }
});

test('an empty server gets every starter recipe once, and restarts add no duplicates', async () => {
  const storage = await mkdtemp(join(tmpdir(), 'hankki-starters-'));
  const browse = async (base) => {
    const all = [];
    for (let page = 0; ; page++) {
      const body = await (await fetch(`${base}/api/recipes?size=40&page=${page}`)).json();
      all.push(...body.recipes);
      if (!body.hasMore) return { total: body.total, recipes: all };
    }
  };
  try {
    for (let run = 0; run < 2; run++) {
      const server = await startTestServer(storage, ['--STARTER_RECIPES=true']);
      try {
        const { total, recipes } = await browse(server.base);
        assert.equal(total, starters.length);
        assert.deepEqual(
          recipes.map((r) => r.recipe.name).sort(),
          starters.map((r) => r.name).sort(),
        );
        for (const { recipe } of recipes) {
          assert.match(recipe.id, /^ai-[0-9a-f-]{36}$/);
          assert.equal(recipe.source, 'starter');
          assert.equal(recipe.servings, 2);
          assert.deepEqual(
            recipe.missing,
            recipe.ingredients.map((i) => i.name),
          );
        }
        const korean = await (
          await fetch(`${server.base}/api/recipes?cuisine=korean&q=김치`)
        ).json();
        assert.ok(korean.recipes.some((r) => r.recipe.name === '김치찌개'));
      } finally {
        await server.stop();
      }
    }
  } finally {
    await rm(storage, { recursive: true, force: true });
  }
});

test('with an OpenAI key, starters get one high-quality photo each, made once in the background', async () => {
  const storage = await mkdtemp(join(tmpdir(), 'hankki-starter-photos-'));
  // 1x1 white JPEG stands in for the generated image.
  const jpeg =
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
  const requests = [];
  const provider = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      requests.push({ path: req.url, body: JSON.parse(body) });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ data: [{ b64_json: jpeg }] }));
    });
  });
  await new Promise((ok) => provider.listen(0, '127.0.0.1', ok));
  const ai = [
    '--OPENAI_API_KEY=test-key',
    `--OPENAI_BASE_URL=http://127.0.0.1:${provider.address().port}/v1`,
  ];
  const waitFor = async (count) => {
    for (let i = 0; i < 100 && requests.length < count; i++)
      await new Promise((ok) => setTimeout(ok, 100));
  };
  try {
    // First run without a key: recipes are added with emoji only.
    let server = await startTestServer(storage, ['--STARTER_RECIPES=true']);
    let body = await (await fetch(`${server.base}/api/recipes?size=40`)).json();
    assert.ok(body.recipes.every((r) => !r.recipe.photo));
    await server.stop();

    // With a key, the saved starters gain photos and all are generated in high quality.
    server = await startTestServer(storage, ['--STARTER_RECIPES=true', ...ai]);
    try {
      await waitFor(starters.length);
      assert.equal(requests.length, starters.length);
      for (const { path, body: request } of requests) {
        assert.equal(path, '/v1/images/generations');
        assert.equal(request.quality, 'high');
        assert.match(request.prompt, /요리 잡지/);
      }
      body = await (await fetch(`${server.base}/api/recipes?size=40`)).json();
      assert.ok(body.recipes.every((r) => r.recipe.photo?.url.startsWith('/api/recipe-photos/')));
      const photo = await fetch(`${server.base}${body.recipes[0].recipe.photo.url}`);
      assert.equal(photo.status, 200);
      assert.equal(photo.headers.get('content-type'), 'image/jpeg');
    } finally {
      await server.stop();
    }

    // A restart reuses the saved photos instead of paying for new ones.
    server = await startTestServer(storage, ['--STARTER_RECIPES=true', ...ai]);
    await new Promise((ok) => setTimeout(ok, 1000));
    await server.stop();
    assert.equal(requests.length, starters.length);
  } finally {
    provider.close();
    await rm(storage, { recursive: true, force: true });
  }
});
