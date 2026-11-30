/** Builds what the voice mode reads aloud. Pure so it can be tested without a device. */
export interface SpokenStep {
  title: string;
  text: string;
  minutes: number;
  heat: string;
  passive?: boolean;
  /** What to look for before moving on (stepGuide). */
  tip?: string;
}

export function stepSpeech(step: SpokenStep, index: number, total: number, instruction?: string) {
  const parts = [`${total}단계 중 ${index + 1}단계, ${step.title.trim()}.`];
  parts.push((instruction || step.text).trim());
  const timing = [step.minutes > 0 ? `약 ${step.minutes}분` : '', step.heat.trim()].filter(Boolean);
  if (timing.length) parts.push(timing.join(', ') + '.');
  if (step.tip) parts.push(step.tip);
  if (step.passive) parts.push('이 단계는 자리를 비워도 괜찮아요.');
  if (index === total - 1) parts.push('마지막 단계예요.');
  return parts.filter(Boolean).join(' ');
}

/** Matches the server's limit for one natural-voice sentence. */
export const TTS_MAX_TEXT = 600;

export const timerDoneSpeech = '타이머가 끝났어요. 음식의 익힘 상태를 확인해주세요.';
