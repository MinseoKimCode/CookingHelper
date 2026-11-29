import React, { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import type { Recipe } from '../types';
import { colors, ui } from '../theme';
import { Button } from './ui';

/** Traceable ingredient sums, never an AI-generated recipe nutrition total. */
export function NutritionCard({
  calculation,
  servings,
}: {
  calculation: NonNullable<Recipe['nutritionCalculation']>;
  servings: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const complete = calculation.status === 'complete';
  const divisor = complete ? Math.max(1, calculation.servings) : 1;
  const scale = complete ? 1 : servings / Math.max(1, calculation.servings);
  const value = (number: number) => Math.round((number / divisor) * scale * 10) / 10;
  const contribution = (number = 0) =>
    Math.round(((number * servings) / Math.max(1, calculation.servings)) * 100) / 100;
  return (
    <View style={ui.card}>
      <View style={{ gap: 4 }}>
        <Text style={ui.heading}>재료로 계산한 영양</Text>
        <Text style={ui.muted}>
          {complete ? '1인분 · 재료 합산 추정' : `전체 ${servings}인분 중 계산 가능한 재료의 소계`}
        </Text>
        {calculation.matched > 0 ? (
          <>
            <Text style={[ui.text, { color: colors.green }]}>
              약 {value(calculation.subtotal.calories)}kcal
            </Text>
            <Text style={ui.text}>
              탄수화물 {value(calculation.subtotal.carbs)}g · 단백질{' '}
              {value(calculation.subtotal.protein)}g
            </Text>
            <Text style={ui.text}>
              지방 {value(calculation.subtotal.fat)}g · 나트륨 {value(calculation.subtotal.sodium)}
              mg
            </Text>
          </>
        ) : (
          <Text style={ui.muted}>
            현재는 중량과 표준 식품이 연결된 재료가 없어 소계를 계산할 수 없어요.
          </Text>
        )}
      </View>
      {!complete && (
        <Text style={ui.error}>
          재료 {calculation.count}개 중 {calculation.matched}개만 계산됐어요. 이 소계는 한 끼 전체의
          영양정보가 아니에요.
        </Text>
      )}
      {calculation.missing.length > 0 && (
        <View style={{ gap: 3 }}>
          {calculation.missing.map((item, index) => (
            <Text key={`${item.name}-${index}`} style={ui.muted}>
              미포함 · {item.name}: {item.reason}
            </Text>
          ))}
        </View>
      )}
      <Button small ghost onPress={() => setExpanded((value) => !value)}>
        {expanded ? '계산 근거 접기' : '재료별 계산 근거 보기'}
      </Button>
      {expanded &&
        calculation.ingredients
          .filter((item) => item.status === 'matched')
          .map((item, index) => (
            <View
              key={`${item.name}-${index}`}
              style={{ gap: 2, paddingVertical: 6, borderTopWidth: 1, borderColor: colors.line }}
            >
              <Text style={ui.label}>
                {item.name} ·{' '}
                {Math.round(
                  (((item.grams || 0) * servings) / Math.max(1, calculation.servings)) * 10,
                ) / 10}
                g{item.weightEstimated ? ' (원본 표기를 이용한 추정 중량)' : ''}
              </Text>
              <Text style={ui.muted}>
                {item.foodName} · {item.foodCode}
              </Text>
              {item.weightReference && (
                <Text style={ui.muted}>
                  식약처 원본 환산 표기 {item.weightReference.samples}건 참고 · 예:{' '}
                  {item.weightReference.references[0]?.recipe}
                </Text>
              )}
              <Text style={ui.muted}>
                전체 분량 약{' '}
                {Math.round(
                  (((item.total?.calories || 0) * servings) / Math.max(1, calculation.servings)) *
                    10,
                ) / 10}
                kcal
              </Text>
              <Text style={ui.muted}>
                탄수화물 {contribution(item.total?.carbs)}g · 단백질{' '}
                {contribution(item.total?.protein)}g · 지방 {contribution(item.total?.fat)}g ·
                나트륨 {contribution(item.total?.sodium)}mg
              </Text>
            </View>
          ))}
      <Text style={[ui.muted, { fontSize: 12 }]}>
        가식부 100g당 표준 성분 × 재료 중량으로 계산했어요. 연결한 대표 식품은 실제 품종·제품과 다를
        수 있고, 조리 중 영양 손실·기름 흡수·국물이나 양념을 남기는 양은 반영하지 않았어요.
      </Text>
      <Button small ghost onPress={() => void Linking.openURL(calculation.source.url)}>
        {calculation.source.name}
      </Button>
      <Text style={[ui.muted, { fontSize: 11 }]}>{calculation.source.license}</Text>
    </View>
  );
}
