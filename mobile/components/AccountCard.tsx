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
  photos: '기록은 계정에 저장했어요. 요리 사진은 아직 이 기기에만 있어요.',
  error: '계정에 저장하지 못했어요. 기기에는 남아 있어요.',
};
const EMAIL = /^\S+@\S+\.\S+$/;

/**
 * The signed-in account on 마이페이지: sync state, sign-out and account deletion. A guest sees
 * how to keep their kitchen (turn it into an email account) and that leaving loses it.
 */
export function AccountCard() {
  const account = useAccount();
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [mode, setMode] = useState<'none' | 'delete' | 'upgrade' | 'leave'>('none');
  if (!account.enabled || (!account.email && !account.guest)) return null;
  const guest = account.guest;

  async function run(work: () => Promise<void>, done = '') {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await work();
      setPassword('');
      setConfirm('');
      setMode('none');
      setMessage(done);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const close = () => {
    setMode('none');
    setPassword('');
    setConfirm('');
    setError('');
  };
  const upgradeReady =
    EMAIL.test(email.trim()) && password.length >= 6 && confirm === password && !busy;

  return (
    <View style={[ui.card, { gap: 12 }]}>
      {/* Buttons sit beside the account; on a narrow phone they wrap under it. */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <View
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 200 }}
        >
          <Ionicons
            name={guest ? 'person-outline' : 'person-circle-outline'}
            size={28}
            color={guest ? colors.muted : colors.green}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={ui.label} numberOfLines={1}>
              {guest ? '게스트로 이용 중' : account.email}
            </Text>
            <Text style={account.status === 'error' ? ui.error : ui.muted}>
              {guest && account.status !== 'error' && account.status !== 'photos'
                ? '기록이 이 기기에만 이어져요. 계정을 만들면 다른 기기에서도 볼 수 있어요.'
                : STATUS[account.status]}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto' }}>
          {account.status === 'error' && (
            <Button small secondary onPress={account.retry}>
              다시 저장
            </Button>
          )}
          {guest ? (
            <Button small disabled={busy} onPress={() => setMode('upgrade')}>
              계정 만들기
            </Button>
          ) : (
            <Button
              small
              ghost
              busy={busy && mode === 'none'}
              disabled={busy}
              onPress={() => void run(account.signOut)}
            >
              로그아웃
            </Button>
          )}
          {mode === 'none' && (
            <Button small ghost disabled={busy} onPress={() => setMode(guest ? 'leave' : 'delete')}>
              {guest ? '게스트 끝내기' : '회원 탈퇴'}
            </Button>
          )}
        </View>
      </View>
      {!guest && (
        <Text style={ui.muted}>
          로그아웃하면 이 기기의 냉장고와 기록이 비워지고, 계정에 남아요.
        </Text>
      )}

      {mode === 'upgrade' && (
        <View style={{ gap: 10 }}>
          <Text style={ui.text}>
            지금까지의 냉장고·레시피·요리 기록과 커뮤니티 글을 그대로 가지고 계정이 돼요.
          </Text>
          <Field
            label="이메일"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
          <Field
            label="비밀번호 (6자 이상)"
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
            value={password}
            onChangeText={setPassword}
          />
          <Field
            label="비밀번호 확인"
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
            value={confirm}
            onChangeText={setConfirm}
          />
          {!!confirm && confirm !== password && (
            <Text style={ui.error}>비밀번호가 서로 달라요.</Text>
          )}
          <View style={ui.row}>
            <Button
              small
              busy={busy}
              disabled={!upgradeReady}
              onPress={() =>
                void run(
                  () => account.upgrade(email, password),
                  '계정을 만들었어요. 이제 다른 기기에서도 이 이메일로 로그인하면 이어서 쓸 수 있어요.',
                )
              }
            >
              계정 만들고 이어서 쓰기
            </Button>
            <Button small ghost disabled={busy} onPress={close}>
              취소
            </Button>
          </View>
        </View>
      )}

      {mode === 'leave' && (
        <View style={{ gap: 10 }}>
          <Text style={ui.error}>
            게스트는 다시 로그인할 방법이 없어서, 끝내면 이 기기의 냉장고·레시피·요리 기록과
            커뮤니티 글이 모두 지워져요. 남기고 싶다면 먼저 계정을 만들어 주세요.
          </Text>
          <View style={ui.row}>
            <Button small busy={busy} onPress={() => void run(() => account.deleteAccount(''))}>
              모두 지우고 끝내기
            </Button>
            <Button small secondary disabled={busy} onPress={() => setMode('upgrade')}>
              계정 만들기
            </Button>
            <Button small ghost disabled={busy} onPress={close}>
              취소
            </Button>
          </View>
        </View>
      )}

      {mode === 'delete' && (
        <View style={{ gap: 10 }}>
          <Text style={ui.error}>
            계정과 계정에 저장된 냉장고·레시피·요리 기록, 로그인해서 쓴 커뮤니티 글이 모두 삭제되고
            되돌릴 수 없어요.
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
              onPress={() => void run(() => account.deleteAccount(password))}
            >
              탈퇴하기
            </Button>
            <Button small ghost disabled={busy} onPress={close}>
              취소
            </Button>
          </View>
        </View>
      )}
      {!!error && <Text style={ui.error}>{error}</Text>}
      {!!message && <Text style={ui.muted}>{message}</Text>}
    </View>
  );
}
