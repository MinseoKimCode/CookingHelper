import { Linking, Platform } from 'react-native';
import { API_URL } from './services/api';

/**
 * The policy pages are public/privacy.html and public/terms.html: the web build serves them next
 * to the app, and the phone app opens them on the server it talks to.
 */
export const LEGAL = {
  privacy: { path: '/privacy.html', label: '개인정보처리방침' },
  terms: { path: '/terms.html', label: '이용약관' },
} as const;

export function openLegal(kind: keyof typeof LEGAL) {
  const { path } = LEGAL[kind];
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    // A new tab, so a half-filled sign-up form is not lost.
    window.open(window.location.origin + path, '_blank', 'noopener');
    return;
  }
  void Linking.openURL(API_URL + path);
}
