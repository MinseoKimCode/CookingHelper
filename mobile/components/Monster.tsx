import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Easing,
  Image,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { MonsterMood } from '../guide';
import {
  foodIdea,
  moodDurations,
  moodPose,
  nextBlink,
  nextIdleBeat,
  popScale,
  samplePhases,
  steamWisp,
  thoughtDot,
  type Pose,
} from '../monsterMotion';

const body = require('../../assets/mascot/body.png');
const chef = require('../../assets/mascot/chef.png');
const driver = Platform.OS !== 'web';
/** Feet sit 90 units below the rig centre; squash keeps them on the ground. */
const FEET = 90;
/** What the monster "thinks about" in the thinking bubble, one after another. */
const FOOD_IDEAS: {
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  color: string;
}[] = [
  { icon: 'rice', color: '#C08A4A' },
  { icon: 'noodles', color: '#D9822B' },
  { icon: 'egg-fried', color: '#E0A82E' },
  { icon: 'fish', color: '#5B8DB8' },
];

const timing = (
  value: Animated.Value,
  toValue: number,
  duration: number,
  easing: (v: number) => number = Easing.inOut(Easing.quad),
) =>
  Animated.timing(value, {
    toValue,
    duration,
    easing,
    useNativeDriver: driver,
    isInteraction: false,
  });

/**
 * The guide character. The textured body, hat and hands come from the original artwork;
 * the rig is animated with keyframed poses from monsterMotion.ts, plus one-shot beats:
 * a squash-and-stretch pop when the mood changes, irregular blinks, idle glances/hops/
 * waves, and a moving mouth while it talks. Reduced-motion users get a still pose.
 */
export function Monster({
  mood = 'idle',
  size = 108,
  active = true,
  replay = 0,
  talking = false,
  cheer = 0,
}: {
  mood?: MonsterMood;
  size?: number;
  active?: boolean;
  replay?: number;
  /** Mouth moves and eyes turn toward the message while the guide is "speaking". */
  talking?: boolean;
  /** Increment to float a little heart up (petting, finishing a step). */
  cheer?: number;
}) {
  const heart = useRef(new Animated.Value(0)).current;
  const cycle = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const blink = useRef(new Animated.Value(1)).current;
  const look = useRef(new Animated.Value(0)).current;
  const hop = useRef(new Animated.Value(0)).current;
  const wave = useRef(new Animated.Value(0)).current;
  const tip = useRef(new Animated.Value(0)).current;
  const talk = useRef(new Animated.Value(0)).current;
  const [reducedMotion, setReducedMotion] = useState(true);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const moving = active && !reducedMotion && foreground;

  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (alive) setReducedMotion(value);
      })
      .catch(() => {
        /* Keep static if unavailable. */
      });
    const reduce = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    const visibility = AppState.addEventListener('change', (state) =>
      setForeground(state === 'active'),
    );
    return () => {
      alive = false;
      reduce?.remove();
      visibility.remove();
    };
  }, []);

  // The mood's keyframed loop.
  useEffect(() => {
    cycle.setValue(0);
    if (!moving) return;
    const loop = Animated.loop(timing(cycle, 1, moodDurations[mood], Easing.linear));
    loop.start();
    return () => {
      loop.stop();
      cycle.setValue(0);
    };
  }, [mood, moving, cycle]);

  // A squash-and-stretch pop whenever the mood changes or the card is tapped.
  useEffect(() => {
    if (!moving) {
      pop.setValue(1);
      return;
    }
    pop.setValue(0);
    const animation = timing(pop, 1, 480, Easing.linear);
    animation.start();
    return () => animation.stop();
  }, [mood, replay, moving, pop]);

  // A little heart floats up each time `cheer` goes up.
  useEffect(() => {
    heart.setValue(0);
    if (!cheer || !moving) return;
    const animation = timing(heart, 1, 1100, Easing.out(Easing.quad));
    animation.start();
    return () => animation.stop();
    // Deliberately not keyed on `moving`: a motion-setting change must not replay the heart.
  }, [cheer, heart]);

  // Irregular blinks with an occasional double blink.
  useEffect(() => {
    blink.setValue(1);
    if (!moving) return;
    let timer: ReturnType<typeof setTimeout>;
    let animation: Animated.CompositeAnimation | null = null;
    const close = () => [timing(blink, 0.07, 70), timing(blink, 1, 120)];
    const schedule = () => {
      const { delay, double } = nextBlink(Math.random);
      timer = setTimeout(() => {
        animation = Animated.sequence(
          double ? [...close(), Animated.delay(90), ...close()] : close(),
        );
        animation.start(schedule);
      }, delay);
    };
    schedule();
    return () => {
      clearTimeout(timer);
      animation?.stop();
      blink.setValue(1);
    };
  }, [moving, blink]);

  // While idle, random small beats so the character never loops visibly.
  const idle = mood === 'idle' && !talking;
  useEffect(() => {
    if (!moving || !idle) return;
    let timer: ReturnType<typeof setTimeout>;
    let animation: Animated.CompositeAnimation | null = null;
    const schedule = () => {
      const { beat, delay } = nextIdleBeat(Math.random);
      timer = setTimeout(() => {
        if (beat === 'look')
          animation = Animated.sequence([
            timing(look, -1, 260),
            Animated.delay(650),
            timing(look, 1, 320),
            Animated.delay(500),
            timing(look, 0, 260),
          ]);
        else {
          const value = beat === 'hop' ? hop : beat === 'wave' ? wave : tip;
          value.setValue(0);
          animation = timing(value, 1, beat === 'wave' ? 1100 : 620, Easing.linear);
        }
        animation.start(schedule);
      }, delay);
    };
    schedule();
    return () => {
      clearTimeout(timer);
      animation?.stop();
      for (const value of [look, hop, wave, tip]) value.setValue(0);
    };
  }, [moving, idle, look, hop, wave, tip]);

  // Talking: the mouth flaps irregularly and the eyes turn toward the message.
  useEffect(() => {
    talk.setValue(0);
    if (!moving || !talking) return;
    const gaze = timing(look, 0.8, 220);
    gaze.start();
    const mouth = Animated.loop(
      Animated.sequence([
        timing(talk, 1, 110),
        timing(talk, 0.3, 90),
        timing(talk, 0.85, 120),
        timing(talk, 0, 140),
        Animated.delay(60),
      ]),
    );
    mouth.start();
    return () => {
      mouth.stop();
      gaze.stop();
      talk.setValue(0);
      timing(look, 0, 200).start();
    };
  }, [moving, talking, talk, look]);

  const poses = useMemo(() => samplePhases.map((t) => moodPose(mood, t)), [mood]);
  // With motion off, hold the mood's first pose so props and expressions still read.
  const at = (pick: (pose: Pose) => number) =>
    moving
      ? cycle.interpolate({ inputRange: samplePhases, outputRange: poses.map(pick) })
      : pick(poses[0]!);
  const deg = (pick: (pose: Pose) => number) =>
    moving
      ? cycle.interpolate({
          inputRange: samplePhases,
          outputRange: poses.map((pose) => `${pick(pose)}deg`),
        })
      : `${pick(poses[0]!)}deg`;
  const sampled = (fn: (t: number) => number) =>
    moving
      ? cycle.interpolate({ inputRange: samplePhases, outputRange: samplePhases.map(fn) })
      : fn(0);
  const keyframes = (value: Animated.Value, input: number[], output: number[]) =>
    value.interpolate({ inputRange: input, outputRange: output });
  const steps = [0, 0.25, 0.5, 0.75, 1];

  const popY = keyframes(pop, samplePhases, samplePhases.map(popScale));
  const popX = keyframes(
    pop,
    samplePhases,
    samplePhases.map((t) => 2 - popScale(t)),
  );
  const popLift = keyframes(
    pop,
    samplePhases,
    samplePhases.map((t) => (1 - popScale(t)) * FEET),
  );
  const hopY = keyframes(hop, [0, 0.18, 0.5, 0.8, 1], [0, 2, -9, 0.5, 0]);
  const pupilX = moving
    ? Animated.add(
        cycle.interpolate({ inputRange: samplePhases, outputRange: poses.map((p) => p.pupilX) }),
        Animated.multiply(look, 2.4),
      )
    : poses[0]!.pupilX;
  const happy = mood === 'happy';
  const puzzled = mood === 'puzzled';
  // Cheeks glow brighter when it is happy or talking to you.
  const blush = happy || talking ? 0.75 : puzzled ? 0.3 : 0.5;

  return (
    <View
      testID={`monster-${mood}`}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ width: size, height: size, overflow: 'visible' }}
    >
      <View
        style={{
          position: 'absolute',
          width: 200,
          height: 200,
          left: (size - 200) / 2,
          top: (size - 200) / 2,
          transform: [{ scale: size / 200 }],
        }}
      >
        <Animated.View
          style={[
            s.shadow,
            {
              opacity: at((p) => 0.13 + p.bodyY * 0.004),
              transform: [{ scaleX: at((p) => 1 + p.bodyY * 0.012) }],
            },
          ]}
        />
        {/* One-shot beats: mood-change pop and idle hop, squashing around the feet. */}
        <Animated.View
          style={[
            s.rig,
            {
              transform: [
                { translateY: Animated.add(popLift, hopY) },
                { scaleX: popX },
                { scaleY: popY },
              ],
            },
          ]}
        >
          <Animated.View
            style={[
              s.rig,
              {
                transform: [
                  { translateY: at((p) => p.bodyY + (1 - p.scaleY) * FEET) },
                  { rotate: deg((p) => p.bodyRot) },
                  { scaleX: at((p) => p.scaleX) },
                  { scaleY: at((p) => p.scaleY) },
                ],
              },
            ]}
          >
            <Image source={body} style={s.full} />
            <Animated.View
              style={[
                s.hat,
                {
                  transform: [
                    { rotate: deg((p) => p.hatRot) },
                    {
                      rotate: tip.interpolate({
                        inputRange: steps,
                        outputRange: ['0deg', '-9deg', '6deg', '-2deg', '0deg'],
                      }),
                    },
                  ],
                },
              ]}
            >
              <Image source={chef} style={[s.full, { left: -52 }]} />
            </Animated.View>
            {[64, 114].map((left, index) => (
              <Animated.View
                key={left}
                style={[
                  s.eye,
                  { left, transform: [{ scaleY: blink }, { rotate: `${index ? -9 : 9}deg` }] },
                ]}
              >
                <Animated.View
                  style={[
                    s.pupil,
                    { transform: [{ translateX: pupilX }, { translateY: at((p) => p.pupilY) }] },
                  ]}
                >
                  <View style={s.glint} />
                  <View style={s.glintSmall} />
                </Animated.View>
              </Animated.View>
            ))}
            {[50, 128].map((left) => (
              <View key={left} style={[s.cheek, { left, opacity: blush }]} />
            ))}
            {talking && moving ? (
              <Animated.View
                style={[
                  s.talkMouth,
                  { transform: [{ scaleY: keyframes(talk, [0, 1], [0.3, 1]) }] },
                ]}
              />
            ) : (
              <View style={[s.mouth, happy && s.happyMouth, puzzled && s.puzzledMouth]} />
            )}
            {[32, 132].map((left, index) => (
              <Animated.View
                key={left}
                style={[
                  s.hand,
                  {
                    left,
                    transform: [
                      { translateX: at((p) => p.hands[index]!.x) },
                      { translateY: at((p) => p.hands[index]!.y) },
                      { rotate: deg((p) => p.hands[index]!.rot) },
                      ...(index === 0
                        ? [
                            {
                              translateY: wave.interpolate({
                                inputRange: [0, 0.15, 0.85, 1],
                                outputRange: [0, -12, -12, 0],
                              }),
                            },
                            {
                              rotate: wave.interpolate({
                                inputRange: [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.85, 1],
                                outputRange: [
                                  '0deg',
                                  '-30deg',
                                  '5deg',
                                  '-30deg',
                                  '5deg',
                                  '-30deg',
                                  '-20deg',
                                  '0deg',
                                ],
                              }),
                            },
                          ]
                        : []),
                    ],
                  },
                ]}
              >
                <Image source={chef} style={[s.full, { left: -left, top: -116 }]} />
              </Animated.View>
            ))}
            {mood === 'thinking' && (
              <>
                {/* Thought dots lead from the head to a bubble where food ideas take turns. */}
                {[0, 1].map((index) => (
                  <Animated.View
                    key={index}
                    style={[
                      s.dot,
                      {
                        left: 160 + index * 9,
                        top: 52 - index * 11,
                        width: 6 + index * 3,
                        height: 6 + index * 3,
                        opacity: sampled((t) => 0.45 + 0.55 * thoughtDot(t, index).opacity),
                      },
                    ]}
                  />
                ))}
                <View style={s.bubble}>
                  {FOOD_IDEAS.map(({ icon, color }, index) => (
                    <Animated.View
                      key={icon}
                      style={[
                        s.bubbleIcon,
                        {
                          opacity: sampled((t) => foodIdea(t, index, FOOD_IDEAS.length).opacity),
                          transform: [
                            {
                              scale: sampled((t) => foodIdea(t, index, FOOD_IDEAS.length).scale),
                            },
                          ],
                        },
                      ]}
                    >
                      <MaterialCommunityIcons name={icon} size={26} color={color} />
                    </Animated.View>
                  ))}
                </View>
              </>
            )}
            {mood === 'scanning' && (
              <Animated.View
                style={[
                  s.lens,
                  {
                    transform: [
                      { translateX: at((p) => p.propX) },
                      { translateY: at((p) => p.propY) },
                    ],
                  },
                ]}
              >
                <View style={s.lensHandle} />
              </Animated.View>
            )}
            {mood === 'cooking' && (
              <>
                <Animated.View
                  style={[
                    s.spoon,
                    {
                      transform: [
                        { translateX: at((p) => p.propX) },
                        { translateY: at((p) => p.propY) },
                        { rotate: deg((p) => p.propRot) },
                      ],
                    },
                  ]}
                >
                  <View style={s.spoonHead} />
                </Animated.View>
                <View style={s.pot}>
                  <View style={s.potLeft} />
                  <View style={s.potRight} />
                </View>
                {[70, 92, 112].map((left, index) => (
                  <Animated.View
                    key={left}
                    style={[
                      s.steam,
                      {
                        left,
                        opacity: sampled((t) => steamWisp(t, index).opacity),
                        transform: [
                          { translateX: sampled((t) => steamWisp(t, index).x) },
                          { translateY: sampled((t) => steamWisp(t, index).y) },
                        ],
                      },
                    ]}
                  />
                ))}
              </>
            )}
            {happy && (
              <Animated.View
                style={[
                  s.sparkles,
                  {
                    opacity: at((p) => 0.35 + 0.65 * p.accent),
                    transform: [
                      { scale: at((p) => 0.8 + 0.45 * p.accent) },
                      { rotate: deg((p) => -12 + 24 * p.accent) },
                    ],
                  },
                ]}
              >
                <Ionicons name="sparkles" size={28} color="#DCA45D" />
              </Animated.View>
            )}
            {puzzled && (
              <Animated.View
                style={[
                  s.question,
                  {
                    opacity: at((p) => 0.55 + 0.45 * p.accent),
                    transform: [
                      { translateY: at((p) => -5 * p.accent) },
                      { rotate: deg((p) => 10 * p.accent - 5) },
                    ],
                  },
                ]}
              >
                <Ionicons name="help" size={25} color="#507E60" />
              </Animated.View>
            )}
          </Animated.View>
        </Animated.View>
        {cheer > 0 && (
          <Animated.View
            style={[
              s.heart,
              {
                opacity: heart.interpolate({
                  inputRange: [0, 0.15, 0.7, 1],
                  outputRange: [0, 1, 1, 0],
                }),
                transform: [
                  { translateY: heart.interpolate({ inputRange: [0, 1], outputRange: [0, -46] }) },
                  {
                    translateX: heart.interpolate({
                      inputRange: [0, 0.35, 0.7, 1],
                      outputRange: [0, 6, -4, 3],
                    }),
                  },
                  {
                    scale: heart.interpolate({
                      inputRange: [0, 0.2, 0.35, 1],
                      outputRange: [0.4, 1.25, 1, 0.9],
                    }),
                  },
                ],
              },
            ]}
          >
            <Ionicons name="heart" size={30} color="#F07A93" />
          </Animated.View>
        )}
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  rig: { width: 200, height: 200, position: 'absolute' },
  full: { position: 'absolute', width: 200, height: 200, top: 0, left: 0 },
  shadow: {
    position: 'absolute',
    left: 38,
    top: 190,
    width: 124,
    height: 9,
    backgroundColor: '#236448',
    borderRadius: 80,
  },
  hat: { position: 'absolute', left: 52, top: 0, width: 96, height: 58, overflow: 'hidden' },
  eye: {
    position: 'absolute',
    top: 82,
    width: 22,
    height: 25,
    overflow: 'hidden',
    borderRadius: 12,
    backgroundColor: '#FFF3DF',
  },
  pupil: {
    position: 'absolute',
    left: 2,
    top: 0,
    width: 20,
    height: 25,
    borderRadius: 12,
    backgroundColor: '#39232C',
  },
  glint: {
    position: 'absolute',
    left: 3,
    top: 3,
    width: 8,
    height: 8,
    borderRadius: 5,
    backgroundColor: 'white',
  },
  glintSmall: {
    position: 'absolute',
    right: 3,
    top: 12,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'white',
  },
  cheek: {
    position: 'absolute',
    top: 104,
    width: 20,
    height: 10,
    borderRadius: 10,
    backgroundColor: '#F49AAE',
  },
  heart: { position: 'absolute', left: 140, top: 18 },
  mouth: {
    position: 'absolute',
    left: 90,
    top: 99,
    width: 20,
    height: 8,
    borderWidth: 2,
    borderTopWidth: 0,
    borderColor: '#8E4454',
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
  },
  happyMouth: { height: 13, backgroundColor: '#914756' },
  puzzledMouth: {
    left: 95,
    width: 9,
    height: 9,
    borderRadius: 6,
    borderTopWidth: 2,
    backgroundColor: 'transparent',
  },
  talkMouth: {
    position: 'absolute',
    left: 92,
    top: 98,
    width: 16,
    height: 12,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#8E4454',
    backgroundColor: '#914756',
  },
  hand: {
    position: 'absolute',
    top: 116,
    width: 36,
    height: 32,
    overflow: 'hidden',
    borderRadius: 22,
  },
  dot: {
    position: 'absolute',
    borderRadius: 8,
    backgroundColor: 'white',
    borderWidth: 1.5,
    borderColor: '#BFDCC8',
  },
  bubble: {
    position: 'absolute',
    left: 158,
    top: -6,
    width: 50,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'white',
    borderWidth: 2,
    borderColor: '#BFDCC8',
  },
  bubbleIcon: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lens: {
    position: 'absolute',
    left: 142,
    top: 99,
    width: 42,
    height: 42,
    borderRadius: 24,
    borderWidth: 5,
    borderColor: '#7CAF8C',
    backgroundColor: '#E8FFF155',
  },
  lensHandle: {
    position: 'absolute',
    left: 30,
    top: 29,
    width: 7,
    height: 23,
    borderRadius: 5,
    backgroundColor: '#528462',
    transform: [{ rotate: '-35deg' }],
  },
  pot: {
    position: 'absolute',
    left: 60,
    top: 146,
    width: 80,
    height: 35,
    backgroundColor: '#477453',
    borderTopWidth: 5,
    borderColor: '#A3C9AF',
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
  },
  potLeft: {
    position: 'absolute',
    left: -12,
    top: 2,
    width: 13,
    height: 12,
    borderWidth: 4,
    borderColor: '#507E60',
    borderRadius: 5,
  },
  potRight: {
    position: 'absolute',
    right: -12,
    top: 2,
    width: 13,
    height: 12,
    borderWidth: 4,
    borderColor: '#507E60',
    borderRadius: 5,
  },
  spoon: {
    position: 'absolute',
    left: 124,
    top: 119,
    width: 6,
    height: 39,
    backgroundColor: '#B38452',
    borderRadius: 4,
  },
  spoonHead: {
    position: 'absolute',
    top: -7,
    left: -4,
    width: 14,
    height: 17,
    borderRadius: 10,
    backgroundColor: '#D5AA73',
  },
  steam: {
    position: 'absolute',
    top: 124,
    height: 17,
    width: 5,
    borderLeftWidth: 2,
    borderColor: '#92B69D',
    borderRadius: 7,
  },
  sparkles: { position: 'absolute', left: 6, top: 35 },
  question: { position: 'absolute', right: 8, top: 50 },
});
