import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Monster } from './Monster';
import { Button } from './ui';
import { colors } from '../theme';
import type { MonsterMood } from '../guide';
import { elapsedLabel, LINE_INTERVAL, talkDuration, waitingLine } from '../helperLines';

const driver = Platform.OS !== 'web';
/** Wrap Korean at word boundaries on the web instead of mid-word ("45%예 / 요"). */
const keepWords = (Platform.OS === 'web' ? { wordBreak: 'keep-all' } : {}) as object;

/** True for a short while after `text` changes, so the monster "says" each new line. */
export function useTalking(text: string, duration = talkDuration(text)) {
  const [talking, setTalking] = useState(false);
  useEffect(() => {
    if (!text) return;
    setTalking(true);
    const timer = setTimeout(() => setTalking(false), duration);
    return () => clearTimeout(timer);
  }, [text, duration]);
  return talking;
}

/** A speech bubble whose tail points at the monster; new text pops in like speech. */
export function SpeechBubble({
  title,
  message,
  children,
  tone = 'surface',
}: {
  title?: string;
  message?: string;
  children?: ReactNode;
  tone?: 'surface' | 'tint';
}) {
  const entrance = useRef(new Animated.Value(1)).current;
  const key = (title || '') + (message || '');
  useEffect(() => {
    entrance.setValue(0);
    const animation = Animated.spring(entrance, {
      toValue: 1,
      friction: 6,
      tension: 120,
      useNativeDriver: driver,
    });
    animation.start();
    return () => animation.stop();
  }, [key, entrance]);
  const background = tone === 'tint' ? colors.tint : colors.surface;
  return (
    <Animated.View
      style={[
        s.bubble,
        { backgroundColor: background },
        {
          opacity: entrance.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
          transform: [
            { scale: entrance.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) },
            { translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) },
          ],
        },
      ]}
    >
      <View style={[s.tail, { borderRightColor: background }]} />
      {!!title && (
        <Text
          style={[s.title, keepWords]}
          lineBreakStrategyIOS="hangul-word"
          accessibilityLiveRegion="polite"
        >
          {title}
        </Text>
      )}
      {!!message && (
        <Text style={[s.message, keepWords]} lineBreakStrategyIOS="hangul-word">
          {message}
        </Text>
      )}
      {children}
    </Animated.View>
  );
}

/** The monster at a readable size, talking through a speech bubble. */
export function MonsterSays({
  mood,
  title,
  message,
  size = 100,
  talking,
  replay,
  cheer,
  onPressMonster,
  tone,
  children,
}: {
  mood: MonsterMood;
  title?: string;
  message?: string;
  size?: number;
  /** Overrides the automatic "talk for a moment after new text". */
  talking?: boolean;
  replay?: number;
  cheer?: number;
  onPressMonster?: () => void;
  tone?: 'surface' | 'tint';
  children?: ReactNode;
}) {
  const autoTalking = useTalking((title || '') + (message || ''), talkDuration(title || ''));
  const monster = (
    <Monster
      mood={mood}
      size={size}
      replay={replay}
      cheer={cheer}
      talking={(talking ?? autoTalking) && mood !== 'thinking'}
    />
  );
  return (
    <View style={s.row}>
      {onPressMonster ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="한끼 쓰다듬기"
          onPress={onPressMonster}
          hitSlop={6}
        >
          {monster}
        </Pressable>
      ) : (
        monster
      )}
      <View style={{ flex: 1 }}>
        <SpeechBubble title={title} message={message} tone={tone}>
          {children}
        </SpeechBubble>
      </View>
    </View>
  );
}

/**
 * Replaces a bare spinner during long AI work: the monster visibly works
 * (scanning, typing, stirring) and narrates what it is doing every few seconds.
 */
export function MonsterWorking({
  onCancel,
  note,
}: {
  onCancel?: () => void;
  /** Optional fixed second line, e.g. what is being made. */
  note?: string;
}) {
  const started = useRef(Date.now());
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setElapsed(Date.now() - started.current), 1000);
    return () => clearInterval(timer);
  }, []);
  const line = waitingLine(elapsed);
  const step = Math.floor(elapsed / LINE_INTERVAL);
  return (
    <View style={s.working} accessibilityRole="progressbar" accessibilityLabel={line.text}>
      <MonsterSays mood={line.mood} size={110} title={line.text} message={note} tone="tint">
        <View style={[s.row, { justifyContent: 'space-between', marginTop: 6 }]}>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {[0, 1, 2].map((index) => (
              <View
                key={index}
                style={[s.pip, step % 3 === index && { backgroundColor: colors.green, width: 14 }]}
              />
            ))}
          </View>
          <Text style={s.elapsed}>{elapsedLabel(elapsed)}</Text>
        </View>
      </MonsterSays>
      {onCancel && (
        <View style={{ alignSelf: 'flex-end' }}>
          <Button small ghost onPress={onCancel}>
            취소
          </Button>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bubble: {
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 4,
    shadowColor: '#1B4332',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  tail: {
    position: 'absolute',
    left: -9,
    top: '50%',
    marginTop: -8,
    width: 0,
    height: 0,
    borderTopWidth: 8,
    borderBottomWidth: 8,
    borderRightWidth: 10,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
  },
  title: { fontSize: 16, fontWeight: '700', color: colors.ink, lineHeight: 23 },
  message: { fontSize: 14, color: colors.sub, lineHeight: 21 },
  working: { gap: 4, paddingVertical: 4 },
  pip: { height: 6, width: 6, borderRadius: 3, backgroundColor: colors.line },
  elapsed: { fontSize: 12, color: colors.muted, fontVariant: ['tabular-nums'] },
});
