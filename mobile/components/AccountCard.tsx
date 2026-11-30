import React, { useState } from 'react';
import { Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAccount, type SyncStatus } from '../state/AccountProvider';
import { colors, ui } from '../theme';
import { Button, Field } from './ui';

const STATUS: Record<SyncStatus, string> = {
  off: '',
  signedOut: '',
  syncing: '계정에 저장하는 중…',
  synced: '냉장고·저장한 레시피·요리 기록이 계정에 저장돼요.',
  error: '계정에 저장하지 못했어요. 기기에는 남아 있어요.',
};

/** The signed-in account on 마이페이지: sync state, sign-out and account deletion. */
export function AccountCard() {
  const account = useAccount();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  if (!account.enabled) return null;

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await work();
      setPassword('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (account.email)
    return (
      <View style={[ui.card, { gap: 12 }]}>
        {/* Buttons sit beside the account; on a narrow phone they wrap under it. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <View
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 200 }}
          >
            <Ionicons name="person-circle-outline" size={28} color={colors.green} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={ui.label} numberOfLines={1}>
                {account.email}
              </Text>
              <Text style={account.status === 'error' ? ui.error : ui.muted}>
                {STATUS[account.status]}
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto' }}>
            {account.status === 'error' && (
              <Button small secondary onPress={account.retry}>
                다시 저장
              </Button>
            )}
            <Button
              small
              ghost
              busy={busy && !deleting}
              disabled={busy}
              onPress={() => void run(account.signOut)}
            >
              로그아웃
            </Button>
            {!deleting && (
              <Button small ghost disabled={busy} onPress={() => setDeleting(true)}>
                회원 탈퇴
              </Button>
            )}
          </View>
        </View>
        <Text style={ui.muted}>
          로그아웃하면 이 기기의 냉장고와 기록이 비워지고, 계정에 남아요.
        </Text>
        {deleting && (
          <View style={{ gap: 10 }}>
            <Text style={ui.error}>
              계정과 계정에 저장된 냉장고·레시피·요리 기록이 모두 삭제되고 되돌릴 수 없어요.
            </Text>
            <Field
              label="비밀번호 확인"
              secureTextEntry
              autoCapitalize="none"
              value={password}
              onChangeText={setPassword}
            />
            <View style={ui.row}>
              <Button
                small
                busy={busy}
                disabled={!password || busy}
                onPress={() =>
                  void run(async () => {
                    await account.deleteAccount(password);
                    setDeleting(false);
                  })
                }
              >
                탈퇴하기
              </Button>
              <Button
                small
                ghost
                disabled={busy}
                onPress={() => {
                  setDeleting(false);
                  setPassword('');
                  setError('');
                }}
              >
                취소
              </Button>
            </View>
          </View>
        )}
        {!!error && <Text style={ui.error}>{error}</Text>}
      </View>
    );

  // Signed out, the whole app shows the sign-in screen (LoginScreen) instead.
  return null;
}
