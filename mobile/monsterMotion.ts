/**
 * Keyframe math for the monster guide. Each mood is a pose function of a looping
 * phase t in [0, 1). Monster.tsx samples these into Animated interpolations, so the
 * motion can use real animation principles (anticipation, squash & stretch,
 * follow-through, holds) instead of one symmetric sine ping-pong per mood.
 * Pure and dependency-free so it can be tested without a device.
 */
import type { MonsterMood } from './guide.ts';

export interface Hand {
  x: number;
  y: number;
  rot: number;
}
export interface Pose {
  /** Whole-body offset and tilt (rig units: the character is drawn on a 200×200 canvas). */
  bodyY: number;
  bodyRot: number;
  /** Squash & stretch around the feet. */
  scaleX: number;
  scaleY: number;
  /** The hat lags behind the head (follow-through). */
  hatRot: number;
  pupilX: number;
  pupilY: number;
  hands: [Hand, Hand];
  /** Mood prop: spoon / lens position, thought dots, steam, sparkles, question mark. */
  propX: number;
  propY: number;
  propRot: number;
  /** 0–1 emphasis for the mood's accessory (sparkle burst, ? bob, dot opacity). */
  accent: number;
}

const TAU = Math.PI * 2;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (v: number) => {
  const x = clamp(v);
  return x * x * (3 - 2 * x);
};
/** 0 → 1 between a and b, eased. */
const ramp = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
/** Eased bump that rises over [a, peak] and falls over [peak, b]; 0 outside. */
const bump = (t: number, a: number, peak: number, b: number) =>
  t <= a || t >= b
    ? 0
    : t < peak
      ? smooth((t - a) / (peak - a))
      : 1 - smooth((t - peak) / (b - peak));
const still = (): Hand => ({ x: 0, y: 0, rot: 0 });

export const moodDurations: Record<MonsterMood, number> = {
  idle: 4200,
  listening: 1800,
  // Four food ideas in the thought bubble, 0.8 s each.
  thinking: 3200,
  scanning: 2600,
  cooking: 1500,
  // One quick jump, then a long rest, so a 9 s message does not bounce non-stop.
  happy: 2600,
  puzzled: 2800,
};

function base(t: number): Pose {
  // Breathing: slow rise with a slight stretch, used under every mood.
  const breath = (1 - Math.cos(TAU * t)) / 2;
  return {
    bodyY: -2.5 * breath,
    bodyRot: 0,
    scaleX: 1 - 0.012 * breath,
    scaleY: 1 + 0.018 * breath,
    hatRot: 0,
    pupilX: 0,
    pupilY: 0,
    hands: [still(), still()],
    propX: 0,
    propY: 0,
    propRot: 0,
    accent: 0,
  };
}

const poses: Record<MonsterMood, (t: number) => Pose> = {
  idle(t) {
    const p = base(t);
    p.bodyRot = 0.8 * Math.sin(TAU * t);
    p.hatRot = 1.4 * Math.sin(TAU * t - 0.6);
    p.hands = [
      { x: 0, y: 0, rot: 3 * Math.sin(TAU * t) },
      { x: 0, y: 0, rot: -3 * Math.sin(TAU * t) },
    ];
    return p;
  },
  listening(t) {
    // Leans toward the user and nods twice, then holds attentively.
    const p = base(t);
    const nod = 3.5 * (bump(t, 0, 0.08, 0.18) + bump(t, 0.18, 0.26, 0.36));
    p.bodyY += nod;
    p.bodyRot = -4 + nod * 0.4;
    p.hatRot = -5 + 1.2 * (bump(t, 0.05, 0.13, 0.25) + bump(t, 0.23, 0.31, 0.45));
    p.pupilX = 2.2;
    p.pupilY = 0.5;
    p.hands = [{ x: 0, y: -9, rot: -36 + 4 * Math.sin(TAU * t) }, still()];
    return p;
  },
  thinking(t) {
    // Head tilted, eyes up toward the thought bubble, a hand at the chin tapping gently.
    const p = base(t);
    p.bodyRot = -3 - 1.2 * Math.sin(TAU * t);
    p.hatRot = -4.5 - 1.8 * Math.sin(TAU * t - 0.7);
    p.pupilX = 2;
    p.pupilY = -3 + 0.5 * Math.sin(TAU * t);
    const tap = 1.5 * Math.max(0, Math.sin(TAU * t * 4));
    p.hands = [
      { x: 0, y: 0, rot: 4 },
      { x: -22, y: -8 - tap, rot: -22 },
    ];
    return p;
  },
  scanning(t) {
    // The lens sweeps across in an arc and the eyes follow it.
    const p = base(t);
    const sweep = Math.sin(TAU * t);
    // Stays beside the face instead of sweeping across the eyes.
    p.propX = -28 + 22 * sweep;
    p.propY = -6 * Math.cos(TAU * t);
    p.pupilX = 2.6 * sweep;
    p.pupilY = 0.8;
    p.bodyRot = 1.6 * sweep;
    p.hatRot = 2.4 * Math.sin(TAU * t - 0.5);
    p.hands = [still(), { x: p.propX * 0.35, y: p.propY * 0.5 - 4, rot: -10 + 8 * sweep }];
    return p;
  },
  cooking(t) {
    // A real stirring circle: spoon and hand orbit together, body sways with each stir.
    const p = base(t);
    const x = 6 * Math.cos(TAU * t);
    const y = 4 * Math.sin(TAU * t);
    p.propX = x;
    p.propY = y;
    p.propRot = -8 + 14 * Math.cos(TAU * t);
    p.bodyRot = 1.4 * Math.cos(TAU * t);
    p.hatRot = 2.2 * Math.cos(TAU * t - 0.8);
    p.pupilX = 0.8 * Math.cos(TAU * t);
    p.pupilY = 2;
    p.hands = [
      { x: 0, y: 1, rot: 4 },
      { x: x * 0.8, y: y * 0.8, rot: -10 + 12 * Math.cos(TAU * t) },
    ];
    return p;
  },
  happy(t) {
    // Anticipation crouch → quick jump (~0.4 s) → squash on landing → long calm rest.
    const p = base(t);
    const crouch = bump(t, 0, 0.05, 0.1);
    const air = bump(t, 0.08, 0.16, 0.24);
    const land = bump(t, 0.22, 0.26, 0.32);
    p.bodyY += 4 * crouch - 20 * air + 2 * land;
    const squash = 0.12 * crouch + 0.14 * land - 0.08 * air;
    p.scaleY = 1 - squash;
    p.scaleX = 1 + squash * 0.8;
    p.hatRot = -6 * air + 5 * land;
    p.pupilY = -1.2 * air;
    // Hands go up with the jump and come back down; no constant spinning.
    const lift = Math.max(air, 0.6 * land);
    p.hands = [
      { x: 0, y: -4 - 14 * lift, rot: -12 - 14 * lift },
      { x: 0, y: -4 - 14 * lift, rot: 12 + 14 * lift },
    ];
    p.accent = Math.max(air, land, 0.35 * bump(t, 0.3, 0.6, 0.95));
    return p;
  },
  puzzled(t) {
    // Head tilt held, scratches the head with a quick wiggle, ? bobs.
    const p = base(t);
    const scratch = ramp(t, 0.15, 0.3) * (1 - ramp(t, 0.72, 0.88));
    p.bodyRot = 5 + 1.5 * Math.sin(TAU * t);
    p.hatRot = 8 + 2 * Math.sin(TAU * t - 0.6);
    p.pupilX = -1.5;
    p.pupilY = -1;
    const wiggle = scratch * 12 * Math.sin(TAU * t * 7);
    p.hands = [still(), { x: -14 * scratch, y: -62 * scratch, rot: -40 * scratch + wiggle }];
    p.accent = (1 - Math.cos(TAU * t)) / 2;
    return p;
  },
};

export function moodPose(mood: MonsterMood, t: number): Pose {
  return poses[mood](((t % 1) + 1) % 1);
}

const wrap = (t: number) => ((t % 1) + 1) % 1;

/** Thought dots light up one after another (index 0–2). */
export function thoughtDot(t: number, index: number) {
  const phase = wrap(t - index * 0.18);
  return { opacity: 0.2 + 0.8 * bump(phase, 0, 0.2, 0.55), y: -4 * bump(phase, 0, 0.2, 0.55) };
}

/**
 * Thinking bubble: `count` food icons take turns, each visible for 1/count of the loop
 * with a short crossfade and a small pop-in, so the monster looks like it is weighing menus.
 */
export function foodIdea(t: number, index: number, count: number) {
  const local = wrap(t - index / count) * count;
  if (local >= 1) return { opacity: 0, scale: 0.7 };
  const fade = 0.18;
  const opacity =
    local < fade ? smooth(local / fade) : local > 1 - fade ? smooth((1 - local) / fade) : 1;
  return { opacity, scale: 0.7 + 0.3 * smooth(local / 0.3) };
}

/** Steam wisps rise, sway and fade, each on its own offset (index 0–2). */
export function steamWisp(t: number, index: number) {
  const phase = wrap(t + index / 3);
  return {
    opacity: 0.85 * bump(phase, 0, 0.25, 1),
    y: -22 * phase,
    x: 3 * Math.sin(TAU * phase + index),
  };
}

/** Phases at which Monster samples each pose; dense enough for smooth curves. */
export const samplePhases = Array.from({ length: 49 }, (_, i) => i / 48);

/** One-shot "pop" when the mood changes: quick squash, overshoot, settle. t in [0, 1]. */
export function popScale(t: number) {
  const x = clamp(t);
  return 1 - 0.14 * bump(x, 0, 0.22, 0.5) + 0.07 * bump(x, 0.35, 0.6, 0.85);
}

/** What the cooking-step helper is doing: celebrating the timer, stirring, explaining or waiting. */
export function cookingStepMood({
  minutes,
  remaining,
  running,
  speaking,
}: {
  minutes: number;
  remaining: number;
  running: boolean;
  speaking: boolean;
}): MonsterMood {
  if (minutes > 0 && remaining === 0) return 'happy';
  if (running) return 'cooking';
  if (speaking) return 'listening';
  return 'idle';
}

/** Random idle beats so the monster never loops visibly while waiting. */
export type IdleBeat = 'look' | 'hop' | 'wave' | 'hat';
export function nextIdleBeat(random: () => number): { beat: IdleBeat; delay: number } {
  const roll = random();
  const beat: IdleBeat = roll < 0.4 ? 'look' : roll < 0.65 ? 'hop' : roll < 0.85 ? 'wave' : 'hat';
  return { beat, delay: 3500 + Math.floor(random() * 4500) };
}

/** Natural blinking: irregular gaps and an occasional double blink. */
export function nextBlink(random: () => number) {
  return { delay: 2200 + Math.floor(random() * 3200), double: random() < 0.2 };
}
