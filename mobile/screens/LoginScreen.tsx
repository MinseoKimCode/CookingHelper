import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandLogo } from '../components/BrandLogo';
import { Button, Field } from '../components/ui';
import { useAccount } from '../state/AccountProvider';
import { LEGAL, openLegal } from '../legal';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, ui } from '../theme';

const EMAIL = /^\S+@\S+\.\S+$/;

/**
 * Shown instead of the app whenever accounts are on and nobody is signed in: on first launch,
 * after signing out and after deleting the account.
 */
export function LoginScreen() {
  const account = useAccount();
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  // Sign-up needs agreement to the terms and privacy policy, and age 14 or over (Korean law).
  const [agreed, setAgreed] = useState(false);
  const signUp = mode === 'signUp';
  const emailOk = EMAIL.test(email.trim());
  const mismatch = signUp && !!confirm && confirm !== password;
  const valid = emailOk && password.length >= 6 && (!signUp || (confirm === password && agreed));

  async function run(work: () => Promise<void>, done = '') {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await work();
      setMessage(done);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function submit() {
    if (!valid || busy) return;
    void run(() => (signUp ? account.signUp(email, password) : account.signIn(email, password)));
  }
  function switchMode() {
    setMode(signUp ? 'signIn' : 'signUp');
    setConfirm('');
    setError('');
    setMessage('');
  }

  return (
    <SafeAreaView style={s.root}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <View style={s.box}>
            <View style={{ alignItems: 'center', gap: 12, marginBottom: 8 }}>
              <BrandLogo />
              <Text style={[ui.title, { textAlign: 'center' }]}>
                {signUp ? '한끼 회원가입' : '냉장고 속 재료로\n오늘의 한 끼'}
              </Text>
              <Text style={[ui.muted, { textAlign: 'center' }]}>
                {signUp
                  ? '가입하면 냉장고 재료와 저장한 레시피가 계정에 보관돼요.'
                  : '로그인하고 내 냉장고와 레시피를 이어서 보세요.'}
              </Text>
            </View>
            <View style={[ui.card, { gap: 14 }]}>
              <Field
                label="이메일"
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                textContentType="emailAddress"
                value={email}
                onChangeText={setEmail}
                returnKeyType="next"
              />
              <Field
                label={signUp ? '비밀번호 (6자 이상)' : '비밀번호'}
                secureTextEntry
                autoCapitalize="none"
                autoComplete={signUp ? 'new-password' : 'current-password'}
                textContentType={signUp ? 'newPassword' : 'password'}
                value={password}
                onChangeText={setPassword}
                returnKeyType={signUp ? 'next' : 'go'}
                onSubmitEditing={signUp ? undefined : submit}
              />
              {signUp && (
                <Field
                  label="비밀번호 확인"
                  secureTextEntry
                  autoCapitalize="none"
                  autoComplete="new-password"
                  textContentType="newPassword"
                  value={confirm}
                  onChangeText={setConfirm}
                  returnKeyType="go"
                  onSubmitEditing={submit}
                />
              )}
              {mismatch && <Text style={ui.error}>비밀번호가 서로 달라요.</Text>}
              {signUp && (
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                  <Pressable
                    accessibilityRole="checkbox"
                    aria-checked={agreed}
                    accessibilityLabel="만 14세 이상이며 이용약관과 개인정보처리방침에 동의합니다"
                    onPress={() => setAgreed((value) => !value)}
                    hitSlop={8}
                  >
                    <Ionicons
                      name={agreed ? 'checkbox' : 'square-outline'}
                      size={22}
                      color={agreed ? colors.green : colors.muted}
                    />
                  </Pressable>
                  <Text style={[ui.muted, { flex: 1 }]}>
                    (필수) 만 14세 이상이며,{' '}
                    <Text style={s.link} onPress={() => openLegal('terms')}>
                      {LEGAL.terms.label}
                    </Text>
                    과{' '}
                    <Text style={s.link} onPress={() => openLegal('privacy')}>
                      {LEGAL.privacy.label}
                    </Text>
                    에 동의합니다. 사진 인식과 AI 기능을 쓰면 재료 정보와 사진이 해외(OpenAI)로
                    전송될 수 있어요.
                  </Text>
                </View>
              )}
              {!!error && <Text style={ui.error}>{error}</Text>}
              {!!message && <Text style={ui.muted}>{message}</Text>}
              <Button large busy={busy} disabled={!valid || busy} onPress={submit}>
                {signUp ? '가입하고 시작하기' : '로그인'}
              </Button>
              {!signUp && (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy || !emailOk}
                  hitSlop={8}
                  onPress={() =>
                    void run(
                      () => account.resetPassword(email),
                      '비밀번호 재설정 메일을 보냈어요. 메일함을 확인해주세요.',
                    )
                  }
                  style={{ alignSelf: 'center', opacity: emailOk ? 1 : 0.5 }}
                >
                  <Text style={ui.muted}>
                    {emailOk
                      ? '비밀번호를 잊으셨나요?'
                      : '비밀번호 찾기는 이메일을 먼저 입력해주세요'}
                  </Text>
                </Pressable>
              )}
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={switchMode}
              disabled={busy}
              hitSlop={8}
              style={{ alignSelf: 'center', padding: 8 }}
            >
              <Text style={ui.text}>
                {signUp ? '이미 계정이 있어요 · ' : '처음이에요 · '}
                <Text style={{ color: colors.green, fontWeight: '700' }}>
                  {signUp ? '로그인' : '회원가입'}
                </Text>
              </Text>
            </Pressable>
            {/* Try first, sign up later: a guest keeps everything when it becomes an account. */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1, height: 1, backgroundColor: colors.line }} />
              <Text style={[ui.muted, { fontSize: 13 }]}>또는</Text>
              <View style={{ flex: 1, height: 1, backgroundColor: colors.line }} />
            </View>
            <Button
              large
              secondary
              icon="person-outline"
              disabled={busy}
              onPress={() => void run(() => account.signInGuest())}
            >
              게스트로 시작하기
            </Button>
            <Text style={[ui.muted, { textAlign: 'center', fontSize: 13, lineHeight: 19 }]}>
              가입 없이 바로 써요. 기록은 이 기기에만 이어지고, 마이페이지에서 언제든 계정으로 바꿀
              수 있어요. 시작하면 만 14세 이상이며 아래 약관과 방침에 동의한 것으로 봐요.
            </Text>
            <Text style={[ui.muted, { textAlign: 'center', fontSize: 13 }]}>
              <Text style={s.link} onPress={() => openLegal('terms')}>
                {LEGAL.terms.label}
              </Text>
              {'  ·  '}
              <Text style={s.link} onPress={() => openLegal('privacy')}>
                {LEGAL.privacy.label}
              </Text>
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  box: { width: '100%', maxWidth: 420, alignSelf: 'center', gap: 16 },
  link: { color: colors.sub, textDecorationLine: 'underline' },
});
