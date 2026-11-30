import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRecipeBrowser } from '../state/AppProvider';
import { Button, Field } from './ui';
import { colors, radius, ui } from '../theme';
import { daysUntil } from '../recipeTools';
import { groupByShelf, ingredientInfo } from '../ingredientInfo';
import type { Stock } from '../types';

export const localToday = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

/** D-day state of a stock row: expired, urgent (≤ 3 days), this week, later, or no date. */
export function freshness(item: Stock | undefined, today: string) {
  if (!item?.expires) return null;
  if (item.expires < today)
    return {
      label: '지남',
      tone: colors.muted,
      urgent: true,
      soon: true,
      days: -1,
      words: '지났어요',
    };
  const days = daysUntil(item.expires, today);
  return {
    label: days === 0 ? 'D-DAY' : `D-${days}`,
    tone: days <= 3 ? colors.danger : days <= 7 ? colors.amber : colors.green,
    urgent: days <= 3,
    soon: days <= 7,
    days,
    words: days === 0 ? '오늘까지' : days === 1 ? '내일까지' : `${days}일 남음`,
  };
}

/**
 * Home's peek into the fridge: one scrollable row of small emoji tiles, ingredients
 * that need using soon first. Tapping anywhere goes to the 내 냉장고 tab.
 */
export function FridgeStrip({
  names,
  stock,
  onOpen,
}: {
  names: string[];
  stock: Stock[];
  onOpen: () => void;
}) {
  const today = localToday();
  const items = names
    .map((name) => {
      const fresh = freshness(
        stock.find((row) => row.name === name),
        today,
      );
      return { name, emoji: ingredientInfo(name).emoji, fresh };
    })
    // Urgent first (stable sort keeps the user's order otherwise).
    .sort((a, b) => Number(!!b.fresh?.urgent) - Number(!!a.fresh?.urgent));
  const urgent = items.filter((item) => item.fresh?.urgent).length;
  return (
    <View style={{ gap: 8 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`내 냉장고 재료 ${names.length}개 관리하기`}
        onPress={onOpen}
        hitSlop={6}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
      >
        <Text style={{ fontSize: 15 }}>🧊</Text>
        <Text style={[ui.label, { flex: 1 }]}>
          내 냉장고 {names.length}개
          {urgent ? (
            <Text style={{ color: colors.danger, fontWeight: '600' }}>
              {' '}
              · 곧 써야 할 재료 {urgent}개
            </Text>
          ) : null}
        </Text>
        <Text style={{ color: colors.muted, fontSize: 13 }}>관리</Text>
        <Ionicons name="chevron-forward" size={14} color={colors.muted} />
      </Pressable>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6, paddingTop: 6, paddingRight: 4 }}
      >
        {items.map((item) => (
          <Pressable
            key={item.name}
            accessibilityRole="button"
            accessibilityLabel={`${item.name}${item.fresh ? ` 소비기한 ${item.fresh.label}` : ''}`}
            onPress={onOpen}
            style={[s.mini, item.fresh?.urgent && { borderColor: item.fresh.tone }]}
          >
            {item.fresh?.urgent && (
              <View style={[s.badge, { backgroundColor: item.fresh.tone }]}>
                <Text style={s.badgeText}>{item.fresh.label}</Text>
              </View>
            )}
            <Text style={s.miniEmoji}>{item.emoji}</Text>
            <Text style={s.miniName} numberOfLines={1}>
              {item.name}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

/**
 * "Use first", like the door shelf where things that must go soon are kept: the ingredients
 * closest to their date, a line from the cook and one tap to find a dish that uses them.
 */
function DoorShelf({ names, stock }: { names: string[]; stock: Stock[] }) {
  const app = useRecipeBrowser();
  const today = localToday();
  const items = names
    .map((name) => {
      const row = stock.find((entry) => entry.name === name);
      return { name, row, fresh: freshness(row, today), emoji: ingredientInfo(name).emoji };
    })
    .filter((item) => item.fresh?.soon)
    .sort((a, b) => (a.row!.expires < b.row!.expires ? -1 : 1))
    .slice(0, 3);
  if (!items.length) return null;
  const usable = items.find((item) => item.fresh!.days >= 0);
  const expired = items.find((item) => item.fresh!.days < 0);
  const line = usable
    ? `${usable.name}부터 써볼까요? ${usable.fresh!.days <= 1 ? '오늘 메뉴로 딱이에요.' : '이번 주 안에 쓰면 좋아요.'}`
    : `${expired!.name}은 소비기한이 지났어요. 상태를 먼저 확인해 주세요.`;
  return (
    <View style={s.door}>
      <Text style={[ui.label, { color: '#14532D' }]}>🚪 먼저 쓸 재료</Text>
      <Text style={{ fontSize: 13.5, lineHeight: 20, color: '#166534' }}>{line}</Text>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {items.map((item) => (
          <View key={item.name} style={s.doorItem}>
            <Text style={{ fontSize: 22 }}>{item.emoji}</Text>
            <Text style={s.doorName} numberOfLines={1}>
              {item.name}
            </Text>
            <Text style={[s.doorWhen, { color: item.fresh!.tone }]}>{item.fresh!.words}</Text>
          </View>
        ))}
      </View>
      {usable && (
        <Button
          small
          icon="sparkles-outline"
          busy={app.searching}
          onPress={() => void app.recommend(false, usable.name)}
        >
          {`${usable.name} 넣은 요리 찾기`}
        </Button>
      )}
    </View>
  );
}

/**
 * The fridge: the door shelf first, then calm chips by compartment. Colour only marks what is
 * close to its date (red within 3 days, amber this week); tapping a chip opens its editor.
 */
export function Fridge({
  names,
  stock,
  selected,
  onSelect,
}: {
  names: string[];
  stock: Stock[];
  selected: string;
  onSelect: (name: string) => void;
}) {
  const today = localToday();
  if (!names.length)
    return (
      <View style={[s.fridge, { alignItems: 'center', paddingVertical: 26, gap: 6 }]}>
        <Text style={{ fontSize: 40 }}>🧊</Text>
        <Text style={ui.label}>냉장고가 비어 있어요</Text>
        <Text style={[ui.muted, { textAlign: 'center' }]}>
          재료를 적거나 사진을 찍으면 여기 칸칸이 채워져요.
        </Text>
      </View>
    );
  return (
    <View style={{ gap: 10 }}>
      <DoorShelf names={names} stock={stock} />
      <View style={s.fridge}>
        {groupByShelf(names).map((shelf, index) => (
          <View key={shelf.id} style={[s.shelf, index > 0 && s.shelfLine]}>
            <Text style={s.shelfLabel}>
              {shelf.label} <Text style={{ color: colors.muted }}>{shelf.items.length}</Text>
            </Text>
            <View style={s.chips}>
              {shelf.items.map((item) => {
                const row = stock.find((entry) => entry.name === item.name);
                const fresh = freshness(row, today);
                const active = selected === item.name;
                return (
                  <Pressable
                    key={item.name}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.name}${row ? ` ${row.quantity}${row.unit}` : ''}${fresh ? ` 소비기한 ${fresh.words}` : ''}. 눌러서 수정`}
                    aria-selected={active}
                    onPress={() => onSelect(active ? '' : item.name)}
                    style={[s.chip, active && s.chipActive]}
                  >
                    <View style={s.chipEmoji}>
                      <Text style={{ fontSize: 15, lineHeight: 20 }}>{item.emoji}</Text>
                    </View>
                    <Text style={s.chipName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    {!!row && (
                      <Text style={s.chipQty}>
                        {row.quantity}
                        {row.unit}
                      </Text>
                    )}
                    {fresh?.soon && <View style={[s.dot, { backgroundColor: fresh.tone }]} />}
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Quantity / expiry editor for the tile that was tapped, plus "take it out". */
export function StockEditor({ name, onClose }: { name: string; onClose: () => void }) {
  const app = useRecipeBrowser();
  const stock = app.settings.stock || [];
  const item = stock.find((row) => row.name === name);
  const [qty, setQty] = useState(item ? String(item.quantity) : '');
  const [unit, setUnit] = useState(item?.unit || '개');
  const [date, setDate] = useState(item?.expires || '');
  const [error, setError] = useState('');
  const { emoji } = ingredientInfo(name);
  function save() {
    const day = date && new Date(date + 'T12:00:00Z');
    if (
      !/^\d+(\.\d{1,3})?$/.test(qty) ||
      Number(qty) <= 0 ||
      Number(qty) > 100000 ||
      !unit.trim() ||
      (day &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          !Number.isFinite(day.getTime()) ||
          day.toISOString().slice(0, 10) !== date))
    ) {
      setError('양수인 수량, 단위와 올바른 날짜(YYYY-MM-DD)를 입력해주세요.');
      return;
    }
    app.updateSettings({
      stock: [
        ...stock.filter((row) => row.name !== name),
        { name, quantity: Number(qty), unit: unit.trim(), expires: date },
      ],
    });
    onClose();
  }
  function remove() {
    app.updateSettings({
      ingredients: app.settings.ingredients.filter((x) => x !== name),
      stock: stock.filter((row) => row.name !== name),
    });
    onClose();
  }
  return (
    <View style={s.editor}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ fontSize: 24 }}>{emoji}</Text>
        <Text style={[ui.label, { flex: 1, fontSize: 16 }]} numberOfLines={1}>
          {name}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="닫기"
          hitSlop={8}
          onPress={onClose}
        >
          <Ionicons name="close" size={20} color={colors.muted} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="수량" keyboardType="decimal-pad" value={qty} onChangeText={setQty} />
        </View>
        <View style={{ width: 90 }}>
          <Field label="단위" maxLength={12} value={unit} onChangeText={setUnit} />
        </View>
      </View>
      <Field label="소비기한 (선택)" placeholder="YYYY-MM-DD" value={date} onChangeText={setDate} />
      {!!error && <Text style={ui.error}>{error}</Text>}
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Button small onPress={save}>
          저장
        </Button>
        {!!item?.expires && (
          <Button
            small
            secondary
            disabled={app.searching}
            onPress={() => void app.recommend(false, name)}
          >
            이 재료 먼저 쓰기
          </Button>
        )}
        <View style={{ flex: 1 }} />
        <Button small ghost icon="trash-outline" onPress={remove}>
          빼기
        </Button>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  fridge: {
    backgroundColor: '#EEF5F9',
    borderRadius: radius.card - 4,
    borderWidth: 1,
    borderColor: '#DCE8EF',
    padding: 10,
  },
  shelf: { gap: 8, paddingVertical: 8 },
  shelfLine: { borderTopWidth: 3, borderTopColor: '#DCE8EF' },
  shelfLabel: { fontSize: 12.5, fontWeight: '600', color: colors.sub, paddingLeft: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 5,
    paddingLeft: 5,
    paddingRight: 10,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  chipActive: { borderColor: colors.green, backgroundColor: colors.light },
  chipEmoji: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipName: { fontSize: 13.5, color: colors.ink, fontWeight: '600', maxWidth: 110 },
  chipQty: { fontSize: 12, color: colors.muted },
  dot: { width: 7, height: 7, borderRadius: 4 },
  door: { gap: 10, padding: 14, borderRadius: radius.card - 4, backgroundColor: '#EAF6EE' },
  doorItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  doorName: { fontSize: 13, color: colors.ink, fontWeight: '600', maxWidth: '90%' },
  doorWhen: { fontSize: 11.5, fontWeight: '600' },
  // Four per row on a phone: 4 × 23% + 3 gaps fits the shelf.
  tile: {
    width: '23%',
    // On the wider PC page, more tiles per row instead of stretched tiles.
    maxWidth: 96,
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 6,
    paddingHorizontal: 4,
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  tileActive: { borderColor: colors.green, backgroundColor: colors.light },
  mini: {
    width: 62,
    alignItems: 'center',
    paddingTop: 6,
    paddingBottom: 5,
    backgroundColor: '#EEF5F9',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  miniEmoji: { fontSize: 24, lineHeight: 30, height: 30, textAlign: 'center' },
  miniName: { fontSize: 12, color: colors.ink, maxWidth: 56 },
  tileEmoji: { fontSize: 28, lineHeight: 34, height: 34, textAlign: 'center' },
  tileName: { fontSize: 12.5, color: colors.ink, fontWeight: '600', maxWidth: '100%' },
  // Fixed height so tiles with and without a quantity line up.
  tileQty: { fontSize: 11, lineHeight: 16, height: 16, color: colors.muted },
  badge: {
    position: 'absolute',
    top: -6,
    right: -4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 8,
    zIndex: 1,
  },
  badgeText: { color: 'white', fontSize: 10, fontWeight: '700' },
  editor: {
    gap: 10,
    padding: 12,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
});
