import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calorieSplit,
  DAILY,
  dailyShare,
  nutritionTip,
  objectParticle,
  subjectParticle,
} from '../mobile/nutrition.ts';

const base = { carbs: 40, protein: 20, fat: 10, sodium: 600 };

test('each nutrient is shown against the Korean daily reference', () => {
  assert.deepEqual(DAILY, { carbs: 324, protein: 55, fat: 54, sodium: 2000 });
  assert.deepEqual(dailyShare(base), { carbs: 12, protein: 36, fat: 19, sodium: 30 });
});

test('the calorie split uses 4/4/9 kcal per gram and always adds up to 100', () => {
  // 160 + 80 + 90 = 330 kcal
  assert.deepEqual(calorieSplit(base), { carbs: 48, protein: 24, fat: 28 });
  for (const n of [
    base,
    { carbs: 1, protein: 1, fat: 1, sodium: 0 },
    { carbs: 33, protein: 7, fat: 13, sodium: 0 },
  ]) {
    const split = calorieSplit(n);
    assert.equal(split.carbs + split.protein + split.fat, 100);
  }
  assert.deepEqual(calorieSplit({ carbs: 0, protein: 0, fat: 0, sodium: 0 }), {
    carbs: 0,
    protein: 0,
    fat: 0,
  });
});

test('the monster points out salt first and names where it comes from', () => {
  const salty = nutritionTip({ ...base, sodium: 1100, sodiumSource: '간장' });
  assert.equal(salty.mood, 'puzzled');
  assert.match(salty.title, /55%/);
  assert.match(salty.message, /간장을 조금 덜/);
  assert.match(nutritionTip({ ...base, sodium: 900 }).message, /국물/);
});

test('then high protein, then a fat- or carb-heavy dish, otherwise a balanced one', () => {
  assert.equal(nutritionTip({ ...base, protein: 30 }).mood, 'happy');
  assert.match(nutritionTip({ ...base, protein: 30 }).title, /단백질/);
  assert.match(nutritionTip({ carbs: 10, protein: 5, fat: 20, sodium: 100 }).title, /기름진/);
  assert.match(nutritionTip({ carbs: 90, protein: 5, fat: 5, sodium: 100 }).title, /탄수화물/);
  assert.match(nutritionTip({ carbs: 50, protein: 15, fat: 15, sodium: 400 }).title, /고르게/);
});

test('Korean particles follow the last syllable', () => {
  assert.equal(objectParticle('간장'), '을');
  assert.equal(objectParticle('소스'), '를');
  assert.equal(subjectParticle('표고버섯'), '이');
  assert.equal(subjectParticle('두부'), '가');
  assert.equal(subjectParticle('MSG'), '이(가)');
});
