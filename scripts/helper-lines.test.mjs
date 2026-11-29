import test from 'node:test';
import assert from 'node:assert/strict';
import {
  elapsedLabel,
  LINE_INTERVAL,
  recommendLines,
  talkDuration,
  waitingLine,
} from '../mobile/helperLines.ts';

test('the waiting monster narrates each step once, in order', () => {
  recommendLines.forEach((line, index) =>
    assert.equal(waitingLine(index * LINE_INTERVAL + 10), line),
  );
  assert.equal(waitingLine(-500), recommendLines[0]);
});

test('a long wait keeps rotating the last lines instead of freezing or restarting', () => {
  const end = recommendLines.length * LINE_INTERVAL;
  const tail = recommendLines.slice(-3);
  const seen = [0, 1, 2, 3, 4, 5].map((i) => waitingLine(end + i * LINE_INTERVAL + 1));
  assert.deepEqual(seen, [...tail, ...tail]);
  assert.ok(!seen.includes(recommendLines[0]));
});

test('every waiting line uses a working mood so the monster visibly does something', () => {
  for (const line of recommendLines)
    assert.ok(['scanning', 'thinking', 'cooking'].includes(line.mood), line.text);
});

test('elapsed time and talk duration read naturally and stay bounded', () => {
  assert.equal(elapsedLabel(0), '0초째');
  assert.equal(elapsedLabel(12_400), '12초째');
  assert.equal(elapsedLabel(65_000), '1분 5초째');
  assert.ok(talkDuration('안녕') >= 900);
  assert.equal(talkDuration('가'.repeat(500)), 3200);
});
