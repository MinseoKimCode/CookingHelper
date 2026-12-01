import React, { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, Field } from './ui';
import { useKitchen } from '../state/AppProvider';
import { api } from '../services/api';
import { useGuideActivity } from '../hooks/useGuideActivity';
import { shoppingText } from '../recipeTools';
import { openStore } from '../store';
import { ingredientInfo } from '../ingredientInfo';
import { ingredientSet, uniqueIngredients } from '../ingredientNames';
import { colors, ui } from '../theme';
import type { VideoAnalysis } from '../types';

export function ShoppingList() {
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
          onPress={() => openStore(item.name)}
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
      <Text style={ui.muted}>부족한 재료를 모아두고, 구매한 뒤 냉장고에 넣어 주세요.</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput
          style={[ui.input, { flex: 1, minWidth: 0 }]}
          accessibilityLabel="장보기 재료 입력"
          placeholder="살 재료 한 가지 · 예: 두부"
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
        <View style={s.empty}>
          <Ionicons name="basket-outline" size={28} color={colors.green} />
          <Text style={ui.label}>필요한 재료가 생기면 여기에 모아요</Text>
          <Text style={[ui.muted, { textAlign: 'center' }]}>
            직접 추가하거나 레시피에서 부족한 재료를 담을 수 있어요.
          </Text>
          <Button small secondary onPress={() => app.setTab('recipes')}>
            만들 요리 둘러보기
          </Button>
        </View>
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
                  ingredients: uniqueIngredients([...app.settings.ingredients, ...names]).slice(
                    0,
                    60,
                  ),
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

export function VideoShopping() {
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
  // Compared by ingredient: "계란" in the fridge covers the video's "달걀".
  const owned = ingredientSet([...app.settings.ingredients, ...app.settings.pantry]);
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
          label="재료 메모 (설명에 재료가 없을 때)"
          multiline
          maxLength={10000}
          editable={!busy}
          value={notes}
          onChangeText={setNotes}
          placeholder="설명에 재료가 없으면 재료 부분을 붙여넣어 주세요."
        />
      ) : (
        <Button small ghost icon="document-text-outline" onPress={() => setShowNotes(true)}>
          재료 직접 적기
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

const s = StyleSheet.create({
  empty: {
    alignItems: 'center',
    gap: 8,
    padding: 16,
    backgroundColor: colors.fill,
    borderRadius: 14,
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
});
