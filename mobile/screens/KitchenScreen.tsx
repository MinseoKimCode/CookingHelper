import { AccountCard } from '../components/AccountCard';
import { CookingLog } from '../components/CookLog';
import { DataBackup } from '../components/DataBackup';
import { DietSettings } from '../components/DietSettings';
import { ModerationPanel } from '../components/ModerationPanel';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LayoutScrollView } from '../components/LayoutScrollView';
import { SectionCover } from '../components/SectionCover';
import { Button } from '../components/ui';
import { useApp, useKitchen } from '../state/AppProvider';
import { cookStats, localToday } from '../recipeTools';
import { LEGAL, openLegal } from '../legal';
import { colors, ui } from '../theme';
import { dietOptions } from '../types';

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
  const diet = dietOptions.find((option) => option.value === (app.settings.diet || 'none'));
  const excluded = app.settings.excluded;
  return (
    <LayoutScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={ui.page}>
      <SectionCover title="마이페이지" detail="내 요리 기록과 식단 설정을 한곳에서." />
      <ProfileHeader />
      {/* Recommending lives on 홈 and 내 냉장고; this page leads with what was cooked. */}
      <View style={[s.sectionHeading, { marginTop: 4 }]}>
        <Text accessibilityRole="header" style={ui.heading}>
          내가 만든 한 끼
        </Text>
        <Text style={ui.muted}>어떤 요리가 좋았는지 돌아보고 다음에도 만들어 보세요.</Text>
      </View>
      <CookingLog />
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
      {/* Sign-out and account deletion come last, below everything used day to day. */}
      <AccountCard />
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
});
