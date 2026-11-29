import { Platform } from 'react-native';
import type { AudioPlayer } from 'expo-audio';
import { API_URL } from './api';
import { TTS_MAX_TEXT } from '../voice';

export const ttsUrl = (text: string) => `${API_URL}/api/tts?text=${encodeURIComponent(text)}`;

/**
 * Plays the server's natural (edge-tts) voice for `text`. Resolves to a stop function once
 * playback has started; rejects if the server cannot provide it (no key, monthly quota,
 * network), so the caller can fall back to the device voice.
 */
export async function playServerVoice(
  text: string,
  events: { onStart: () => void; onEnd: () => void },
  signal: AbortSignal,
): Promise<() => void> {
  if (!text || text.length > TTS_MAX_TEXT) throw new Error('voice text out of range');
  const response = await fetch(ttsUrl(text), { signal });
  if (!response.ok) throw new Error(`voice ${response.status}`);
  // The web plays the downloaded clip; native players stream the same (HTTP-cached) URL.
  let source = ttsUrl(text);
  let revoke = () => {};
  if (Platform.OS === 'web') {
    source = URL.createObjectURL(await response.blob());
    revoke = () => URL.revokeObjectURL(source);
  }
  if (signal.aborted) {
    revoke();
    throw new Error('aborted');
  }
  const { createAudioPlayer, setAudioModeAsync } = await import('expo-audio');
  // Cooking guidance must be heard even with the iPhone's silent switch on.
  await setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
  const player: AudioPlayer = createAudioPlayer({ uri: source });
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    subscription.remove();
    player.remove();
    revoke();
    events.onEnd();
  };
  const subscription = player.addListener('playbackStatusUpdate', (status) => {
    if (status.didJustFinish) finish();
  });
  player.play();
  events.onStart();
  return () => {
    if (finished) return;
    player.pause();
    finish();
  };
}
