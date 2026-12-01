import React, { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Sheet } from './ui';
import { DishPhoto } from './DishPhoto';
import { Stars } from './RecipeFeedback';
import { useKitchen } from '../state/AppProvider';
import { cookStats, localToday, recentDays, shiftDate } from '../recipeTools';
import { colors, ui } from '../theme';
import type { CookLog as Log } from '../types';

const WEEKDAYS = '일월화수목금토';
function dayLabel(date: string) {
  const day = new Date(date + 'T00:00:00Z');
  return {
    month: `${day.getUTCFullYear()}년 ${day.getUTCMonth() + 1}월`,
    day: day.getUTCDate(),
    weekday: WEEKDAYS[day.getUTCDay()] ?? '',
  };
}

/** One entry of the diary: the dish photo first, then what it was and how it went. */
function Entry({ log, onOpen }: { log: Log; onOpen: () => void }) {
  const when = dayLabel(log.date);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${log.date} ${log.name} 기록 보기`}
      onPress={onOpen}
      style={({ pressed }) => [s.entry, pressed && { opacity: 0.7 }]}
    >
      <View style={s.date}>
        <Text style={s.dateDay}>{when.day}</Text>
        <Text style={s.dateWeek}>{when.weekday}</Text>
      </View>
      {log.photo ? (
        <Image source={{ uri: log.photo }} style={s.thumb} resizeMode="cover" />
      ) : (
        <View style={[s.thumb, s.thumbEmpty]}>
          <Text style={{ fontSize: 26 }}>🍳</Text>
        </View>
      )}
      <View style={{ flex: 1, gap: 3, minWidth: 0 }}>
        <Text style={ui.label} numberOfLines={1}>
          {log.name}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {log.rating > 0 ? (
            <Stars value={log.rating} size={13} />
          ) : (
            <Text style={[ui.muted, { fontSize: 12 }]}>별점 없음</Text>
          )}
          <Text style={[ui.muted, { fontSize: 12 }]}>· {log.servings}인분</Text>
        </View>
        {log.memo ? (
          <Text style={s.memo} numberOfLines={2}>
            {log.memo}
          </Text>
        ) : (
          <Text style={[ui.muted, { fontSize: 13 }]}>눌러서 한 줄 후기를 남겨요</Text>
        )}
      </View>
    </Pressable>
  );
}

/** The full entry, where the rating, review and photo can still be changed. */
function EntrySheet({ log, onClose }: { log: Log; onClose: () => void }) {
  const app = useKitchen();
  const [rating, setRating] = useState(log.rating);
  const [memo, setMemo] = useState(log.memo);
  const [photo, setPhoto] = useState(log.photo);
  const [date, setDate] = useState(log.date);
  const [confirm, setConfirm] = useState(false);
  const today = localToday();
  const recipe = app.saved.find((r) => r.id === log.recipeId);
  const when = dayLabel(date);
  const changed =
    rating !== log.rating || memo.trim() !== log.memo || photo !== log.photo || date !== log.date;
  return (
    <Sheet visible title="요리 기록" onClose={onClose} contentKey={log.id}>
      <View style={{ gap: 16 }}>
        <View style={{ gap: 2 }}>
          <Text style={[ui.heading, { fontSize: 22 }]}>{log.name}</Text>
          <Text style={ui.muted}>
            {log.servings}인분
            {log.calories ? ` · 1인분 약 ${log.calories}kcal` : ''}
          </Text>
        </View>
        {/* The day it was cooked, for a log saved later or on the wrong day. Never in the future. */}
        <View style={{ gap: 6 }}>
          <Text style={ui.label}>요리한 날</Text>
          <View style={s.dateRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="하루 전으로"
              hitSlop={6}
              onPress={() => setDate(shiftDate(date, -1))}
              style={s.dateStep}
            >
              <Ionicons name="chevron-back" size={20} color={colors.green} />
            </Pressable>
            <Text style={[ui.label, { flex: 1, textAlign: 'center' }]}>
              {when.month} {when.day}일 {when.weekday}요일
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="하루 뒤로"
              aria-disabled={date >= today}
              disabled={date >= today}
              hitSlop={6}
              onPress={() => setDate(shiftDate(date, 1))}
              style={[s.dateStep, date >= today && { opacity: 0.3 }]}
            >
              <Ionicons name="chevron-forward" size={20} color={colors.green} />
            </Pressable>
          </View>
          <View style={ui.row}>
            {[
              { label: '오늘', value: today },
              { label: '어제', value: shiftDate(today, -1) },
              { label: '일주일 전', value: shiftDate(today, -7) },
            ].map((option) => (
              <Button
                key={option.label}
                small
                secondary={date !== option.value}
                onPress={() => setDate(option.value)}
              >
                {option.label}
              </Button>
            ))}
          </View>
        </View>
        <DishPhoto photo={photo} onChange={setPhoto} onError={app.setNotice} />
        <View style={{ gap: 6 }}>
          <Text style={ui.label}>만족도</Text>
          <Stars value={rating} onChange={setRating} size={30} />
        </View>
        <View style={{ gap: 6 }}>
          <Text style={ui.label}>후기</Text>
          <TextInput
            multiline
            maxLength={300}
            value={memo}
            onChangeText={setMemo}
            accessibilityLabel="후기"
            placeholder="맛은 어땠나요? 다음에 바꿔볼 점, 같이 먹은 사람 등"
            placeholderTextColor={colors.muted}
            style={[ui.input, { minHeight: 110, textAlignVertical: 'top', lineHeight: 22 }]}
          />
          <Text style={[ui.muted, { fontSize: 12, textAlign: 'right' }]}>{memo.length}/300</Text>
        </View>
        <Button
          icon="checkmark-outline"
          disabled={!changed}
          onPress={() => {
            app.updateLog(log.id, { rating, memo, photo, date });
            app.setNotice('요리 기록을 고쳤어요.');
            onClose();
          }}
        >
          저장하기
        </Button>
        {recipe && (
          <Button
            secondary
            icon="book-outline"
            onPress={() => {
              onClose();
              app.setTab('saved');
            }}
          >
            저장한 레시피에서 다시 보기
          </Button>
        )}
        {confirm ? (
          <View style={s.confirm}>
            <Text style={ui.label}>이 기록을 지울까요? 되돌릴 수 없어요.</Text>
            <View style={ui.row}>
              <Button
                small
                onPress={() => {
                  app.removeLog(log.id);
                  onClose();
                }}
              >
                지우기
              </Button>
              <Button small ghost onPress={() => setConfirm(false)}>
                취소
              </Button>
            </View>
          </View>
        ) : (
          <Button ghost icon="trash-outline" onPress={() => setConfirm(true)}>
            기록 삭제
          </Button>
        )}
      </View>
    </Sheet>
  );
}

/** 마이페이지's cooking diary: this week at a glance, then each dish by month with its photo. */
export function CookingLog() {
  const app = useKitchen();
  const today = localToday();
  const stats = cookStats(app.logs, today);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const week = recentDays(app.logs, today);
  const shown = all ? app.logs : app.logs.slice(0, 5);
  const months: { month: string; logs: Log[] }[] = [];
  for (const log of shown) {
    const month = dayLabel(log.date).month;
    const last = months[months.length - 1];
    if (last?.month === month) last.logs.push(log);
    else months.push({ month, logs: [log] });
  }
  const opened = app.logs.find((log) => log.id === open);
  const tiles = [
    { label: '이번 달', value: `${stats.month}번` },
    { label: '평균 만족도', value: stats.average ? `★ ${stats.average}` : '-' },
    { label: '가장 많이 만든', value: stats.favorite?.name || '-' },
  ];
  return (
    <View style={[ui.card, { gap: 16 }]}>
      <View style={{ gap: 2 }}>
        <Text style={ui.heading}>요리 기록</Text>
        <Text style={ui.muted}>
          {app.logs.length
            ? `지금까지 ${stats.total}번 요리했어요`
            : '완성한 요리와 나의 만족도를 차곡차곡 모아요.'}
        </Text>
      </View>
      {app.logs.length > 0 && (
        <View style={s.tiles}>
          {tiles.map((tile, index) => (
            <View
              key={tile.label}
              style={[s.tile, index > 0 && { borderLeftWidth: 1, borderLeftColor: colors.line }]}
            >
              <Text style={s.tileValue} numberOfLines={1}>
                {tile.value}
              </Text>
              <Text style={[ui.muted, { fontSize: 12 }]} numberOfLines={1}>
                {tile.label}
              </Text>
            </View>
          ))}
        </View>
      )}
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
            레시피의 조리 순서를 따라가고 ‘요리 완성’을 누르면 사진과 후기를 남길 수 있어요.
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
      {months.map((group) => (
        <View key={group.month} style={{ gap: 8 }}>
          <Text style={s.month}>{group.month}</Text>
          {group.logs.map((log) => (
            <Entry key={log.id} log={log} onOpen={() => setOpen(log.id)} />
          ))}
        </View>
      ))}
      {app.logs.length > 5 && (
        <Button small secondary onPress={() => setAll((value) => !value)}>
          {all ? '최근 기록만 보기' : `기록 ${app.logs.length}개 모두 보기`}
        </Button>
      )}
      {opened && <EntrySheet key={opened.id} log={opened} onClose={() => setOpen(null)} />}
    </View>
  );
}

const s = StyleSheet.create({
  tiles: {
    flexDirection: 'row',
    backgroundColor: colors.fill,
    borderRadius: 14,
    paddingVertical: 12,
  },
  tile: { flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 6 },
  tileValue: { fontSize: 16, fontWeight: '800', color: colors.ink },
  month: { fontSize: 13, fontWeight: '700', color: colors.sub, paddingHorizontal: 2 },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  date: { width: 30, alignItems: 'center' },
  dateDay: { fontSize: 18, fontWeight: '800', color: colors.ink },
  dateWeek: { fontSize: 12, color: colors.muted },
  thumb: { width: 64, height: 64, borderRadius: 12, backgroundColor: colors.fill },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  memo: { fontSize: 14, lineHeight: 20, color: colors.sub },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  dateStep: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.light,
  },
  confirm: { gap: 8, padding: 12, borderRadius: 14, backgroundColor: '#FEF3F2' },
  empty: {
    alignItems: 'center',
    gap: 8,
    padding: 16,
    backgroundColor: colors.fill,
    borderRadius: 14,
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
