import { AccountCard } from '../components/AccountCard';
import { DataBackup } from '../components/DataBackup';
import { DietSettings } from '../components/DietSettings';
import { ModerationPanel } from '../components/ModerationPanel';
import React, { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LayoutScrollView } from '../components/LayoutScrollView';
import { SectionCover } from '../components/SectionCover';
import { Button, Field } from '../components/ui';
import { useApp, useKitchen } from '../state/AppProvider';
import { api } from '../services/api';
import { useGuideActivity } from '../hooks/useGuideActivity';
import { cookStats, localToday, recentDays, shoppingText, storeSearchUrl } from '../recipeTools';
import { ingredientInfo } from '../ingredientInfo';
import { ingredientSet, uniqueIngredients } from '../ingredientNames';
import { LEGAL, openLegal } from '../legal';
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
        <Text style={ui.muted}>
          {app.logs.length
            ? `이번 달 ${stats.month}번 · ${facts.join(' · ')}`
            : '완성한 요리와 나의 만족도를 차곡차곡 모아요.'}
        </Text>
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
      {!app.logs.length && (
        <View style={s.empty}>
          <Text style={ui.label}>첫 요리를 기록해 볼까요?</Text>
          <Text style={[ui.muted, { textAlign: 'center' }]}>
            레시피의 조리 순서를 따라가고 ‘요리 완성’을 누르면 여기에 남아요.
          </Text>
          <Button
            small
            secondary
            onPress={() => app.setTab(app.saved.length ? 'saved' : 'recipes')}
          >
            {app.saved.length ? '저장한 레시피에서 시작하기' : '첫 요리 고르러 가기'}
          </Button>
        </View>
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

/** 마이페이지 header: who I am in the community, and my cooking at a glance. */
function ProfileHeader() {
  const { nickname, setNickname, logs, saved, settings, setTab } = useApp();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(nickname);
  const stats = cookStats(logs, localToday());
  function save() {
    setNickname(draft.trim().slice(0, 24));
    setEditing(false);
  }
  const tiles: { label: string; value: string; onPress?: () => void }[] = [
    { label: '만든 요리', value: `${stats.total}번` },
    { label: '저장한 레시피', value: `${saved.length}개`, onPress: () => setTab('saved') },
    {
      label: '냉장고 재료',
      value: `${settings.ingredients.length}개`,
      onPress: () => setTab('pantry'),
    },
    { label: '연속 요리', value: `${stats.streak}일` },
  ];
  return (
    <View style={[ui.card, { gap: 16 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={s.avatar}>
          <Text style={{ fontSize: 30 }}>🧑‍🍳</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          {editing ? (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <TextInput
                autoFocus
                accessibilityLabel="닉네임"
                value={draft}
                maxLength={24}
                onChangeText={setDraft}
                onSubmitEditing={save}
                placeholder="닉네임"
                placeholderTextColor={colors.muted}
                style={[ui.input, { flex: 1, minWidth: 0, minHeight: 40, paddingVertical: 8 }]}
              />
              <Button small onPress={save}>
                저장
              </Button>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="닉네임 바꾸기"
              onPress={() => {
                setDraft(nickname);
                setEditing(true);
              }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
            >
              <Text style={[ui.heading, { fontSize: 20 }]} numberOfLines={1}>
                {nickname || '한끼 요리사'}
              </Text>
              <Ionicons name="pencil" size={15} color={colors.muted} />
            </Pressable>
          )}
          <Text style={ui.muted}>
            {nickname
              ? '커뮤니티 글과 후기에 이 이름이 보여요'
              : '닉네임을 정하면 커뮤니티에서 쓰여요'}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {tiles.map((tile, index) => (
          <Pressable
            key={tile.label}
            accessibilityRole={tile.onPress ? 'button' : undefined}
            disabled={!tile.onPress}
            onPress={tile.onPress}
            style={[s.stat, index > 0 && { borderLeftWidth: 1, borderLeftColor: colors.line }]}
          >
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.ink }}>{tile.value}</Text>
            <Text style={[ui.muted, { fontSize: 12 }]} numberOfLines={1}>
              {tile.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function KitchenScreenContent() {
  const app = useKitchen();
  const [dietOpen, setDietOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const toBuy = (app.settings.shopping || []).filter((item) => !item.checked).length;
  const diet = dietOptions.find((option) => option.value === (app.settings.diet || 'none'));
  const excluded = app.settings.excluded;
  return (
    <LayoutScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={ui.page}>
      <SectionCover title="마이페이지" detail="내 요리 기록과 장보기, 식단 설정을 한곳에서." />
      <ProfileHeader />
      <AccountCard />
      {/* Recommending lives on 홈 and 내 냉장고; this page leads with what was cooked and what to buy. */}
      <View style={[s.sectionHeading, { marginTop: 4 }]}>
        <Text accessibilityRole="header" style={ui.heading}>
          내가 만든 한 끼
        </Text>
        <Text style={ui.muted}>어떤 요리가 좋았는지 돌아보고 다음에도 만들어 보세요.</Text>
      </View>
      <CookingLog />
      <View style={s.sectionHeading}>
        <Text accessibilityRole="header" style={ui.heading}>
          다음 장보기
        </Text>
        <Text style={ui.muted}>
          {toBuy ? `아직 살 재료 ${toBuy}개가 있어요.` : '만들 요리에 필요한 것만 챙겨요.'}
        </Text>
      </View>
      <ShoppingList />
      <VideoShopping />
      <View style={s.sectionHeading}>
        <Text accessibilityRole="header" style={ui.heading}>
          설정
        </Text>
      </View>
      <View style={ui.card}>
        <Pressable
          accessibilityRole="button"
          aria-expanded={dietOpen}
          accessibilityLabel="내 식단 · 알레르기 설정"
          onPress={() => setDietOpen((value) => !value)}
          style={s.settingRow}
        >
          <Ionicons name="leaf-outline" size={24} color={colors.green} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={ui.label}>내 식단 · 알레르기</Text>
            <Text style={ui.text}>{diet?.label || '제한 없음'}</Text>
            <Text style={ui.muted}>
              {excluded.length
                ? `${excluded.join(', ')} 제외`
                : '피해야 할 재료가 있다면 등록해 주세요.'}
            </Text>
          </View>
          <Ionicons
            name={dietOpen ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={colors.green}
          />
        </Pressable>
        {!dietOpen && (
          <Text style={ui.muted}>펼쳐서 변경하면 둘러보기와 추천에 바로 반영돼요.</Text>
        )}
        {dietOpen && <DietSettings embedded />}
      </View>
      <View style={ui.card}>
        <Pressable
          accessibilityRole="button"
          aria-expanded={backupOpen}
          onPress={() => setBackupOpen((value) => !value)}
          style={s.settingRow}
        >
          <Ionicons name="download-outline" size={22} color={colors.muted} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={ui.label}>주방 데이터 보관하기</Text>
            <Text style={ui.muted}>재료·저장한 레시피·요리 기록을 파일로 백업해요.</Text>
          </View>
          <Ionicons
            name={backupOpen ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={colors.muted}
          />
        </Pressable>
        {backupOpen && <DataBackup />}
      </View>
      {/* Admin-only, so it sits at the very bottom as a quiet link rather than its own card. */}
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16 }}>
        {(['terms', 'privacy'] as const).map((kind) => (
          <Pressable
            key={kind}
            accessibilityRole="link"
            onPress={() => openLegal(kind)}
            hitSlop={8}
          >
            <Text style={{ color: colors.muted, fontSize: 13, textDecorationLine: 'underline' }}>
              {LEGAL[kind].label}
            </Text>
          </Pressable>
        ))}
      </View>
      <ModerationPanel />
    </LayoutScrollView>
  );
}

export const KitchenScreen = React.memo(KitchenScreenContent);

const s = StyleSheet.create({
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.light,
  },
  stat: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 4 },
  sectionHeading: { gap: 4, paddingHorizontal: 4, marginTop: 16 },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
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
