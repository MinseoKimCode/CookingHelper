import test from 'node:test';
import assert from 'node:assert/strict';
import {
  recognitionCandidates,
  selectedIngredientNames,
  detectionFrame,
} from '../mobile/recognition.ts';

test('multiple boxes produce one ingredient with its best confidence', () => {
  const result = {
    detections: [
      { name: '당근', confidence: 0.7 },
      { name: '당근', confidence: 0.95 },
      { name: '브로콜리', confidence: 0.8 },
    ],
  };
  const candidates = recognitionCandidates(result);
  assert.equal(candidates.length, 2);
  assert.equal(candidates[0].confidence, 0.95);
  candidates[0].selected = false;
  candidates[1].name = '양파';
  assert.deepEqual(selectedIngredientNames(candidates, ['양파', '달걀']), ['양파', '달걀']);
  candidates[1].name = '  ';
  assert.deepEqual(selectedIngredientNames(candidates, []), []);
});

test('OpenAI fallback names without boxes become selectable candidates without a score', () => {
  const candidates = recognitionCandidates({
    detections: [],
    ingredients: ['달걀', '양파', '달걀'],
  });
  assert.deepEqual(
    candidates.map((item) => [item.name, item.selected, item.confidence]),
    [
      ['달걀', true, null],
      ['양파', true, null],
    ],
  );
  assert.deepEqual(selectedIngredientNames(candidates, []), ['달걀', '양파']);
  assert.deepEqual(recognitionCandidates({ detections: [], ingredients: [] }), []);
});

test('normalized boxes track the image in portrait and landscape without cropping', () => {
  const frame = detectionFrame([0.1, 0.2, 0.5, 0.8]);
  assert.equal(frame.left, '10%');
  assert.equal(frame.top, '20%');
  assert.equal(frame.width, '40%');
  assert.ok(Math.abs(parseFloat(frame.height) - 60) < 0.0001);
  for (const [width, height] of [
    [320, 480],
    [480, 320],
  ]) {
    assert.equal((parseFloat(frame.left) / 100) * width, 0.1 * width);
    assert.equal((parseFloat(frame.top) / 100) * height, 0.2 * height);
  }
});
