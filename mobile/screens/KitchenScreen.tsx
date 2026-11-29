import { DataBackup } from '../components/DataBackup';
import { ModerationPanel } from '../components/ModerationPanel';
import React, { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LayoutScrollView } from '../components/LayoutScrollView';
import { SectionCover } from '../components/SectionCover';
import { Button, Choice, Field } from '../components/ui';
import { useKitchen } from '../state/AppProvider';
import { api } from '../services/api';
import { useGuideActivity } from '../hooks/useGuideActivity';
import { cookStats, localToday, recentDays, shoppingText, storeSearchUrl } from '../recipeTools';
import { ingredientInfo } from '../ingredientInfo';
import { colors, ui } from '../theme';
import { dietOptions, type VideoAnalysis } from '../types';

function ShoppingList() {
  const app = useKitchen();
  const list = app.settings.shopping || [];
  const [draft, setDraft] = useState('');
  const [showText, setShowText] = useState(false);
  const open = list.filter((item) => !item.checked);
  function update(next: typeof list) {
    app.updateSettings({ shopping: next });
  }
  function toggle(name: string) {
    update(list.map((item) => (item.name === name ? { ...item, checked: !item.checked } : item)));
  }
  async function share() {
    try {
      await Share.share({ message: shoppingText(list) });
    } catch {
      setShowText(true);
    }
  }
  const bought = list.filter((item) => item.checked);
  function add() {
    if (!draft.trim()) return;
    app.addShopping([{ name: draft.trim().slice(0, 40) }]);
    setDraft('');
  }
  const row = (item: (typeof list)[number]) => (
    <View key={item.name} style={s.shopRow}>
      <Pressable
        accessibilityRole="checkbox"
        aria-checked={!!item.checked}
        accessibilityLabel={`${item.name} 구매 ${item.checked ? '완료' : '전'}`}
        onPress={() => toggle(item.name)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}
      >
        <Ionicons
          name={item.checked ? 'checkmark-circle' : 'ellipse-outline'}
          size={24}
          color={item.checked ? colors.green : colors.line}
        />
        <Text style={{ fontSize: 22, opacity: item.checked ? 0.4 : 1 }}>
          {ingredientInfo(item.name).emoji}
        </Text>
        <View style={{ flex: 1 }}>
          <Text
            numberOfLines={1}
            style={[
              ui.label,
              item.checked && { textDecorationLine: 'line-through', color: colors.muted },
            ]}
          >
            {item.name}
            {item.amount ? (
              <Text style={{ fontWeight: '400', color: colors.muted }}> · {item.amount}</Text>
            ) : null}
          </Text>
          {!!item.recipe && !item.checked && (
            <Text style={[ui.muted, { fontSize: 12 }]} numberOfLines={1}>
              {item.recipe}
            </Text>
          )}
        </View>
      </Pressable>
      {!item.checked && (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`${item.name} 쿠팡에서 보기`}
          hitSlop={6}
          onPress={() => void Linking.openURL(storeSearchUrl(item.name))}
          style={s.coupang}
        >
          <Ionicons name="cart-outline" size={15} color={colors.green} />
          <Text style={{ color: colors.green, fontSize: 13, fontWeight: '700' }}>쿠팡</Text>
        </Pressable>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.name} 삭제`}
        hitSlop={6}
        onPress={() => update(list.filter((other) => other.name !== item.name))}
        style={{ padding: 6 }}
      >
        <Ionicons name="close" size={18} color={colors.muted} />
      </Pressable>
    </View>
  );
  return (
    <View style={ui.card}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={[ui.heading, { flex: 1 }]}>장보기 리스트</Text>
        {list.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="장보기 리스트 공유하기"
            hitSlop={8}
            onPress={() => void share()}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}
          >
            <Ionicons name="share-outline" size={16} color={colors.muted} />
            <Text style={{ color: colors.muted, fontSize: 14 }}>공유</Text>
          </Pressable>
        )}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput
          style={[ui.input, { flex: 1, minWidth: 0 }]}
          accessibilityLabel="장보기 재료 입력"
          placeholder="예: 대파, 두부 1모"
          placeholderTextColor={colors.muted}
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={add}
          returnKeyType="done"
        />
        <Button icon="add" disabled={!draft.trim()} onPress={add}>
          추가
        </Button>
      </View>
      {!list.length && (
        <Text style={ui.muted}>
          레시피의 부족한 재료나 유튜브 영상 재료를 담으면 여기에 모여요.
        </Text>
      )}
      {open.length > 0 && <View>{open.map(row)}</View>}
      {list.length > 0 && !open.length && (
        <Text style={[ui.muted, { textAlign: 'center', paddingVertical: 4 }]}>
          🎉 다 샀어요! 산 재료를 냉장고에 넣어 주세요.
        </Text>
      )}
      {bought.length > 0 && (
        <View style={s.bought}>
          <Text style={[ui.muted, { fontSize: 13, fontWeight: '600' }]}>
            산 재료 {bought.length}개
          </Text>
          <View>{bought.map(row)}</View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Button
              small
              icon="snow-outline"
              onPress={() => {
                const names = bought.map((item) => item.name);
                app.updateSettings({
                  ingredients: [...new Set([...app.settings.ingredients, ...names])].slice(0, 60),
                  shopping: open,
                });
                app.setNotice(`${names.length}개 재료를 냉장고에 넣었어요.`);
              }}
            >
              냉장고에 넣기
            </Button>
            <Button small ghost icon="trash-outline" onPress={() => update(open)}>
              목록에서 지우기
            </Button>
          </View>
        </View>
      )}
      {showText && (
        <Text
          selectable
          style={[ui.muted, { backgroundColor: colors.background, padding: 12, borderRadius: 10 }]}
        >
          {shoppingText(list)}
        </Text>
      )}
      {open.length > 0 && (
        <Text style={[ui.muted, { fontSize: 12 }]}>
          &apos;쿠팡&apos;을 누르면 쿠팡 검색 결과가 열려요. 상품 선택과 결제는 쿠팡에서 직접
          해주세요.
        </Text>
      )}
    </View>
  );
}

function VideoShopping() {
  const app = useKitchen();
  const [url, setUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [result, setResult] = useState<VideoAnalysis | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  useGuideActivity(
    busy
      ? {
          mood: 'scanning',
          title: '영상 속 재료를 살펴보고 있어요',
          message: '영상 설명에서 재료와 분량을 찾고 있어요.',
          priority: 90,
        }
      : null,
  );
  const owned = new Set([...app.settings.ingredients, ...app.settings.pantry]);
  async function analyze() {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError('');
    try {
      const next = await api.analyzeVideo(url.trim(), notes.trim(), controller.signal);
      if (!controller.signal.aborted) setResult(next);
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const missing = result?.ingredients.filter((item) => !owned.has(item.name)) || [];
  const header = (
    <Pressable
      accessibilityRole="button"
      aria-expanded={expanded}
      onPress={() => setExpanded((value) => !value)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
    >
      <View style={s.ytIcon}>
        <Ionicons name="logo-youtube" size={22} color="#E5372C" />
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={ui.label}>유튜브 영상 재료 담기</Text>
        <Text style={[ui.muted, { fontSize: 13 }]} numberOfLines={1}>
          영상 주소로 재료를 찾아 냉장고와 비교해요
        </Text>
      </View>
      <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
    </Pressable>
  );
  // Folded into one row until needed, so the page leads with the list and the log.
  if (!expanded) return <View style={ui.card}>{header}</View>;
  return (
    <View style={ui.card}>
      {header}
      <Field
        label="유튜브 레시피 URL"
        placeholder="https://youtu.be/..."
        autoCapitalize="none"
        value={url}
        editable={!busy}
        onChangeText={(text) => {
          setUrl(text);
          setResult(null);
        }}
      />
      {showNotes || !!error || (result && !result.found) ? (
        <Field
          label="영상 설명 또는 자막 (선택)"
          multiline
          maxLength={10000}
          editable={!busy}
          value={notes}
          onChangeText={setNotes}
          placeholder="설명에 재료가 없으면 재료 부분을 붙여넣어 주세요."
        />
      ) : (
        <Button small ghost icon="document-text-outline" onPress={() => setShowNotes(true)}>
          설명·자막 직접 붙여넣기
        </Button>
      )}
      <Button
        icon="search-outline"
        busy={busy}
        disabled={!url.trim()}
        onPress={() => void analyze()}
      >
        재료 분석하기
      </Button>
      {!!error && <Text style={ui.error}>{error}</Text>}
      {result && (
        <View style={{ gap: 8 }}>
          <Text style={ui.label}>{result.dish || result.title}</Text>
          <Text style={ui.muted}>
            📺 {result.author}
            {result.servings ? ` · ${result.servings}인분 기준` : ''} ·{' '}
            {result.source === 'notes' ? '붙여넣은 설명 분석' : '영상 설명 분석'}
          </Text>
          <Button secondary icon="logo-youtube" onPress={() => void Linking.openURL(result.url)}>
            원본 영상 보기 · 조회수는 제작자에게
          </Button>
          {!result.found ? (
            <Text style={ui.error}>{result.message}</Text>
          ) : (
            <>
              {result.ingredients.map((item) => (
                <View key={item.name} style={[ui.row, { justifyContent: 'space-between' }]}>
                  <Text
                    style={[ui.text, { color: owned.has(item.name) ? colors.ink : colors.amber }]}
                  >
                    {owned.has(item.name) ? '✓' : '＋'} {item.name}
                  </Text>
                  <Text style={ui.muted}>
                    {item.amount}
                    {item.unit}
                    {owned.has(item.name) ? ' · 보유' : ' · 필요'}
                  </Text>
                </View>
              ))}
              <Button
                icon="basket-outline"
                disabled={!missing.length}
                onPress={() => {
                  app.addShopping(
                    missing.map((item) => ({
                      name: item.name,
                      amount: `${item.amount}${item.unit}`.trim() || undefined,
                      recipe: result.dish || result.title,
                    })),
                  );
                  app.setNotice(`없는 재료 ${missing.length}개를 장보기 리스트에 담았어요.`);
                }}
              >
                {missing.length
                  ? `없는 재료 ${missing.length}개 장보기 리스트에 담기`
                  : '모든 재료가 냉장고에 있어요'}
              </Button>
              {result.steps.length > 0 && (
                <>
                  <Text style={ui.label}>조리 순서 요약</Text>
                  {result.steps.map((step, index) => (
                    <Text key={index} style={ui.muted}>
                      {index + 1}. {step}
                    </Text>
                  ))}
                </>
              )}
            </>
          )}
        </View>
      )}
    </View>
  );
}

function CookingLog() {
  const app = useKitchen();
  const today = localToday();
  const stats = cookStats(app.logs, today);
  const [all, setAll] = useState(false);
  const week = recentDays(app.logs, today);
  const facts = [
    `전체 ${stats.total}번`,
    stats.average ? `평균 만족도 ★${stats.average}` : '',
    stats.favorite ? `최애 ${stats.favorite.name}` : '',
  ].filter(Boolean);
  return (
    <View style={ui.card}>
      <View style={{ gap: 2 }}>
        <Text style={ui.heading}>요리 기록</Text>
        <Text style={ui.muted}>{facts.join(' · ')}</Text>
      </View>
      {/* This week at a glance: a pan on each day something was cooked. */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {week.map((day) => (
          <View
            key={day.date}
            accessibilityLabel={`${day.date} ${day.count ? `${day.count}번 요리` : '요리 안 함'}`}
            style={{ alignItems: 'center', gap: 4, flex: 1 }}
          >
            <Text
              style={{
                fontSize: 12,
                color: day.today ? colors.green : colors.muted,
                fontWeight: day.today ? '700' : '500',
              }}
            >
              {day.today ? '오늘' : day.weekday}
            </Text>
            <View
              style={[
                s.weekDot,
                day.count > 0 && { backgroundColor: colors.light, borderColor: colors.green },
                day.today && !day.count && { borderColor: colors.green, borderStyle: 'dashed' },
              ]}
            >
              {day.count > 0 ? (
                <Text style={{ fontSize: 17 }}>🍳</Text>
              ) : (
                <Text style={{ fontSize: 12, color: colors.muted }}>{day.day}</Text>
              )}
            </View>
          </View>
        ))}
      </View>
      {!!stats.calories && (
        <Text style={[ui.muted, { fontSize: 12 }]}>
          이번 달 추정 {stats.calories.toLocaleString()}kcal
        </Text>
      )}
      {!app.logs.length && (
        <Text style={ui.muted}>레시피에서 요리를 완성하면 날짜와 만족도가 자동으로 기록돼요.</Text>
      )}
      {(all ? app.logs : app.logs.slice(0, 3)).map((log) => {
        const recipe = app.saved.find((r) => r.id === log.recipeId);
        return (
          <View
            key={log.id}
            style={{ borderTopWidth: 1, borderColor: colors.line, paddingTop: 8, gap: 2 }}
          >
            <View style={[ui.row, { justifyContent: 'space-between' }]}>
              <Text style={ui.label}>{log.name}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${log.name} 기록 삭제`}
                hitSlop={6}
                onPress={() => app.removeLog(log.id)}
              >
                <Ionicons name="trash-outline" size={18} color={colors.muted} />
              </Pressable>
            </View>
            <Text style={ui.muted}>
              {log.date} · {log.servings}인분
              {log.rating ? ` · ${'★'.repeat(log.rating)}${'☆'.repeat(5 - log.rating)}` : ''}
              {recipe ? ' · 저장한 레시피' : ''}
            </Text>
            {!!log.memo && <Text style={ui.text}>{log.memo}</Text>}
          </View>
        );
      })}
      {app.logs.length > 3 && (
        <Button small secondary onPress={() => setAll((value) => !value)}>
          {all ? '최근 기록만 보기' : `기록 ${app.logs.length}개 모두 보기`}
        </Button>
      )}
    </View>
  );
}

function KitchenScreenContent() {
  const app = useKitchen();
  const stats = cookStats(app.logs, localToday());
  const toBuy = (app.settings.shopping || []).filter((item) => !item.checked).length;
  return (
    <LayoutScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={ui.page}>
      <SectionCover
        title="내 주방"
        detail="장보기부터 요리 기록까지 한곳에서."
        icon="basket-outline"
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(
          [
            ['🛒', `${toBuy}개`, '살 재료'],
            ['🍳', `${stats.month}번`, '이번 달 요리'],
            ['🔥', `${stats.streak}일`, '연속 요리'],
          ] as const
        ).map(([emoji, value, label]) => (
          <View key={label} style={s.summary}>
            <Text style={{ fontSize: 22 }}>{emoji}</Text>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.ink }}>{value}</Text>
            <Text style={[ui.muted, { fontSize: 12 }]} numberOfLines={1}>
              {label}
            </Text>
          </View>
        ))}
      </View>
      <ShoppingList />
      <CookingLog />
      <VideoShopping />
      <Text style={s.group}>설정</Text>
      <View style={ui.card}>
        <Text style={ui.heading}>식단 설정</Text>
        <Text style={ui.muted}>
          추천과 메뉴 탐색에 반영돼요. 알레르기 재료는 내 냉장고의 요리 설정에서 제외해주세요.
        </Text>
        <Choice
          options={dietOptions}
          value={app.settings.diet || 'none'}
          onChange={(diet) => app.updateSettings({ diet })}
        />
        {app.settings.excluded.length > 0 ? (
          <Text style={ui.muted}>제외 재료 · 알레르기: {app.settings.excluded.join(', ')}</Text>
        ) : null}
        <Button small ghost icon="options-outline" onPress={() => app.setTab('pantry')}>
          제외 재료 · 알레르기 설정하기
        </Button>
      </View>
      <DataBackup />
      {/* Admin-only, so it sits at the very bottom as a quiet link rather than its own card. */}
      <ModerationPanel />
    </LayoutScrollView>
  );
}

export const KitchenScreen = React.memo(KitchenScreenContent);

const s = StyleSheet.create({
  summary: {
    flex: 1,
    alignItems: 'center',
    gap: 1,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderRadius: 18,
  },
  group: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.muted,
    paddingHorizontal: 4,
    marginTop: 8,
  },
  shopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 52,
    borderBottomWidth: 1,
    borderColor: colors.line,
  },
  coupang: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.light,
  },
  bought: {
    gap: 4,
    padding: 10,
    borderRadius: 14,
    backgroundColor: colors.background,
  },
  ytIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FDECEA',
  },
  weekDot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
});
