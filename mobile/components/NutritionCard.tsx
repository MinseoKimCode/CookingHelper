import React from 'react';
import { Text, View } from 'react-native';
import { MonsterSays } from './MonsterHelper';
import { colors, ui } from '../theme';
import { calorieSplit, dailyShare, nutritionTip, type Nutrition } from '../nutrition';

const tones = { carbs: '#F2B84B', protein: colors.green, fat: '#E58C6A' } as const;

function Row({
  label,
  value,
  share,
  warn,
}: {
  label: string;
  value: string;
  share?: number;
  warn?: boolean;
}) {
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={ui.text}>{label}</Text>
        <Text style={[ui.text, { fontVariant: ['tabular-nums'] }]}>
          {value}
          {share !== undefined && (
            <Text style={[ui.muted, warn && { color: colors.danger, fontWeight: '600' }]}>
              {`  하루의 ${share}%`}
            </Text>
          )}
        </Text>
      </View>
      {share !== undefined && (
        <View
          accessibilityRole="progressbar"
          accessibilityLabel={`${label} 하루 기준의 ${share}퍼센트`}
          style={{ height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: 'hidden' }}
        >
          <View
            style={{
              height: 6,
              width: `${Math.min(100, share)}%`,
              backgroundColor: warn ? colors.danger : colors.green,
            }}
          />
        </View>
      )}
    </View>
  );
}

/**
 * Per-serving nutrition in Hankki's style: plain rows against the daily reference,
 * a calorie split bar, and the monster pointing out the one thing worth acting on.
 */
export function NutritionCard({
  nutrition,
  calories,
  publicSource = false,
  sourceWeight,
}: {
  nutrition: Nutrition;
  calories?: number;
  publicSource?: boolean;
  sourceWeight?: string;
}) {
  const share = dailyShare(nutrition);
  const split = calorieSplit(nutrition);
  const tip = nutritionTip(nutrition);
  return (
    <View style={[ui.card, { gap: 12 }]}>
      <View
        style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}
      >
        <Text style={ui.label}>영양 정보</Text>
        <Text
          style={ui.muted}
        >{`${publicSource ? '원본 제공량' : '1인분'}${calories ? ` · ${calories}kcal` : ''}${publicSource ? '' : ' · 추정'}`}</Text>
      </View>
      <View style={{ gap: 6 }}>
        <View
          accessibilityLabel={`열량 비율 탄수화물 ${split.carbs}, 단백질 ${split.protein}, 지방 ${split.fat}퍼센트`}
          style={{ flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden' }}
        >
          {(['carbs', 'protein', 'fat'] as const).map((key) =>
            split[key] > 0 ? (
              <View key={key} style={{ flex: split[key], backgroundColor: tones[key] }} />
            ) : null,
          )}
        </View>
        <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
          {(
            [
              ['carbs', '탄수화물'],
              ['protein', '단백질'],
              ['fat', '지방'],
            ] as const
          ).map(([key, label]) => (
            <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tones[key] }} />
              <Text style={[ui.muted, { fontSize: 12 }]}>{`${label} ${split[key]}%`}</Text>
            </View>
          ))}
        </View>
      </View>
      <Row
        label="탄수화물"
        value={`${nutrition.carbs}g`}
        share={publicSource ? undefined : share.carbs}
      />
      <Row
        label="단백질"
        value={`${nutrition.protein}g`}
        share={publicSource ? undefined : share.protein}
      />
      <Row label="지방" value={`${nutrition.fat}g`} share={publicSource ? undefined : share.fat} />
      <Row
        label="나트륨"
        value={`${nutrition.sodium.toLocaleString()}mg`}
        share={publicSource ? undefined : share.sodium}
        warn={!publicSource && share.sodium >= 40}
      />
      {!publicSource && (
        <MonsterSays
          mood={tip.mood}
          size={64}
          title={tip.title}
          message={tip.message}
          tone="tint"
        />
      )}
      <Text style={[ui.muted, { fontSize: 11 }]}>
        {publicSource
          ? `식약처 원본에 제공된 수치예요.${sourceWeight ? ` 원본 1인분 중량: ${sourceWeight}g.` : ' 원본에 1인분 중량이 제공되지 않았어요.'} 인분 변경으로 환산하지 않으며, 재료 분량과 기준이 다를 수 있어요.`
          : '하루 기준은 성인 1일 영양성분 기준치(식약처)예요. AI가 재료와 분량으로 추정한 값이라 실제와 다를 수 있어요.'}
      </Text>
    </View>
  );
}
