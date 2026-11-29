import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../state/AppProvider';
import { Button, Choice } from './ui';
import { colors, radius, ui } from '../theme';
import { dietOptions, mergeIngredientNames, parseIngredients } from '../types';

/** Korean labelled allergens (식약처 알레르기 유발물질 표시 대상), the names recipes are tagged with. */
export const allergenOptions: { value: string; label: string }[] = [
  { value: '난류', label: '달걀(난류)' },
  { value: '우유', label: '우유' },
  { value: '밀', label: '밀' },
  { value: '대두', label: '대두(콩)' },
  { value: '땅콩', label: '땅콩' },
  { value: '호두', label: '호두' },
  { value: '잣', label: '잣' },
  { value: '메밀', label: '메밀' },
  { value: '새우', label: '새우' },
  { value: '게', label: '게' },
  { value: '오징어', label: '오징어' },
  { value: '조개류', label: '조개류' },
  { value: '고등어', label: '고등어' },
  { value: '돼지고기', label: '돼지고기' },
  { value: '쇠고기', label: '쇠고기' },
  { value: '닭고기', label: '닭고기' },
  { value: '복숭아', label: '복숭아' },
  { value: '토마토', label: '토마토' },
  { value: '아황산류', label: '아황산류' },
];
const allergenValues = new Set(allergenOptions.map((option) => option.value));

/**
 * 식단·알레르기: one place to set the diet and what to avoid. Everything chosen here is kept in
 * settings.diet / settings.excluded, which the server uses to drop unsuitable recipes from
 * browsing, rankings, related dishes, the menu pick and AI recommendations.
 */
export function DietSettings({ embedded = false }: { embedded?: boolean }) {
  const app = useApp();
  const excluded = app.settings.excluded;
  const others = excluded.filter((name) => !allergenValues.has(name));
  const [draft, setDraft] = useState('');
  function toggle(name: string) {
    app.updateSettings({
      excluded: excluded.includes(name) ? excluded.filter((x) => x !== name) : [...excluded, name],
    });
  }
  function addOthers() {
    const merged = mergeIngredientNames(excluded, parseIngredients(draft));
    if (!merged) {
      app.setNotice('제외 재료는 60개까지, 이름은 40자 이내로 입력해주세요.');
      return;
    }
    app.updateSettings({ excluded: merged });
    setDraft('');
  }
  const diet = app.settings.diet || 'none';
  const count = excluded.length;
  return (
    <View
      style={
        embedded
          ? { gap: 16, paddingTop: 12, borderTopWidth: 1, borderColor: colors.line }
          : ui.card
      }
    >
      <View style={{ gap: 2 }}>
        <Text style={ui.heading}>식단 · 알레르기</Text>
        <Text style={ui.muted}>
          {diet === 'none' && !count
            ? '등록하면 둘러보기·추천·랭킹에서 맞지 않는 요리를 빼고 보여드려요.'
            : `${dietOptions.find((o) => o.value === diet)?.label}${count ? ` · ${count}가지 제외 중` : ''} — 맞지 않는 요리는 보이지 않아요.`}
        </Text>
      </View>

      <View style={{ gap: 8 }}>
        <Text style={ui.label}>식단</Text>
        <Choice
          options={dietOptions}
          value={diet}
          onChange={(value) => app.updateSettings({ diet: value })}
        />
        {(diet === 'vegan' || diet === 'vegetarian') && (
          <Text style={[ui.muted, { fontSize: 12 }]}>
            {diet === 'vegan'
              ? '비건 표시가 있는 요리만 보여요 (고기·해산물·달걀·유제품·꿀 제외).'
              : '채식·비건 표시가 있는 요리만 보여요 (고기·해산물 제외).'}
          </Text>
        )}
      </View>

      <View style={{ gap: 8 }}>
        <Text style={ui.label}>알레르기</Text>
        <View style={s.chips}>
          {allergenOptions.map((option) => {
            const on = excluded.includes(option.value);
            return (
              <Pressable
                key={option.value}
                accessibilityRole="checkbox"
                aria-checked={on}
                accessibilityLabel={`${option.label} 알레르기`}
                onPress={() => toggle(option.value)}
                style={[s.chip, on && s.chipOn]}
              >
                {on && <Ionicons name="close-circle" size={14} color={colors.danger} />}
                <Text style={[s.chipText, on && s.chipTextOn]}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={{ gap: 8 }}>
        <Text style={ui.label}>그 밖에 빼고 싶은 재료</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            style={[ui.input, { flex: 1, minWidth: 0 }]}
            accessibilityLabel="제외할 재료 입력"
            placeholder="예: 오이, 고수"
            placeholderTextColor={colors.muted}
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={addOthers}
            returnKeyType="done"
          />
          <Button icon="add" disabled={!draft.trim()} onPress={addOthers}>
            추가
          </Button>
        </View>
        {others.length > 0 && (
          <View style={s.chips}>
            {others.map((name) => (
              <Pressable
                key={name}
                accessibilityRole="button"
                accessibilityLabel={`${name} 제외 해제`}
                onPress={() => toggle(name)}
                style={[s.chip, s.chipOn]}
              >
                <Text style={[s.chipText, s.chipTextOn]}>{name}</Text>
                <Ionicons name="close" size={14} color={colors.danger} />
              </Pressable>
            ))}
          </View>
        )}
      </View>
      <Text style={[ui.muted, { fontSize: 12 }]}>
        레시피의 알레르기 표시와 재료 이름으로 걸러요. 복합 식품의 모든 성분을 판별하지는 못하니,
        알레르기가 있다면 실제 제품의 원재료도 확인해주세요.
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.chip,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  chipOn: { borderColor: '#F4B4AE', backgroundColor: '#FDECEA' },
  chipText: { fontSize: 13.5, color: colors.sub, fontWeight: '500' },
  chipTextOn: { color: colors.danger, fontWeight: '700' },
});
