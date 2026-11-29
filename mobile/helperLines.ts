/** What the monster says and does while the user waits. Pure so it can be tested. */
import type { MonsterMood } from './guide.ts';

export interface HelperLine {
  mood: MonsterMood;
  text: string;
}

/** AI recommendation runs generation and an independent review, so it can take a while. */
export const recommendLines: HelperLine[] = [
  { mood: 'scanning', text: '냉장고 재료를 꼼꼼히 살펴보는 중…' },
  { mood: 'thinking', text: '재료끼리 궁합을 맞춰 보는 중…' },
  { mood: 'cooking', text: '어울리는 메뉴를 보글보글 끓여 보는 중…' },
  { mood: 'thinking', text: '초보도 할 수 있는지 확인하는 중…' },
  { mood: 'scanning', text: '빠진 재료나 제외 재료가 없는지 검토하는 중…' },
  { mood: 'cooking', text: '조리 순서를 차근차근 정리하는 중…' },
  { mood: 'thinking', text: '거의 다 됐어요! 마지막으로 한 번 더 검토 중…' },
];

export const LINE_INTERVAL = 3200;

/**
 * Line for the elapsed wait. Goes through the list once, then keeps rotating the
 * last three so a long wait never freezes on one sentence or restarts from the top.
 */
export function waitingLine(elapsedMs: number, lines: HelperLine[] = recommendLines) {
  const index = Math.max(0, Math.floor(elapsedMs / LINE_INTERVAL));
  if (index < lines.length) return lines[index]!;
  const tail = Math.min(3, lines.length);
  return lines[lines.length - tail + ((index - lines.length) % tail)]!;
}

/** Short elapsed label so a long wait still feels alive, e.g. "12초째" or "1분 5초째". */
export function elapsedLabel(elapsedMs: number) {
  const seconds = Math.floor(Math.max(0, elapsedMs) / 1000);
  if (seconds < 60) return `${seconds}초째`;
  return `${Math.floor(seconds / 60)}분 ${seconds % 60}초째`;
}

/** How long the mouth moves for a new message: roughly the time to read the title aloud. */
export function talkDuration(title: string) {
  return Math.min(3200, 900 + title.length * 70);
}
