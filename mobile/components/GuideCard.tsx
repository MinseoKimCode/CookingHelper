import { LayoutScrollView } from './LayoutScrollView';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Monster } from './Monster';
import { useGuidance } from '../state/AppProvider';
import { colors } from '../theme';
import type { GuideAction, MonsterMood } from '../guide';
import type { Tab } from '../types';

const moodLabels: Record<MonsterMood, string> = {
  idle: '함께 있어요',
  listening: '듣고 있어요',
  thinking: '고민 중이에요',
  scanning: '살펴보고 있어요',
  cooking: '요리 중이에요',
  happy: '신나요!',
  puzzled: '같이 해결해봐요',
};
const destinations: { action: GuideAction; label: string }[] = [
  { action: 'recipes', label: '홈' },
  { action: 'pantry', label: '재료 입력' },
  { action: 'saved', label: '저장한 요리' },
  { action: 'kitchen', label: '마이페이지' },
  { action: 'community', label: '요리 이야기' },
];
/**
 * `bar` (phones, recipe sheets): one quiet line until tapped, so the monster never covers the screen.
 * `panel` (wide sidebar): the full card.
 */
function GuideCardContent({
  navigationEnabled = true,
  variant = 'bar',
}: {
  navigationEnabled?: boolean;
  variant?: 'bar' | 'panel';
}) {
  const {
    guide,
    setTab,
    recommend,
    searching,
    aiGuideAnswer,
    aiGuideBusy,
    aiGuideError,
    askGuide,
  } = useGuidance();
  const [expanded, setExpanded] = useState(false);
  const [greeting, setGreeting] = useState(false);
  const [question, setQuestion] = useState('');
  const [taps, setTaps] = useState(0);
  const [talking, setTalking] = useState(false);
  const entrance = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!greeting) return;
    const timer = setTimeout(() => setGreeting(false), 1800);
    return () => clearTimeout(timer);
  }, [greeting]);
  // A new message: the monster "says" it (mouth moves for about as long as reading
  // the title takes) and the text rises into place like a speech bubble.
  const spoken = (aiGuideAnswer?.message || '') + guide.title + guide.message;
  useEffect(() => {
    setTalking(true);
    entrance.setValue(0);
    const rise = Animated.timing(entrance, {
      toValue: 1,
      duration: 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    rise.start();
    const timer = setTimeout(
      () => setTalking(false),
      Math.min(3200, 900 + guide.title.length * 70),
    );
    return () => {
      rise.stop();
      clearTimeout(timer);
    };
  }, [spoken, entrance, guide.title.length]);
  const mood = aiGuideBusy
    ? 'thinking'
    : greeting && (guide.mood === 'idle' || guide.mood === 'happy')
      ? 'listening'
      : guide.mood;
  function act(action: GuideAction) {
    if (action === 'recommend') void recommend();
    else setTab(action);
  }
  const bar = variant === 'bar';
  const detailed = !bar || expanded;
  const actions = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
      {guide.action && navigationEnabled && (
        <Pressable
          accessibilityRole="button"
          disabled={guide.action === 'recommend' && searching}
          onPress={() => act(guide.action!)}
          style={s.action}
        >
          <Text style={s.actionText}>{guide.actionLabel}</Text>
        </Pressable>
      )}
    </View>
  );
  return (
    <View style={[s.card, bar && s.bar]} testID="monster-guide">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={expanded ? '한끼 안내 접기' : '한끼 안내 펼치기'}
        aria-expanded={expanded}
        disabled={!bar}
        onPress={() => {
          setGreeting(true);
          setTaps((count) => count + 1);
          setExpanded(!expanded);
        }}
        style={[s.row, { alignItems: detailed ? 'flex-start' : 'center' }]}
      >
        <View style={{ width: bar ? 40 : 60, alignItems: 'center' }}>
          <Monster
            mood={mood}
            size={bar ? 40 : 60}
            replay={taps}
            talking={talking && mood !== 'thinking'}
          />
        </View>
        <Animated.View
          style={{
            flex: 1,
            gap: 2,
            opacity: entrance,
            transform: [
              { translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) },
            ],
          }}
        >
          {!bar && <Text style={s.kicker}>한끼 · {moodLabels[guide.mood]}</Text>}
          <Text
            style={[s.title, bar && { fontSize: 14 }]}
            numberOfLines={detailed ? undefined : 1}
            accessibilityLiveRegion="polite"
          >
            {guide.title}
          </Text>
          <Text style={s.message} numberOfLines={detailed ? undefined : 1}>
            {guide.message}
          </Text>
        </Animated.View>
        {bar && (
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={colors.muted}
          />
        )}
        {!bar && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={expanded ? 'AI 질문 접기' : 'AI에게 질문하기'}
            onPress={() => setExpanded(!expanded)}
            hitSlop={10}
          >
            <Ionicons
              name={expanded ? 'chevron-up' : 'chatbubble-ellipses-outline'}
              size={18}
              color={colors.green}
            />
          </Pressable>
        )}
      </Pressable>
      {detailed && <View style={{ paddingLeft: bar ? 52 : 72, paddingTop: 6 }}>{actions}</View>}
      {expanded && (
        <LayoutScrollView
          style={{ maxHeight: 280 }}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
          contentContainerStyle={s.destinations}
        >
          <Text style={s.message}>지금 보고 있는 화면과 재료를 바탕으로 AI에게 물어보세요.</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              accessibilityLabel="한끼에게 질문"
              value={question}
              onChangeText={setQuestion}
              maxLength={600}
              placeholder="예: 이 단계에서 불을 얼마나 줄여야 해?"
              placeholderTextColor={colors.muted}
              style={s.input}
              multiline
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="AI 한끼에게 물어보기"
              disabled={aiGuideBusy || !question.trim()}
              onPress={() => {
                void askGuide(question.trim());
                setQuestion('');
              }}
              style={[s.send, (aiGuideBusy || !question.trim()) && { opacity: 0.45 }]}
            >
              {aiGuideBusy ? (
                <ActivityIndicator color="white" />
              ) : (
                <Ionicons name="arrow-up" size={18} color="white" />
              )}
            </Pressable>
          </View>
          {aiGuideError ? (
            <Text style={{ color: colors.danger, fontSize: 13, lineHeight: 20 }}>
              {aiGuideError}
            </Text>
          ) : null}
          {aiGuideAnswer && (
            <View style={{ gap: 4, backgroundColor: colors.tint, borderRadius: 10, padding: 12 }}>
              <Text style={s.title}>{aiGuideAnswer.title}</Text>
              <Text selectable style={[s.message, { color: colors.ink }]}>
                {aiGuideAnswer.message}
              </Text>
            </View>
          )}
          {navigationEnabled && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {destinations.map((item) => (
                <Pressable
                  key={item.action}
                  accessibilityRole="button"
                  onPress={() => {
                    setTab(item.action as Tab);
                    setExpanded(false);
                  }}
                  style={s.action}
                >
                  <Text style={s.actionText}>{item.label}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </LayoutScrollView>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 20, padding: 18 },
  bar: {
    borderRadius: 16,
    marginHorizontal: 12,
    marginTop: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    maxWidth: 1000,
    width: '100%',
    alignSelf: 'center',
  },
  kicker: { fontSize: 12, fontWeight: '600', color: colors.green },
  title: { color: colors.ink, fontSize: 15, fontWeight: '700', lineHeight: 21 },
  message: { fontSize: 13, lineHeight: 20, color: colors.muted },
  action: {
    backgroundColor: colors.light,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  actionText: { fontSize: 13, fontWeight: '700', color: colors.green },
  destinations: { maxWidth: 1000, width: '100%', alignSelf: 'center', paddingTop: 12, gap: 10 },
  input: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.fill,
    borderRadius: 12,
    color: colors.ink,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export const GuideCard = React.memo(GuideCardContent);
