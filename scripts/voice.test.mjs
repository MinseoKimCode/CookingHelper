import test from 'node:test';
import assert from 'node:assert/strict';
import { stepSpeech } from '../mobile/voice.ts';

const step = { title: ' 양파 볶기 ', text: '양파를 볶아요.', minutes: 5, heat: '중불' };

test('a cooking step is read with its position, instruction, time and heat', () => {
  assert.equal(stepSpeech(step, 0, 3), '3단계 중 1단계, 양파 볶기. 양파를 볶아요. 약 5분, 중불.');
});

test('an AI-rewritten instruction replaces the original, and passive or last steps say so', () => {
  const spoken = stepSpeech({ ...step, passive: true }, 2, 3, '약불로 천천히 볶아요.');
  assert.ok(spoken.includes('약불로 천천히 볶아요.'));
  assert.ok(!spoken.includes('양파를 볶아요.'));
  assert.ok(spoken.includes('자리를 비워도 괜찮아요'));
  assert.ok(spoken.endsWith('마지막 단계예요.'));
});

test('steps without time or heat skip that sentence', () => {
  assert.equal(
    stepSpeech({ ...step, minutes: 0, heat: '' }, 1, 3),
    '3단계 중 2단계, 양파 볶기. 양파를 볶아요.',
  );
});
