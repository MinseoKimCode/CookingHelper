import test from 'node:test';
import assert from 'node:assert/strict';
import { mealOf, objectParticle, pickLine, pickMenu } from '../mobile/menuPick.ts';

const recipes = [
  { id: 'a', name: '김치볶음밥', time: 15, missing: 0 },
  { id: 'b', name: '토마토 파스타', time: 25, missing: 2 },
  { id: 'c', name: '갈비찜', time: 90, missing: 6 },
];

test('meals follow the hour of the day', () => {
  assert.equal(mealOf(7), '아침');
  assert.equal(mealOf(12), '점심');
  assert.equal(mealOf(19), '저녁');
  assert.equal(mealOf(23), '야식');
});

test('a ready-to-cook, quick dish is the most likely pick', () => {
  const counts = { a: 0, b: 0, c: 0 };
  let seed = 1;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 2000; i++) counts[pickMenu(recipes, '아침', [], random).id]++;
  assert.ok(counts.a > counts.b && counts.b > counts.c, JSON.stringify(counts));
});

test('recent picks are skipped until nothing else is left', () => {
  assert.equal(pickMenu(recipes, '점심', ['a', 'b'], () => 0).id, 'c');
  assert.ok(pickMenu(recipes, '점심', ['a', 'b', 'c'], () => 0));
  assert.equal(pickMenu([], '점심'), null);
});

test('the speech bubble names the dish with correct particles and stock', () => {
  assert.equal(objectParticle('김치볶음밥'), '을');
  assert.equal(objectParticle('파스타'), '를');
  assert.equal(pickLine(recipes[0], '점심', 0).title, '오늘 점심은 김치볶음밥 어때요?');
  assert.equal(pickLine(recipes[0], '점심', 2).title, '제 픽은 김치볶음밥이에요!');
  assert.equal(pickLine(recipes[1], '저녁', 2).title, '제 픽은 토마토 파스타예요!');
  assert.match(pickLine(recipes[0], '점심', 0).message, /바로 만들 수 있어요/);
  assert.match(pickLine(recipes[1], '점심', 0).message, /재료 2개만 더 있으면 돼요/);
  assert.match(pickLine(recipes[2], '저녁', 0).message, /재료 6개가 더 필요해요/);
  assert.equal(pickLine(recipes[0], '점심', 0).mood, 'happy');
});
