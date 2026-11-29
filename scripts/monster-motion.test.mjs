import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cookingStepMood,
  moodDurations,
  moodPose,
  nextBlink,
  nextIdleBeat,
  popScale,
  steamWisp,
  thoughtDot,
} from '../mobile/monsterMotion.ts';

const moods = Object.keys(moodDurations);
const flatten = (pose) => [
  pose.bodyY,
  pose.bodyRot,
  pose.scaleX,
  pose.scaleY,
  pose.hatRot,
  pose.pupilX,
  pose.pupilY,
  pose.propX,
  pose.propY,
  pose.propRot,
  pose.accent,
  ...pose.hands.flatMap((hand) => [hand.x, hand.y, hand.rot]),
];

test('every mood loops seamlessly, so the animation never jumps at the wrap', () => {
  for (const mood of moods) {
    const start = flatten(moodPose(mood, 0));
    const end = flatten(moodPose(mood, 0.99999));
    start.forEach((value, index) =>
      assert.ok(Math.abs(value - end[index]) < 0.01, `${mood} field ${index} jumps`),
    );
  }
  // Accessories may reset their position only while fully transparent (invisible).
  for (let index = 0; index < 3; index++) {
    for (const fn of [thoughtDot, steamWisp]) {
      for (let i = 0; i < 2000; i++) {
        const a = fn(i / 2000, index);
        const b = fn((i + 1) / 2000, index);
        assert.ok(Math.abs(a.opacity - b.opacity) < 0.05, `${fn.name} ${index} flickers`);
        if (Math.min(a.opacity, b.opacity) > 0.05)
          assert.ok(Math.abs(a.y - b.y) < 1, `${fn.name} ${index} jumps while visible`);
      }
    }
  }
});

test('poses stay finite and small enough to keep the character on its canvas', () => {
  for (const mood of moods)
    for (let i = 0; i <= 100; i++) {
      const pose = moodPose(mood, i / 100);
      for (const value of flatten(pose)) assert.ok(Number.isFinite(value));
      assert.ok(Math.abs(pose.bodyY) <= 24 && Math.abs(pose.bodyRot) <= 10);
      assert.ok(pose.scaleX > 0.8 && pose.scaleX < 1.2 && pose.scaleY > 0.8 && pose.scaleY < 1.2);
    }
});

test('happy jumps with anticipation: it crouches before leaving the ground and squashes on landing', () => {
  const at = (t) => moodPose('happy', t);
  assert.ok(at(0.12).bodyY > 0, 'crouches down first');
  assert.ok(at(0.34).bodyY < -15, 'then jumps');
  assert.ok(at(0.52).scaleY < 0.95 && at(0.52).scaleX > 1, 'squashes on landing');
  assert.ok(Math.abs(at(0.8).bodyY) < 3, 'and rests before the next jump');
});

test('cooking stirs in a circle and the hand follows the spoon', () => {
  const quarter = [0, 0.25, 0.5, 0.75].map((t) => moodPose('cooking', t));
  assert.ok(quarter[0].propX > 5 && quarter[2].propX < -5);
  assert.ok(quarter[1].propY > 3 && quarter[3].propY < -3);
  for (const pose of quarter)
    assert.ok(Math.sign(pose.hands[1].x) === Math.sign(pose.propX) || Math.abs(pose.propX) < 0.001);
});

test('the mood-change pop starts and ends at rest with a squash and an overshoot', () => {
  assert.equal(popScale(0), 1);
  assert.equal(popScale(1), 1);
  assert.ok(popScale(0.22) < 0.9);
  assert.ok(popScale(0.6) > 1.03);
});

test('blinks and idle beats are irregular but bounded', () => {
  const sequence = [0, 0.5, 0.99, 0.1, 0.7];
  let i = 0;
  const random = () => sequence[i++ % sequence.length];
  for (let n = 0; n < 10; n++) {
    const blink = nextBlink(random);
    assert.ok(blink.delay >= 2200 && blink.delay < 5400);
    const beat = nextIdleBeat(random);
    assert.ok(['look', 'hop', 'wave', 'hat'].includes(beat.beat));
    assert.ok(beat.delay >= 3500 && beat.delay < 8000);
  }
});

test('the cooking helper celebrates the timer, stirs while it runs, and explains while speaking', () => {
  const base = { minutes: 5, remaining: 300, running: false, speaking: false };
  assert.equal(cookingStepMood(base), 'idle');
  assert.equal(cookingStepMood({ ...base, speaking: true }), 'listening');
  assert.equal(cookingStepMood({ ...base, running: true, speaking: true }), 'cooking');
  assert.equal(cookingStepMood({ ...base, remaining: 0 }), 'happy');
  // A step without a timer never shows a finished-timer celebration.
  assert.equal(cookingStepMood({ ...base, minutes: 0, remaining: 0 }), 'idle');
});
