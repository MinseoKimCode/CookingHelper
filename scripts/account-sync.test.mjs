import test from 'node:test';
import assert from 'node:assert/strict';
import {
  authMessage,
  cloudChanges,
  cloudId,
  emptySnapshot,
  hasChanges,
  mergeAccountData,
  snapshot,
} from '../mobile/account.ts';

const settings = (ingredients) => ({
  ingredients,
  pantry: ['소금'],
  excluded: [],
  level: 0,
  servings: 2,
  cuisine: 'all',
  maxExtraIngredients: 2,
  resultCount: 6,
  diet: 'none',
});
const recipe = (id, name = id) => ({ id, name, ingredients: [], steps: [] });
const log = (id, date) => ({
  id,
  recipeId: 'r',
  name: '김치볶음밥',
  date,
  servings: 1,
  rating: 5,
  memo: '',
});
const data = (over = {}) => ({
  settings: settings(['달걀']),
  saved: [],
  logs: [],
  nickname: '',
  ...over,
});

test('a new account takes everything already on the device', () => {
  const local = data({ saved: [recipe('a')], logs: [log('1', '2026-11-30')], nickname: '민서' });
  assert.deepEqual(mergeAccountData(local, null), local);
});

test('signing in keeps the account fridge and joins saved recipes and logs by id', () => {
  const local = data({
    settings: settings(['두부']),
    saved: [recipe('device'), recipe('both', 'device copy')],
    logs: [log('L1', '2026-11-29'), log('L3', '2026-11-30')],
  });
  const remote = data({
    settings: settings(['달걀', '양파']),
    saved: [recipe('both', 'account copy'), recipe('account')],
    logs: [log('L1', '2026-11-29'), log('L2', '2026-11-28')],
    nickname: '계정',
  });
  const merged = mergeAccountData(local, remote);
  assert.deepEqual(merged.settings.ingredients, ['달걀', '양파']);
  assert.equal(merged.nickname, '계정');
  assert.deepEqual(
    merged.saved.map((r) => [r.id, r.name]),
    [
      ['both', 'account copy'],
      ['account', 'account'],
      ['device', 'device'],
    ],
  );
  assert.deepEqual(
    merged.logs.map((l) => l.id),
    ['L3', 'L1', 'L2'],
  );
});

test('only changed documents are sent after the first sync', () => {
  const first = data({ saved: [recipe('a'), recipe('b')], logs: [log('1', '2026-11-30')] });
  const base = snapshot(first);
  assert.equal(hasChanges(cloudChanges(base, first)), false);

  // Same content with a different key order is not a change.
  const reordered = {
    ...first,
    settings: Object.fromEntries(Object.entries(first.settings).reverse()),
  };
  assert.equal(hasChanges(cloudChanges(base, reordered)), false);

  const next = data({
    settings: settings(['달걀', '대파']),
    saved: [recipe('c'), recipe('a')],
    logs: [],
  });
  const changes = cloudChanges(base, next);
  assert.equal(changes.profile, true);
  assert.deepEqual(
    changes.saved.map((s) => [s.recipe.id, s.position, s.created]),
    [['c', 0, true]],
  );
  assert.deepEqual(changes.removedSaved, ['b']);
  assert.deepEqual(changes.logs, []);
  assert.deepEqual(changes.removedLogs, ['1']);
});

test('the first upload sends every document', () => {
  const all = data({ saved: [recipe('a')], logs: [log('1', '2026-11-30')] });
  const changes = cloudChanges(emptySnapshot(), all);
  assert.equal(changes.profile, true);
  assert.equal(changes.saved.length, 1);
  assert.equal(changes.logs.length, 1);
});

test('recipe ids become valid Firestore document ids', () => {
  assert.equal(cloudId('public/123'), 'public%2F123');
  assert.equal(cloudId('..'), '%2E%2E');
  assert.equal(cloudId('ai-김치'), encodeURIComponent('ai-김치'));
});

test('auth errors are shown in Korean', () => {
  assert.match(authMessage('auth/email-already-in-use'), /이미 가입된/);
  assert.match(authMessage('auth/invalid-credential'), /맞지 않아요/);
  assert.match(authMessage('something/else'), /문제가 생겼어요/);
});
