import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { recoverLocalData } from '../mobile/backup.ts';
import { communityReceipt } from '../mobile/communityReceipt.ts';
import { migrateShopping } from '../mobile/recipeTools.ts';

function storageWith(raw) {
  const values = new Map([['hankki.mobile.v1', raw]]);
  const module = { exports: {} };
  const js = ts.transpileModule(readFileSync('mobile/services/storage.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(js, {
    module,
    exports: module.exports,
    Uint8Array,
    require: (name) =>
      name.includes('async-storage')
        ? {
            getItem: async (key) => values.get(key) ?? null,
            setItem: async (key, value) => {
              values.set(key, value);
            },
          }
        : name === 'expo-crypto'
          ? { getRandomValues: (bytes) => bytes.fill(1) }
          : name.includes('recipeTools')
            ? { migrateShopping }
            : { recoverLocalData },
  });
  return { load: module.exports.loadStorage, values };
}
test('valid JSON with malformed fields recovers defaults and preserves valid records', async () => {
  const log = {
    id: 'log',
    recipeId: 'r',
    name: 'Soup',
    date: '2026-11-26',
    servings: 2,
    rating: 5,
    memo: '',
  };
  const raw = JSON.stringify({
    settings: { ingredients: null, pantry: ['Salt'], excluded: 4, servings: -1, stock: 'bad' },
    nickname: 4,
    viewer: {},
    saved: [null],
    logs: [log, null],
  });
  const storage = storageWith(raw),
    data = JSON.parse(JSON.stringify(await storage.load()));
  assert.equal(data.settings.ingredients.length, 0);
  assert.deepEqual(data.settings.pantry, ['Salt']);
  assert.equal(data.settings.servings, 2);
  assert.equal(data.saved.length, 0);
  assert.deepEqual(data.logs, [log]);
  assert.equal(data.nickname, '');
  assert.match(data.viewer, /^[0-9a-f-]{36}$/);
  assert.equal(storage.values.get('hankki.mobile.v1.corrupt'), raw);
});
test('ownership receipt stays valid when a React state updater executes later', () => {
  const response = { id: 'post', ownerToken: 'a'.repeat(64), ownedCommentId: 'comment' };
  const { post, grant } = communityReceipt(response);
  const queued = (current) => ({ ...current, [grant.id]: grant.token });
  assert.equal(post.ownerToken, undefined);
  assert.equal(post.ownedCommentId, undefined);
  assert.deepEqual(queued({}), { comment: 'a'.repeat(64) });
  assert.equal(response.ownerToken, 'a'.repeat(64));
});
test('healthy data without a shopping list is not copied to the corrupt key on every start', async () => {
  const settings = {
    ingredients: ['달걀'],
    pantry: [],
    excluded: [],
    level: 0,
    servings: 2,
    cuisine: 'all',
    maxExtraIngredients: 2,
    resultCount: 6,
    diet: 'none',
  };
  for (const stored of [settings, { shopping: [], ...settings }]) {
    const { load, values } = storageWith(
      JSON.stringify({
        saved: [],
        settings: stored,
        viewer: '01010101-0101-4101-8101-010101010101',
        nickname: '',
        logs: [],
      }),
    );
    const data = await load();
    assert.equal(JSON.stringify(data.settings.ingredients), '["달걀"]');
    assert.equal(values.has('hankki.mobile.v1.corrupt'), false);
  }
});
test('an existing empty pantry gets the basic seasonings once, and a cleared pantry stays empty', async () => {
  const settings = {
    ingredients: ['감자'],
    pantry: [],
    excluded: [],
    level: 0,
    servings: 2,
    cuisine: 'all',
    maxExtraIngredients: 2,
    resultCount: 6,
    diet: 'none',
  };
  const stored = (pantry) =>
    JSON.stringify({
      saved: [],
      settings: { ...settings, pantry },
      viewer: '01010101-0101-4101-8101-010101010101',
      nickname: '',
      logs: [],
    });
  const { load, values } = storageWith(stored([]));
  const first = await load();
  assert.ok(first.settings.pantry.includes('소금'));
  assert.ok(first.settings.pantry.includes('식용유'));
  assert.equal(values.has('hankki.mobile.v1.corrupt'), false);
  // The user later removed every seasoning: that choice survives the next start.
  values.set('hankki.mobile.v1', stored([]));
  assert.deepEqual([...(await load()).settings.pantry], []);
  // Someone who already listed their own seasonings keeps exactly those.
  const own = storageWith(stored(['고추장']));
  assert.deepEqual([...(await own.load()).settings.pantry], ['고추장']);
});

test('logs the app can save survive loading: 12 servings and a full-size dish photo', async () => {
  // The recipe screen allows up to 12 servings and a 150KB photo (~205,000 base64 characters);
  // a log outside the load limits used to vanish on the next start.
  const photo = 'data:image/jpeg;base64,' + 'A'.repeat(204800);
  const logs = [
    {
      id: 'big',
      recipeId: 'r',
      name: '연어덮밥',
      date: '2026-12-01',
      servings: 12,
      rating: 4,
      memo: '',
    },
    {
      id: 'pic',
      recipeId: 'r',
      name: '연어',
      date: '2026-12-01',
      servings: 2,
      rating: 5,
      memo: '',
      photo,
    },
  ];
  const { load } = storageWith(JSON.stringify({ logs, saved: [] }));
  const loaded = await load();
  assert.equal(loaded.logs.map((log) => log.id).join(','), 'big,pic');
});
