import { LayoutScrollView } from '../components/LayoutScrollView';
import { SectionCover } from '../components/SectionCover';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Button, Choice, Field, Section } from '../components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../state/AppProvider';
import { api } from '../services/api';
import { pickPhoto } from '../services/photos';
import { useGuideActivity } from '../hooks/useGuideActivity';
import { Fridge, StockEditor, freshness, localToday } from '../components/Fridge';
import { RecognitionResult } from '../components/RecognitionResult';
import { ShoppingList, VideoShopping } from '../components/ShoppingList';
import { colors, ui } from '../theme';
import {
  cuisineOptions,
  dietOptions,
  levelLabels,
  parseIngredients,
  validateIngredientNames,
  mergeIngredientNames,
  type Level,
  type Recognition,
} from '../types';

// The header's 장보기 button asks for the list, which sits at the bottom of this page.
let shoppingWanted = false;
const shoppingListeners = new Set<() => void>();
export function showShoppingList() {
  shoppingWanted = true;
  shoppingListeners.forEach((listener) => listener());
}

export function PantryScreen() {
  const {
    settings,
    updateSettings,
    searching,
    recommend,
    cancelSearch,
    setNotice,
    aiEnabled,
    reactGuide,
    setTab,
  } = useApp();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [showPreferences, setShowPreferences] = useState(false);
  const preferencesOpen = showPreferences;
  const [draft, setDraft] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  // Only once a photo was chosen: while the picker is open there is nothing to wait for yet.
  const [analyzing, setAnalyzing] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [recognition, setRecognition] = useState<Recognition | null>(null);
  const [pantryDraft, setPantryDraft] = useState(settings.pantry.join(', '));
  const [listening, setListening] = useState(false);
  const [selected, setSelected] = useState('');
  // The free-tier recognition server sleeps; start waking it as soon as this tab opens.
  useEffect(() => void api.warmRecognition(), []);
  const shoppingY = useRef<number | null>(null);
  const scrollToShopping = () => {
    if (!shoppingWanted || shoppingY.current === null) return;
    shoppingWanted = false;
    scroll.current?.scrollTo({ y: Math.max(0, shoppingY.current - 12), animated: true });
  };
  useEffect(() => {
    shoppingListeners.add(scrollToShopping);
    return () => void shoppingListeners.delete(scrollToShopping);
  });
  useGuideActivity(
    analyzing
      ? {
          mood: 'scanning',
          title: '사진 속 재료를 살펴보고 있어요',
          message: '어떤 재료가 보이는지 찾아볼게요. 잠시만 기다려주세요.',
          priority: 100,
        }
      : photo
        ? {
            mood: 'listening',
            title: '제가 찾은 재료가 맞나요?',
            message: '아래 인식 결과에서 잘못 읽은 이름을 고치고, 재료에 추가해주세요.',
            priority: 70,
          }
        : listening
          ? {
              mood: 'listening',
              title: '어떤 재료인지 듣고 있어요',
              message: '쉼표로 나눠 적고 추가를 눌러주세요. 재료를 다 넣으면 함께 메뉴를 골라봐요.',
              priority: 30,
            }
          : null,
  );
  function add() {
    const names = parseIngredients(draft);
    const merged = mergeIngredientNames(settings.ingredients, names);
    if (!merged) {
      setNotice('재료는 60개까지, 이름은 40자 이내로 입력해주세요.');
      return;
    }
    if (!names.length) return;
    updateSettings({ ingredients: merged });
    setDraft('');
    reactGuide({
      mood: 'happy',
      title: '재료를 기억했어요!',
      message: `${names.join(', ')}${names.length > 1 ? ' 등을' : '를'} 추가했어요. 더 있는 재료나 양념도 알려주세요.`,
    });
  }
  async function recognize(camera: boolean) {
    if (photoBusy) return;
    setPhotoBusy(true);
    try {
      // The detector looks at 640px, so a 1024px photo loses nothing and uploads much faster.
      const image = await pickPhoto(camera, undefined, { maxSide: 1024, compress: 0.75 });
      if (!image) return;
      setPhoto(null);
      setRecognition(null);
      setAnalyzing(true);
      const result = await api.recognize(image);
      setPhoto(image);
      setRecognition(result);
    } catch (error) {
      setNotice((error as Error).message);
      reactGuide({
        mood: 'puzzled',
        title: '사진을 읽다가 잠깐 멈췄어요',
        message: `${(error as Error).message} 재료를 직접 적어도 괜찮아요.`,
      });
    } finally {
      setAnalyzing(false);
      setPhotoBusy(false);
    }
  }
  function confirmPhoto(names: string[]) {
    if (!names.length) {
      setNotice('인식된 재료 이름을 확인해주세요.');
      return;
    }
    const merged = mergeIngredientNames(settings.ingredients, names);
    if (!merged) {
      setNotice(
        '재료는 60개까지, 이름은 40자 이내로 입력해주세요. 기존 재료나 인식 결과를 줄여주세요.',
      );
      return;
    }
    updateSettings({ ingredients: merged });
    setPhoto(null);
    setRecognition(null);
    reactGuide({
      mood: 'happy',
      title: '사진 속 재료를 함께 확인했어요!',
      message: '이제 양념과 제외할 재료를 확인하고 요리를 찾아볼까요?',
      action: 'recommend',
      actionLabel: '요리 찾아보기',
    });
  }
  const openShopping = (settings.shopping || []).filter((item) => !item.checked);
  const today = localToday();
  const urgent = settings.ingredients.filter(
    (name) =>
      freshness(
        (settings.stock || []).find((row) => row.name === name),
        today,
      )?.urgent,
  ).length;
  return (
    <LayoutScrollView
      ref={scroll}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={ui.page}
    >
      <SectionCover
        title="내 냉장고"
        detail="가진 재료를 담아두면 맞춤 메뉴를 추천받을 수 있어요."
      />
      <View>
        <Section
          title="재료"
          detail={
            settings.ingredients.length
              ? `${settings.ingredients.length}개${urgent ? ` · 곧 써야 할 재료 ${urgent}개` : ''} · 눌러서 수량·소비기한 수정`
              : '쉼표로 나눠 입력하거나 사진으로 찾아보세요'
          }
        >
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              style={[ui.input, { flex: 1, minWidth: 0 }]}
              accessibilityLabel="재료 입력"
              placeholder="예: 달걀, 토마토, 대파"
              placeholderTextColor={colors.muted}
              value={draft}
              onChangeText={setDraft}
              onSubmitEditing={add}
              onFocus={() => setListening(true)}
              onBlur={() => setListening(false)}
              returnKeyType="done"
            />
            <Button onPress={add} icon="add">
              추가
            </Button>
          </View>
          <View style={ui.row}>
            <Button
              small
              ghost
              icon="camera-outline"
              busy={photoBusy}
              onPress={() => void recognize(true)}
            >
              사진 찍기
            </Button>
            <Button
              small
              ghost
              icon="images-outline"
              disabled={photoBusy}
              onPress={() => void recognize(false)}
            >
              앨범에서 선택
            </Button>
          </View>
          {/* Shown right under the photo buttons, so it is on screen while waiting. */}
          {analyzing && (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                padding: 14,
                borderRadius: 14,
                backgroundColor: colors.light,
              }}
              accessibilityRole="progressbar"
              accessibilityLabel="사진 속 재료를 찾고 있어요"
            >
              <ActivityIndicator color={colors.green} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={ui.label}>사진 속 재료를 찾고 있어요</Text>
                <Text style={[ui.muted, { fontSize: 13 }]}>
                  오랜만에 쓰면 인식 서버가 깨어나느라 30초쯤 더 걸릴 수 있어요.
                </Text>
              </View>
            </View>
          )}
          {photo && recognition && (
            <RecognitionResult
              key={photo}
              photo={photo}
              result={recognition}
              onConfirm={confirmPhoto}
              onCancel={() => {
                setPhoto(null);
                setRecognition(null);
              }}
            />
          )}
          <Fridge
            names={settings.ingredients}
            stock={settings.stock || []}
            selected={selected}
            onSelect={setSelected}
          />
          {settings.ingredients.includes(selected) && (
            <StockEditor key={selected} name={selected} onClose={() => setSelected('')} />
          )}
        </Section>
      </View>
      <View>
        <View style={{ gap: 8 }}>
          <Button
            icon="sparkles-outline"
            busy={searching}
            disabled={!settings.ingredients.length}
            onPress={() => {
              if (draft.trim()) {
                setNotice('입력 중인 재료를 먼저 추가해주세요.');
                return;
              }
              void recommend();
            }}
          >
            이 재료로 요리 찾기
          </Button>
          {searching && (
            <View style={[ui.row, { justifyContent: 'space-between' }]}>
              <Text style={[ui.muted, { flex: 1 }]}>
                등록 레시피에서 재료와 조건을 비교하고 있어요…
              </Text>
              <Button small ghost onPress={cancelSearch}>
                취소
              </Button>
            </View>
          )}
        </View>
      </View>
      <View>
        <View style={ui.card}>
          <Pressable
            accessibilityRole="button"
            aria-expanded={preferencesOpen}
            onPress={() => setShowPreferences((value) => !value)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={ui.heading}>추천 설정</Text>
              <Text style={ui.muted}>
                {levelLabels[settings.level]} · {settings.servings}인분 ·{' '}
                {cuisineOptions.find((c) => c.value === settings.cuisine)?.label} · 추가 재료{' '}
                {settings.maxExtraIngredients}개까지
              </Text>
            </View>
            <Ionicons
              name={preferencesOpen ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={colors.muted}
            />
          </Pressable>
          {preferencesOpen && (
            <View style={{ gap: 16, paddingTop: 4 }}>
              <View style={{ gap: 8 }}>
                <Text style={ui.label}>요리 숙련도</Text>
                <Choice
                  options={levelLabels.map((label, value) => ({ value: value as Level, label }))}
                  value={settings.level}
                  onChange={(level) => updateSettings({ level })}
                />
              </View>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <Text style={ui.label}>인분</Text>
                <View style={[ui.row, { gap: 4 }]}>
                  <Button
                    small
                    secondary
                    disabled={settings.servings <= 1}
                    onPress={() => updateSettings({ servings: settings.servings - 1 })}
                  >
                    −
                  </Button>
                  <Text style={[ui.label, { minWidth: 44, textAlign: 'center' }]}>
                    {settings.servings}인분
                  </Text>
                  <Button
                    small
                    secondary
                    disabled={settings.servings >= 6}
                    onPress={() => updateSettings({ servings: settings.servings + 1 })}
                  >
                    ＋
                  </Button>
                </View>
              </View>
              <View style={{ gap: 8 }}>
                <Text style={ui.label}>요리 종류</Text>
                <Choice
                  scroll
                  options={cuisineOptions}
                  value={settings.cuisine}
                  onChange={(cuisine) => updateSettings({ cuisine })}
                />
              </View>
              <Field
                label="보유 양념"
                placeholder="예: 소금, 식용유, 간장"
                value={pantryDraft}
                onChangeText={(text) => {
                  const names = parseIngredients(text);
                  if (!validateIngredientNames(names)) {
                    setNotice('양념은 60개까지, 이름은 40자 이내로 입력해주세요.');
                    return;
                  }
                  setPantryDraft(text);
                  updateSettings({ pantry: names });
                }}
              />
              {/* Diet and allergies have their own card in 마이페이지; here just what is active. */}
              <Pressable
                accessibilityRole="button"
                onPress={() => setTab('kitchen')}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={ui.label}>식단 · 알레르기</Text>
                  <Text style={ui.muted} numberOfLines={2}>
                    {[
                      settings.diet && settings.diet !== 'none'
                        ? dietOptions.find((o) => o.value === settings.diet)?.label
                        : '',
                      settings.excluded.length ? `${settings.excluded.join(', ')} 제외` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ') || '등록 안 함 · 비건이나 알레르기를 설정할 수 있어요'}
                  </Text>
                </View>
                <Text style={{ color: colors.green, fontSize: 14, fontWeight: '600' }}>설정</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.green} />
              </Pressable>
              <View style={{ gap: 8 }}>
                <Text style={ui.label}>추가로 사도 되는 재료</Text>
                <Choice
                  options={[
                    { value: 0, label: '없음' },
                    { value: 2, label: '2개' },
                    { value: 5, label: '5개' },
                    { value: 10, label: '10개' },
                  ]}
                  value={settings.maxExtraIngredients}
                  onChange={(maxExtraIngredients) => updateSettings({ maxExtraIngredients })}
                />
              </View>
              <View style={{ gap: 8 }}>
                <Text style={ui.label}>한 번에 추천받을 메뉴</Text>
                <Choice
                  options={[
                    { value: 3, label: '3개' },
                    { value: 6, label: '6개' },
                    { value: 12, label: '12개' },
                  ]}
                  value={settings.resultCount}
                  onChange={(resultCount) => updateSettings({ resultCount })}
                />
              </View>
              <Text style={[ui.muted, { fontSize: 12 }]}>
                복합 식품의 모든 성분을 판별하지는 못해요. 알레르기가 있다면 실제 제품의 원재료도
                확인해주세요.
              </Text>
            </View>
          )}
        </View>
      </View>
      {/* Buying what is missing is the last step of using the fridge, so the list closes the page. */}
      <View
        style={{ gap: 4, paddingHorizontal: 4, marginTop: 8 }}
        onLayout={(event) => {
          shoppingY.current = event.nativeEvent.layout.y;
          scrollToShopping();
        }}
      >
        <Text accessibilityRole="header" style={ui.heading}>
          장보기
        </Text>
        <Text style={ui.muted}>
          {openShopping.length
            ? `아직 살 재료 ${openShopping.length}개가 있어요.`
            : '만들 요리에 필요한 것만 챙겨요.'}
        </Text>
      </View>
      <ShoppingList />
      <VideoShopping />
      {aiEnabled === false && (
        <Text style={ui.muted}>
          공공데이터와 등록 레시피의 맞춤 검색은 사용할 수 있어요. AI 새 메뉴 제안·사진 인식·AI
          질문에는 서버의 OpenAI API 연결이 필요해요.
        </Text>
      )}
    </LayoutScrollView>
  );
}
