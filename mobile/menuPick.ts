/**
 * "오늘의 메뉴 뽑기": what the home monster suggests when it is tapped.
 * Picks from recipes already in the catalog (no AI call), preferring dishes the
 * user can make right now and ones that suit the time of day. Pure so it can be tested.
 */
import type { MonsterMood } from './guide.ts';

export type Meal = '아침' | '점심' | '저녁' | '야식';

export interface PickCandidate {
  id: string;
  name: string;
  time: number;
  /** Ingredients and seasonings this user is missing for the recipe. */
  missing: number;
}

export interface MenuPick {
  id: string;
  mood: MonsterMood;
  title: string;
  message: string;
}

export const mealOf = (hour: number): Meal =>
  hour < 10 ? '아침' : hour < 15 ? '점심' : hour < 21 ? '저녁' : '야식';

/** Breakfast and late-night picks should be quick; lunch and dinner can take longer. */
const timeLimit: Record<Meal, number> = { 아침: 20, 점심: 40, 저녁: 60, 야식: 25 };

/** 을 when the name ends in a final consonant (밥 → 을), 를 otherwise; also picks 이에요/예요. */
export function objectParticle(name: string) {
  const code = name.trim().charCodeAt(name.trim().length - 1);
  if (code < 0xac00 || code > 0xd7a3) return '를';
  return (code - 0xac00) % 28 ? '을' : '를';
}

/**
 * Score: ready-to-cook first, then fewer missing items, and dishes within the meal's
 * time limit. Recently shown picks are skipped so repeated taps feel like a draw.
 */
export function pickMenu(
  candidates: PickCandidate[],
  meal: Meal,
  recent: string[] = [],
  random: () => number = Math.random,
): PickCandidate | null {
  const pool = candidates.filter((c) => !recent.includes(c.id));
  const from = pool.length ? pool : candidates;
  if (!from.length) return null;
  const limit = timeLimit[meal];
  const weight = (c: PickCandidate) =>
    (c.missing === 0 ? 6 : c.missing <= 2 ? 3 : 1) * (c.time <= limit ? 2 : 1);
  const total = from.reduce((sum, c) => sum + weight(c), 0);
  let roll = random() * total;
  for (const c of from) {
    roll -= weight(c);
    if (roll < 0) return c;
  }
  return from[from.length - 1] ?? null;
}

/** The speech bubble for a pick. `variant` rotates the wording between taps. */
export function pickLine(pick: PickCandidate, meal: Meal, variant: number): MenuPick {
  const name = pick.name.trim();
  // 아침·점심·저녁·야식 all end in a consonant, so 은 fits every meal.
  const copula = objectParticle(name) === '을' ? '이에요' : '예요';
  const titles = [
    `오늘 ${meal}은 ${name} 어때요?`,
    `${name}, 오늘 딱이에요!`,
    `제 픽은 ${name}${copula}!`,
  ];
  const title = titles[Math.abs(variant) % titles.length] ?? `오늘 ${meal}은 ${name} 어때요?`;
  const time = pick.time > 0 ? `${pick.time}분이면 만들 수 있어요.` : '';
  const stock =
    pick.missing === 0
      ? '냉장고 재료로 바로 만들 수 있어요!'
      : pick.missing <= 2
        ? `재료 ${pick.missing}개만 더 있으면 돼요.`
        : `재료 ${pick.missing}개가 더 필요해요.`;
  return {
    id: pick.id,
    mood: pick.missing === 0 ? 'happy' : 'thinking',
    title,
    message: [time, stock, '다시 누르면 다른 메뉴를 골라드려요.'].filter(Boolean).join(' '),
  };
}
