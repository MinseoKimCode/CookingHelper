import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';
import { playServerVoice } from '../services/voicePlayer';

const KEY = 'hankki.voice';

/**
 * Cooking voice mode: reads `text` aloud whenever it changes while enabled.
 * With `natural` (the server's edge-tts voice is on) it plays the server's natural voice and
 * falls back to the device voice if that fails. The on/off choice is remembered on the
 * device, and `speaking` lets the monster move its mouth exactly while it talks.
 */
export function useStepVoice(text: string, active: boolean, natural = false) {
  const [enabled, setEnabled] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  // Each utterance gets a number so a stopped earlier one cannot end the current one.
  const utterance = useRef(0);
  const stopCurrent = useRef<(() => void) | null>(null);
  // After one server failure (quota, key), stay on the device voice for this screen.
  const serverFailed = useRef(false);
  const halt = useCallback(() => {
    stopCurrent.current?.();
    stopCurrent.current = null;
    void Speech.stop();
  }, []);
  const deviceVoice = useCallback((message: string, id: number) => {
    const finish = () => {
      if (utterance.current === id) setSpeaking(false);
    };
    Speech.speak(message, {
      language: 'ko-KR',
      rate: 0.95,
      onStart: () => {
        if (utterance.current === id) setSpeaking(true);
      },
      onDone: finish,
      onStopped: finish,
      onError: finish,
    });
  }, []);
  const say = useCallback(
    (message: string) => {
      const id = ++utterance.current;
      halt();
      setSpeaking(false);
      if (!message) return;
      if (!natural || serverFailed.current) {
        deviceVoice(message, id);
        return;
      }
      const controller = new AbortController();
      stopCurrent.current = () => controller.abort();
      playServerVoice(
        message,
        {
          onStart: () => {
            if (utterance.current === id) setSpeaking(true);
          },
          onEnd: () => {
            if (utterance.current === id) setSpeaking(false);
          },
        },
        controller.signal,
      )
        .then((stop) => {
          if (utterance.current === id) stopCurrent.current = stop;
          else stop();
        })
        .catch(() => {
          if (controller.signal.aborted || utterance.current !== id) return;
          serverFailed.current = true;
          deviceVoice(message, id);
        });
    },
    [natural, halt, deviceVoice],
  );
  const silence = useCallback(() => {
    utterance.current++;
    halt();
    setSpeaking(false);
  }, [halt]);
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((value) => setEnabled(value === 'on'))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    if (enabled && active) say(text);
    else silence();
  }, [enabled, active, text, say, silence]);
  // Never keep talking after the cooking screen closes.
  useEffect(() => silence, [silence]);
  const toggle = useCallback(() => {
    setEnabled((current) => {
      void AsyncStorage.setItem(KEY, current ? 'off' : 'on').catch(() => undefined);
      return !current;
    });
  }, []);
  const repeat = useCallback(() => say(text), [say, text]);
  const announce = useCallback(
    (message: string) => {
      if (enabled && active) say(message);
    },
    [enabled, active, say],
  );
  return { enabled, speaking, toggle, repeat, announce };
}
