// Cooking steps read like a kind cook standing next to you, whatever wrote them.
//
// Public recipes (식약처) are written like a manual ("새우를 데쳐 건진다."), AI recipes mix
// "~합니다" and "~한다" and sometimes return heat as "medium" or "none", and most public steps carry
// a placeholder time of 2 minutes and no heat. This turns every step into friendly Korean
// ("새우를 데쳐 건져 주세요."), a heat level in words, an honest time, and a cue for when to move on.
import type { Recipe, Step } from './types.ts';

export interface GuidedStep extends Step {
  /** What to look for before moving on, when the step itself does not say. */
  tip?: string;
  /** The heat was not given and is the usual one for this kind of step. */
  heatGuessed?: boolean;
}

// --- Hangul helpers -------------------------------------------------------------------------
const BASE = 0xac00;
const isHangul = (c: string) => c >= '가' && c <= '힣';
function split(c: string) {
  const code = c.charCodeAt(0) - BASE;
  return { lead: Math.floor(code / 588), vowel: Math.floor((code % 588) / 28), tail: code % 28 };
}
const join = (lead: number, vowel: number, tail = 0) =>
  String.fromCharCode(BASE + lead * 588 + vowel * 28 + tail);
// Vowel and final-consonant indexes used below.
const V = {
  a: 0,
  ae: 1,
  eo: 4,
  e: 5,
  yeo: 6,
  o: 8,
  wa: 9,
  wae: 10,
  oe: 11,
  u: 13,
  wo: 14,
  eu: 18,
  i: 20,
};
const T = { none: 0, l: 8, b: 17, s: 19, n: 4, d: 7 };

/** Verb stems that end in ㄹ, which drops before ㄴ/ㅂ ("썬다" is 썰다, "만듭니다" is 만들다). */
const L_STEMS = [
  '썰',
  '갈',
  '만들',
  '말',
  '풀',
  '걸',
  '밀',
  '열',
  '털',
  '덜',
  '불',
  '흔들',
  '늘',
  '빼물',
];

/** The 아/어 form of a stem: 볶 -> 볶아, 다지 -> 다져, 굽 -> 구워, 자르 -> 잘라, 하 -> 해. */
function connective(stem: string): string {
  const last = stem.slice(-1);
  const head = stem.slice(0, -1);
  if (!isHangul(last)) return stem + '어';
  const { lead, vowel, tail } = split(last);
  if (last === '하') return head + '해';
  // 르 irregular: 자르 -> 잘라, 거르 -> 걸러.
  if (last.endsWith('르') && head) {
    const prev = split(head.slice(-1));
    const bright = prev.vowel === V.a || prev.vowel === V.o;
    return head.slice(0, -1) + join(prev.lead, prev.vowel, T.l) + (bright ? '라' : '러');
  }
  if (tail) {
    const bright = vowel === V.a || vowel === V.o;
    // ㅂ irregular (굽다 -> 구워); 잡다·접다·씹다 keep ㅂ.
    if (tail === T.b && !['잡', '접', '씹', '뽑', '업', '집'].includes(last))
      return head + join(lead, vowel) + (bright && last === '돕' ? '와' : '워');
    // ㅅ irregular (젓다 -> 저어, 붓다 -> 부어, 짓다 -> 지어); 씻다·벗다 keep ㅅ.
    if (tail === T.s && !['씻', '벗', '빗', '솟'].includes(last))
      return head + join(lead, vowel) + (bright ? '아' : '어');
    return stem + (bright ? '아' : '어');
  }
  switch (vowel) {
    case V.i:
      return head + join(lead, V.yeo);
    case V.u:
      return head + join(lead, V.wo);
    case V.o:
      return head + join(lead, V.wa);
    case V.oe:
      return head + join(lead, V.wae);
    case V.eu: {
      const prev = head ? split(head.slice(-1)) : null;
      const bright = prev && (prev.vowel === V.a || prev.vowel === V.o);
      return head + join(lead, bright ? V.a : V.eo);
    }
    default:
      return stem; // 짜 -> 짜, 빼 -> 빼, 내 -> 내, 펴 -> 펴
  }
}

/** The stem of a written-form verb: 볶는다 -> 볶, 썬다 -> 썰, 익힌다 -> 익히, 합니다 -> 하. */
function stemOf(word: string): string | null {
  let m = word.match(/^(.*)는다$/);
  if (m) return m[1]!;
  m = word.match(/^(.*)습니다$/);
  if (m) return m[1]!;
  // "합니다" before "한다": the greedy match would otherwise take 니 as the verb.
  m = word.match(/^(.*)(.)(니다)$/) ?? word.match(/^(.*)(.)(다)$/);
  if (!m || !isHangul(m[2]!)) return null;
  const { lead, vowel, tail } = split(m[2]!);
  const want = m[3] === '다' ? T.n : T.b; // 썬다 has ㄴ, 썹니다 has ㅂ
  if (tail !== want) return null;
  const open = m[1]! + join(lead, vowel);
  const withL = m[1]! + join(lead, vowel, T.l);
  return L_STEMS.some((s) => withL.endsWith(s)) ? withL : open;
}

/** Endings that describe rather than ask: they become plain polite statements. */
const STATEMENTS: [RegExp, string][] = [
  [/된다$|됩니다$/, '돼요'],
  [/있다$|있습니다$/, '있어요'],
  [/없다$|없습니다$/, '없어요'],
  [/좋다$|좋습니다$/, '좋아요'],
];
const FINISHING = /^(완성|마무리|제공|완료)/;

/** One sentence in friendly polite Korean. Unknown endings are left as they were. */
function friendlySentence(sentence: string): string {
  const trimmed = sentence.trim();
  const words = trimmed.split(/\s+/);
  let last = words.pop() || '';
  const end = last.match(/[.!]+$/)?.[0] ?? '';
  last = last.slice(0, last.length - end.length);
  const done = (word: string) => [...words, word].join(' ') + '.';
  if (/(주세요|해요|어요|아요|여요|예요|에요|세요|까요|죠)$/.test(last)) return trimmed;
  for (const [pattern, polite] of STATEMENTS)
    if (pattern.test(last)) return done(last.replace(pattern, polite));
  // "볶아준다", "썰어 준다", "해줍니다" -> "볶아 주세요"
  let m = last.match(/^(.+?)(준다|줍니다)$/);
  if (m) return done(`${m[1]} 주세요`);
  if (last === '준다' || last === '줍니다')
    return done(words[words.length - 1] === '칼집을' ? '내 주세요' : '주세요');
  // "썰어둔다/썰어놓는다" -> "썰어 두세요"
  m = last.match(/^(.+)(둔다|둡니다|놓는다|놓습니다)$/);
  if (m) return done(`${m[1]} 두세요`);
  if (/^먹는다$|^먹습니다$/.test(last)) return done('드세요');
  const stem = stemOf(last);
  if (!stem) return trimmed;
  const form = connective(stem);
  if (FINISHING.test(stem)) return done(form + '요');
  return done(`${form} 주세요`);
}

/** Step text in friendly Korean, with "새우(1)" spelled out as "새우(1단계)". */
export function friendlyText(text: string, stepCount = 99): string {
  const spelled = text.replace(/([가-힣A-Za-z]+)\((\d{1,2})\)/g, (all, word: string, n: string) =>
    Number(n) >= 1 && Number(n) <= stepCount ? `${word}(${n}단계)` : all,
  );
  return spelled
    .split(/(?<=[다요][.!])\s+|(?<=다)\s*$/)
    .map((part) => (/[다][.!]?$/.test(part.trim()) ? friendlySentence(part) : part.trim()))
    .filter(Boolean)
    .join(' ');
}

// --- Heat, time and cues ----------------------------------------------------------------------
const NO_HEAT = /^(none|no|off|n\/a|없음|불 ?없음|불 사용 없음|-)?$/i;
const HEAT_WORDS: [RegExp, string][] = [
  [/medium[-_ ]?low|중약/i, '중약불'],
  [/medium[-_ ]?high|중강/i, '중강불'],
  [/low|약/i, '약불'],
  [/high|강|센/i, '센불'],
  [/medium|중/i, '중불'],
];
const ACTIONS: { test: RegExp; heat?: string; tip: string }[] = [
  {
    test: /튀기|튀겨|튀김/,
    heat: '중불',
    tip: '겉이 노릇하고 바삭해지면 건져 주세요. 기름이 튀지 않게 재료 물기를 꼭 닦아요.',
  },
  {
    test: /데치|데쳐/,
    heat: '센불',
    tip: '물이 팔팔 끓을 때 넣고, 색이 선명해지면 바로 건져 주세요.',
  },
  { test: /삶|삶아/, heat: '센불', tip: '젓가락으로 찔렀을 때 쑥 들어가면 다 익은 거예요.' },
  {
    test: /쪄(?!낸\s|둔\s)|찐다|찝니다|찌(?:기|고|는|면|세요|도록|면서|거나)|찐\s*후/,
    heat: '센불',
    tip: '조리 단계에 적힌 시간과 음식 상태를 함께 확인해 주세요. 뚜껑을 열 때는 뜨거운 김을 조심해요.',
  },
  {
    test: /졸이|졸여|조리|조려|조림/,
    heat: '중약불',
    tip: '국물이 자작하게 줄고 윤기가 나면 돼요. 바닥이 눌지 않게 가끔 저어 주세요.',
  },
  { test: /볶|볶아/, heat: '중불', tip: '재료 색이 살짝 변하고 숨이 죽으면 다음으로 넘어가요.' },
  {
    test: /굽|구워|구이|부치|부쳐|지지|지져/,
    heat: '중약불',
    tip: '가장자리가 노릇해지면 뒤집어 주세요. 너무 자주 뒤집지 않는 게 좋아요.',
  },
  {
    test: /끓이|끓여|끓는|끓어|끓인/,
    heat: '중불',
    tip: '보글보글 끓어오르면 거품을 걷어내고 다음으로 넘어가요.',
  },
  {
    test: /썰|다지|다져|자르|잘라|채 ?썰|손질/,
    tip: '칼을 쓸 땐 재료를 잡은 손가락을 안쪽으로 살짝 구부리면 안전해요.',
  },
  { test: /섞|버무|무치|무쳐/, tip: '양념이 고루 묻을 때까지 아래에서 위로 살살 섞어 주세요.' },
];
/** The step already says when to stop ("~할 때까지", "~하면", "확인"). */
const HAS_CUE = /때까지|확인|되면|으면 |하면 |지면 |나면 |정도로|노릇|투명|선명/;
const MEAT = /고기|닭|돼지|소고기|쇠고기|베이컨|소시지|달걀|계란|해산물|새우|오징어/;

function heatOf(step: Step): { heat: string; guessed: boolean } {
  const written = (step.heat || '').trim();
  if (!NO_HEAT.test(written)) {
    const known = HEAT_WORDS.find(([pattern]) => pattern.test(written));
    return { heat: known ? known[1] : written, guessed: false };
  }
  // Imported titles can mistake a dish name such as "찌개" for the action "찌기".
  const action = ACTIONS.find((a) => a.heat && a.test.test(step.text));
  return action ? { heat: action.heat!, guessed: true } : { heat: '', guessed: false };
}

/**
 * Public recipes put 2 minutes on every step that names no time. A timer of 2:00 on "make the
 * sauce" helps nobody, so such a step shows no time and lets the cook pick one.
 */
function minutesOf(step: Step, recipe: Pick<Recipe, 'source'>): number {
  const named = /\d+\s*분/.test(step.text);
  if (recipe.source === 'public' && step.minutes === 2 && !named) return 0;
  return step.minutes;
}

function tipOf(step: Step): string | undefined {
  const text = step.text;
  if (HAS_CUE.test(step.text)) return undefined;
  const action = ACTIONS.find((a) => a.test.test(text));
  if (!action) return undefined;
  if (/익히|익혀|굽|구워|볶|부치|지지/.test(text) && MEAT.test(text))
    return action.tip + ' 고기와 달걀은 속까지 완전히 익혀 주세요.';
  return action.tip;
}

/** Every step of a recipe, ready to show and read aloud. */
export function guideSteps(recipe: Pick<Recipe, 'steps' | 'source'>): GuidedStep[] {
  const count = recipe.steps.length;
  return recipe.steps.map((step) => {
    const { heat, guessed } = heatOf(step);
    return {
      ...step,
      text: friendlyText(step.text, count),
      heat,
      heatGuessed: guessed,
      minutes: minutesOf(step, recipe),
      tip: tipOf(step),
    };
  });
}

/** "약 5분 · 중불", "보통 중불", "불 없이" — the line under a step. */
export function stepMeta(step: GuidedStep): string {
  const heat = step.heat ? (step.heatGuessed ? `보통 ${step.heat}` : step.heat) : '불 없이';
  const time = step.minutes > 0 ? `약 ${step.minutes}분` : '';
  return [time, heat].filter(Boolean).join(' · ');
}
