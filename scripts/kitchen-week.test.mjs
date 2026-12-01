import test from 'node:test';
import assert from 'node:assert/strict';
import { recentDays } from '../mobile/recipeTools.ts';

const log = (date) => ({
  id: date,
  recipeId: 'r',
  name: '김치볶음밥',
  date,
  servings: 1,
  rating: 0,
  memo: '',
});

test('the week strip ends today and counts dishes per day', () => {
  // 2026-11-29 is a Sunday.
  const days = recentDays(
    [log('2026-11-29'), log('2026-11-29'), log('2026-11-25'), log('2026-11-01')],
    '2026-11-29',
  );
  assert.equal(days.length, 7);
  assert.deepEqual(
    days.map((d) => d.weekday),
    ['월', '화', '수', '목', '금', '토', '일'],
  );
  assert.equal(days[0].date, '2026-11-23');
  assert.equal(days[6].date, '2026-11-29');
  assert.equal(days[6].today, true);
  assert.equal(days[6].count, 2);
  assert.equal(days[2].count, 1);
  assert.equal(
    days.reduce((sum, d) => sum + d.count, 0),
    3,
    'older logs are left out',
  );
});

test('the strip crosses month boundaries', () => {
  const days = recentDays([], '2026-12-02');
  assert.deepEqual(
    days.map((d) => d.day),
    [26, 27, 28, 29, 30, 1, 2],
  );
});

test('only the newest cooking logs keep their dish photo', async () => {
  const { keepPhotos, LOG_PHOTOS } = await import('../mobile/recipeTools.ts');
  const logs = Array.from({ length: LOG_PHOTOS + 3 }, (_, index) => ({
    ...log('2026-12-01'),
    id: String(index),
    photo: 'data:image/jpeg;base64,AAAA',
  }));
  logs.splice(1, 0, { ...log('2026-12-01'), id: 'plain' });
  const kept = keepPhotos(logs);
  assert.equal(kept.filter((entry) => entry.photo).length, LOG_PHOTOS);
  assert.ok(kept[0].photo, 'the newest log keeps its photo');
  assert.equal(kept.at(-1).photo, undefined);
  assert.equal(kept.length, logs.length);
});

test('shiftDate moves across month and year ends', async () => {
  const { shiftDate } = await import('../mobile/recipeTools.ts');
  assert.equal(shiftDate('2026-12-01', -1), '2026-11-30');
  assert.equal(shiftDate('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftDate('2024-03-01', -1), '2024-02-29');
});
