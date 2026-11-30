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

/** Email sign-up and sign-in. Hidden when the app was built without a Firebase project. */
export function AccountCard() {
  const account = useAccount();
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  if (!account.enabled) return null;

  async function run(work: () => Promise<void>, done = '') {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await work();
      setPassword('');
      setMessage(done);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (account.email)
    return (
      <View style={[ui.card, { gap: 12 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Ionicons name="person-circle-outline" size={28} color={colors.green} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={ui.label}>{account.email}</Text>
            <Text style={account.status === 'error' ? ui.error : ui.muted}>
              {STATUS[account.status]}
            </Text>
          </View>
        </View>
        <View style={ui.row}>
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
                  }, '탈퇴했어요. 이용해주셔서 감사합니다.')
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

  const signUp = mode === 'signUp';
  const valid = /^\S+@\S+\.\S+$/.test(email.trim()) && password.length >= 6;
  return (
    <View style={[ui.card, { gap: 12 }]}>
      <Text style={ui.label}>{signUp ? '회원가입' : '로그인'}</Text>
      <Text style={ui.muted}>
        로그인하면 냉장고 재료와 저장한 레시피, 요리 기록을 다른 기기에서도 이어서 볼 수 있어요.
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
        label={signUp ? '비밀번호 (6자 이상)' : '비밀번호'}
        secureTextEntry
        autoCapitalize="none"
        autoComplete={signUp ? 'new-password' : 'current-password'}
        value={password}
        onChangeText={setPassword}
      />
      {!!error && <Text style={ui.error}>{error}</Text>}
      {!!message && <Text style={ui.muted}>{message}</Text>}
      <View style={ui.row}>
        <Button
          small
          busy={busy}
          disabled={!valid || busy}
          onPress={() =>
            void run(() =>
              signUp ? account.signUp(email, password) : account.signIn(email, password),
            )
          }
        >
          {signUp ? '가입하기' : '로그인'}
        </Button>
        <Button
          small
          ghost
          disabled={busy}
          onPress={() => {
            setMode(signUp ? 'signIn' : 'signUp');
            setError('');
            setMessage('');
          }}
        >
          {signUp ? '이미 계정이 있어요' : '처음이에요 · 회원가입'}
        </Button>
        {!signUp && (
          <Button
            small
            ghost
            disabled={busy || !/^\S+@\S+\.\S+$/.test(email.trim())}
            onPress={() =>
              void run(
                () => account.resetPassword(email),
                '비밀번호 재설정 메일을 보냈어요. 메일함을 확인해주세요.',
              )
            }
          >
            비밀번호 찾기
          </Button>
        )}
      </View>
    </View>
  );
}
