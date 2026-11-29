/** Per-serving nutrition shown on a recipe, plus what the monster says about it. Pure for tests. */
import type { MonsterMood } from './guide.ts';

export interface Nutrition {
  carbs: number;
  protein: number;
  fat: number;
  sodium: number;
  sodiumSource?: string;
}

/** Korean daily reference values (식약처 1일 영양성분 기준치) for adults. */
export const DAILY = { carbs: 324, protein: 55, fat: 54, sodium: 2000 } as const;

const pct = (value: number, total: number) => Math.round((value / total) * 100);

/** Share of the daily reference each nutrient covers, in whole percent. */
export function dailyShare(n: Nutrition) {
  return {
    carbs: pct(n.carbs, DAILY.carbs),
    protein: pct(n.protein, DAILY.protein),
    fat: pct(n.fat, DAILY.fat),
    sodium: pct(n.sodium, DAILY.sodium),
  };
}

/** Where the calories come from (4/4/9 kcal per gram); the three parts always add up to 100. */
export function calorieSplit(n: Nutrition) {
  const carbs = n.carbs * 4,
    protein = n.protein * 4,
    fat = n.fat * 9;
  const total = carbs + protein + fat;
  if (total <= 0) return { carbs: 0, protein: 0, fat: 0 };
  const c = Math.round((carbs / total) * 100);
  const p = Math.round((protein / total) * 100);
  return { carbs: c, protein: p, fat: Math.max(0, 100 - c - p) };
}

/** Korean particle after a word, by whether its last syllable has a final consonant. */
function particle(word: string, closed: string, open: string) {
  const code = word.trim().charCodeAt(word.trim().length - 1);
  if (!(code >= 0xac00 && code <= 0xd7a3)) return `${closed}(${open})`;
  return (code - 0xac00) % 28 ? closed : open;
}
export const objectParticle = (word: string) => particle(word, '을', '를');
export const subjectParticle = (word: string) => particle(word, '이', '가');

/** One friendly, actionable remark: the most notable thing about this dish's nutrition. */
export function nutritionTip(n: Nutrition): { mood: MonsterMood; title: string; message: string } {
  const share = dailyShare(n);
  const split = calorieSplit(n);
  if (share.sodium >= 40)
    return {
      mood: 'puzzled',
      title: `나트륨이 하루 기준의 ${share.sodium}%예요`,
      message: n.sodiumSource
        ? `나트륨은 주로 ${n.sodiumSource}에서 나와요. ${n.sodiumSource}${objectParticle(n.sodiumSource)} 조금 덜 넣고 마지막에 맛을 보며 맞춰봐요.`
        : '국물은 조금 남기고, 간은 마지막에 맛을 보며 맞추면 줄일 수 있어요.',
    };
  if (share.protein >= 35)
    return {
      mood: 'happy',
      title: `단백질이 하루 기준의 ${share.protein}%나 돼요`,
      message: '든든한 한 끼예요. 채소 반찬을 곁들이면 균형이 더 좋아져요.',
    };
  if (split.fat >= 45)
    return {
      mood: 'thinking',
      title: '기름진 편인 요리예요',
      message: '열량의 절반 가까이가 지방에서 나와요. 기름을 조금 줄이거나 채소를 곁들여봐요.',
    };
  if (split.carbs >= 70)
    return {
      mood: 'thinking',
      title: '탄수화물이 많은 편이에요',
      message: '달걀이나 두부처럼 단백질 반찬을 하나 곁들이면 더 오래 든든해요.',
    };
  return {
    mood: 'happy',
    title: '영양이 고르게 담긴 한 끼예요',
    message: '탄수화물·단백질·지방이 한쪽으로 치우치지 않았어요.',
  };
}
