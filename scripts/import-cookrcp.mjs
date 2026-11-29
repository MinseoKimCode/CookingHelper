// Imports the 식품의약품안전처 "조리식품의 레시피 DB" (COOKRCP01) into the app's recipe format.
//
//   node scripts/import-cookrcp.mjs            # downloads with FOODSAFETY_API_KEY from .env
//   node scripts/import-cookrcp.mjs page.json  # converts already downloaded API responses
//
// Writes src/main/resources/public-recipes.json, which the server adds to the catalog on start.
// Allergens are filled in by the server from ingredient names (RecipeVocabulary.allergensOf).
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const SOURCE = {
  name: '식품의약품안전처 조리식품의 레시피 DB',
  url: 'https://www.foodsafetykorea.go.kr/api/openApiInfo.do?svc_no=COOKRCP01',
};

const FRACTIONS = { '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅛': 0.125 };
const UNITS = [
  'kg',
  'g',
  'ml',
  'mL',
  'L',
  'cc',
  '큰술',
  '작은술',
  '컵',
  '개',
  '장',
  '쪽',
  '줌',
  '모',
  '마리',
  '대',
  '봉지',
  '줄기',
  '송이',
  '알',
  '톨',
  '뿌리',
  '포기',
  '단',
  '캔',
  '조각',
  '숟가락',
  '꼬집',
  'Tbsp',
  'tsp',
  'Ts',
  'ts',
  '㎖',
];
/** Other spellings of units the app knows. */
const UNIT_ALIASES = {
  cc: 'ml',
  mL: 'ml',
  '㎖': 'ml',
  Ts: '큰술',
  Tbsp: '큰술',
  ts: '작은술',
  tsp: '작은술',
};
const LITTLE = /^(약간|조금|적당량|적당히|소량|기호에 따라)$/;
// Modifiers dropped from names so 다진 마늘 matches 마늘 in the fridge and 저염간장 is 간장.
const PREFIXES = [
  '다진 ',
  '다진',
  '저염 ',
  '저염',
  '무염 ',
  '무염',
  '손질한 ',
  '손질된 ',
  '데친 ',
  '삶은 ',
  '볶은 ',
  '냉동 ',
  '생 ',
];

/** "1⅓" → 1.333, "3/4" → 0.75, "2.5" → 2.5 */
export function parseNumber(text) {
  const t = text.trim();
  if (FRACTIONS[t] !== undefined) return FRACTIONS[t];
  const mixed = t.match(/^(\d+(?:\.\d+)?)([½⅓⅔¼¾⅛])$/);
  if (mixed) return Number(mixed[1]) + FRACTIONS[mixed[2]];
  const ratio = t.match(/^(\d+)\/(\d+)$/);
  if (ratio) return Number(ratio[1]) / Number(ratio[2]);
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function cleanName(raw, preserveState = false) {
  // Section words glued to the first ingredient: "재료 단호박", "양념 다진 마늘".
  let name = raw
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(주재료|부재료|재료|양념장|양념|소스|드레싱|고명|육수|반죽|만두소|속재료)\s+/, '');
  if (preserveState) return name;
  for (const prefix of PREFIXES)
    if (name.startsWith(prefix) && name.length > prefix.length + 1) {
      name = name.slice(prefix.length).trim();
      break;
    }
  return name;
}

function ingredient(raw, amount, unit) {
  const name = cleanName(raw);
  const nutritionName = cleanName(raw, true);
  return { name, amount, unit, ...(nutritionName !== name ? { nutritionName } : {}) };
}

/** One ingredient token like "연두부 75g(3/4모)" or "참깨 약간"; null for labels and dish names. */
export function parseIngredient(token) {
  let t = token
    .replace(/<br\s*\/?>/gi, '')
    .replace(/^[\s●•·\-*]+/, '')
    .replace(/^\[[^\]]*\]\s*/, '')
    .trim();
  // "양념장 : 간장 3g" — keep what follows the section label.
  if (t.includes(':')) t = t.slice(t.lastIndexOf(':') + 1).trim();
  t = t.replace(/,$/, '').trim();
  if (!t) return null;
  const little = t.match(/^(.+?)\s+(약간|조금|적당량|적당히|소량)$/);
  if (little) return ingredient(little[1], 1, '약간');
  const units = UNITS.join('|');
  // The other half of the DB writes "돼지고기(50g)" or "닭고기(가슴살, 120g)".
  const inParens = t.match(
    new RegExp(
      `^([^()]+?)\\s*\\((?:[^()]*?,\\s*)?(\\d+(?:\\.\\d+)?(?:/\\d+)?[½⅓⅔¼¾⅛]?|[½⅓⅔¼¾⅛])\\s*(${units})?\\)$`,
    ),
  );
  if (inParens) {
    const amount = parseNumber(inParens[2]);
    const name = cleanName(inParens[1]);
    if (amount && name && !/\d/.test(name) && name.length <= 20) {
      let unit = inParens[3] || '개';
      unit = UNIT_ALIASES[unit] || unit;
      return ingredient(inParens[1], Math.round(amount * 100) / 100, unit);
    }
  }
  const littleInParens = t.match(/^([^()]+?)\s*\((약간|조금|적당량|적당히|소량)\)$/);
  if (littleInParens) return ingredient(littleInParens[1], 1, '약간');
  // name, number, optional unit, optional (household measure)
  const m = t.match(
    new RegExp(
      `^(.+?)\\s*(\\d+(?:\\.\\d+)?(?:/\\d+)?[½⅓⅔¼¾⅛]?|[½⅓⅔¼¾⅛])\\s*(${units})?\\s*(\\(.*\\))?$`,
    ),
  );
  if (!m) return null;
  const amount = parseNumber(m[2]);
  const name = cleanName(m[1]);
  if (!amount || !name || /\d/.test(name) || name.length > 20) return null;
  let unit = m[3] || '개';
  unit = UNIT_ALIASES[unit] || unit;
  const result = ingredient(m[1], Math.round(amount * 100) / 100, unit);
  // Preserve explicit source equivalences such as 50g(1개), not guessed piece weights.
  const measure = m[4]?.match(/^\(\s*([\d./½⅓⅔¼¾⅛]+)\s*([가-힣A-Za-z]+)\s*\)$/);
  if (unit === 'g' && measure) {
    const units = parseNumber(measure[1]);
    if (units > 0)
      result.referenceMeasure = { amount: units, unit: measure[2], grams: result.amount };
  }
  return result;
}

/** The ingredient text block → unique ingredients in order. */
export function parseIngredients(text) {
  const seen = new Set();
  const list = [];
  for (const line of String(text || '').split(/\n/))
    for (const token of line.split(/,(?![^()]*\))/)) {
      const item = parseIngredient(token);
      if (!item || seen.has(item.name)) continue;
      if (LITTLE.test(item.name)) continue;
      seen.add(item.name);
      list.push(item);
    }
  return list;
}

const TITLES = [
  [/썰|다지|손질|씻|껍질|채 ?썬|깍둑/, '재료 손질'],
  [/불려|재워|절여|숙성/, '재우기'],
  [/섞|버무|반죽|갈아|간 뒤/, '섞기'],
  [/볶/, '볶기'],
  [/튀기|튀겨/, '튀기기'],
  [/굽|구워|구운/, '굽기'],
  [/찌|쪄|찐/, '찌기'],
  [/졸이|조려|졸여/, '조리기'],
  [/끓|삶|데치|데쳐/, '끓이기'],
  [/무치|무쳐/, '무치기'],
  // Plating only: "볼에 담고 … 만든다" is mixing, not serving.
  [/담아 ?낸|담아 ?낸다|담는다|담아 마무리|곁들|장식|낸다/, '담아내기'],
];

/** One manual line → a cooking step with a short title, minutes, heat and whether it is hands-off. */
export function parseStep(raw) {
  const text = String(raw)
    .replace(/^\s*\d+\s*[.)]\s*/, '')
    .replace(/[a-z]\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  // The main action of a Korean step sentence comes last ("다져 … 찐다" is steaming).
  let title = '조리하기';
  let last = -1;
  for (const [pattern, label] of TITLES)
    for (const match of text.matchAll(new RegExp(pattern.source, 'g')))
      if (match.index >= last) {
        last = match.index;
        title = label;
      }
  const minutes = [...text.matchAll(/(\d+)\s*분/g)].reduce((sum, m) => sum + Number(m[1]), 0);
  const heat = /센 ?불|강불/.test(text)
    ? '강불'
    : /중간 ?불|중불/.test(text)
      ? '중불'
      : /약한 ?불|약불/.test(text)
        ? '약불'
        : '없음';
  return {
    title,
    text,
    minutes: Math.min(minutes || (heat === '없음' ? 2 : 4), 120),
    heat,
    passive: /재워|불려|식혀|숙성|담가 ?둔/.test(text),
    technique: heat === '없음' ? 'basic' : 'heat_control',
  };
}

const ANIMAL = [
  // Kimchi and oyster/fish sauces are made with 젓갈 or seafood.
  '김치',
  '석박지',
  '깍두기',
  '굴소스',
  '어간장',
  '고기',
  '돼지',
  '소고기',
  '쇠고기',
  '닭',
  '오리',
  '햄',
  '베이컨',
  '소시지',
  '새우',
  '오징어',
  '문어',
  '낙지',
  '주꾸미',
  '조개',
  '바지락',
  '홍합',
  '굴',
  '전복',
  '게',
  '맛살',
  '어묵',
  '멸치',
  '북어',
  '황태',
  '명태',
  '대구',
  '연어',
  '참치',
  '고등어',
  '갈치',
  '삼치',
  '꽁치',
  '생선',
  '액젓',
  '젓갈',
  '새우젓',
  '육수',
  '사골',
];
const ANIMAL_PRODUCT = [
  '달걀',
  '계란',
  '메추리알',
  '우유',
  '치즈',
  '버터',
  '생크림',
  '요거트',
  '요구르트',
  '꿀',
  '마요네즈',
];
const hasAny = (names, words) => names.some((name) => words.some((word) => name.includes(word)));

const CATEGORY = {
  반찬: ['반찬', '🥗', '#E3F1DF'],
  '국&찌개': ['국·찌개', '🍲', '#FDE2D8'],
  후식: ['디저트', '🍮', '#F8E5EF'],
  일품: ['일품', '🍛', '#FBEBD3'],
  밥: ['밥', '🍚', '#F1EBDD'],
};
const TOOLS = { 찌기: '찜기', 끓이기: '냄비', 볶기: '프라이팬', 굽기: '프라이팬', 튀기기: '냄비' };
const WESTERN = /파스타|스파게티|리조또|스테이크|샐러드|샌드위치|토스트|수프|그라탕|피자/;

// Techniques that take practice: deep frying, dough and fermentation, oven work, whipping,
// shaping by hand, water baths, filleting, caramel and doing several things at once.
const HARD = [
  /튀기|튀겨/,
  /반죽|발효|숙성/,
  /오븐|예열/,
  /머랭|휘핑|거품을 (내|올)/,
  /빚|말아|돌돌|감싸/,
  /중탕|템퍼/,
  /포를 ?떠|뼈를 ?발라|내장을/,
  /캐러멜|시럽을 ?졸/,
  /동시에|그 사이/,
  /체에 ?(내려|걸러)/,
];

/**
 * 초보(0) · 중급(1) · 고급(2) from a points score: how many steps and heated steps there are,
 * total time, ingredient count and hard techniques. Plain mixing and simmering stays 초보.
 */
export function difficulty(steps, ingredientCount, time) {
  const text = steps.map((step) => step.text).join(' ');
  let score = 0;
  if (steps.length >= 7) score += 2;
  else if (steps.length >= 5) score += 1;
  if (steps.filter((step) => step.heat !== '없음').length >= 2) score += 1;
  if (time >= 60) score += 1;
  if (ingredientCount >= 15) score += 1;
  score += Math.min(4, HARD.filter((pattern) => pattern.test(text)).length * 2);
  return score >= 5 ? 2 : score >= 2 ? 1 : 0;
}

/** Keep source values verbatim; a consistency check cannot repair or certify nutrition. */
export function publicNutrition(row) {
  const fields = {
    calories: 'INFO_ENG',
    carbs: 'INFO_CAR',
    protein: 'INFO_PRO',
    fat: 'INFO_FAT',
    sodium: 'INFO_NA',
  };
  const raw = Object.fromEntries(
    Object.entries(fields).map(([name, field]) => [name, String(row[field] ?? '').trim()]),
  );
  const info = {
    source: 'mfds',
    basis: 'source',
    status: 'available',
    sourceWeight: String(row.INFO_WGT || '').trim(),
    raw,
  };
  if (Object.values(raw).some((value) => value === ''))
    return { nutritionInfo: { ...info, status: 'withheld', reason: 'missing' } };
  const values = Object.fromEntries(
    Object.entries(raw).map(([name, value]) => [name, Number(value)]),
  );
  if (
    Object.values(values).some((value) => !Number.isFinite(value) || value < 0) ||
    values.calories <= 0
  )
    return { nutritionInfo: { ...info, status: 'withheld', reason: 'invalid' } };
  const { calories, ...nutrition } = values;
  const computed = nutrition.carbs * 4 + nutrition.protein * 4 + nutrition.fat * 9;
  // Allow rounding/fibre differences; only flag large mismatches, never rescale to force a fit.
  if (Math.abs(computed - calories) > Math.max(30, calories * 0.25))
    return { nutritionInfo: { ...info, status: 'withheld', reason: 'energy-mismatch' } };
  return { calories, nutrition, nutritionInfo: info };
}

/** One COOKRCP01 row → app recipe, or null when it has no usable ingredients or steps. */
export function convertRow(row) {
  const name = String(row.RCP_NM || '').trim();
  const ingredients = parseIngredients(row.RCP_PARTS_DTLS);
  const steps = [];
  for (let i = 1; i <= 20; i++) {
    const key = `MANUAL${String(i).padStart(2, '0')}`;
    const step = row[key] && parseStep(row[key]);
    if (!step) continue;
    const image = String(row[`MANUAL_IMG${String(i).padStart(2, '0')}`] || '').trim();
    if (image) step.image = image.replace(/^http:\/\//, 'https://');
    steps.push(step);
  }
  if (!name || ingredients.length < 2 || !steps.length) return null;
  const names = ingredients.map((item) => item.name);
  // One serving unless the text says "2인분 기준"; the catalog is written for 2.
  const servings = Number(String(row.RCP_PARTS_DTLS || '').match(/(\d+)\s*인분/)?.[1]) || 1;
  const scale = 2 / Math.min(Math.max(servings, 1), 8);
  const nutrients = publicNutrition(row);
  const kcal = nutrients.calories;
  const protein = nutrients.nutrition?.protein;
  const diet = [];
  if (!hasAny(names, ANIMAL)) diet.push(hasAny(names, ANIMAL_PRODUCT) ? '채식' : '비건');
  if (!hasAny(names, ANIMAL) && !hasAny(names, ANIMAL_PRODUCT)) diet.push('채식');
  if (kcal > 0 && kcal <= 400) diet.push('저칼로리');
  if (protein >= 20) diet.push('고단백');
  const [category, emoji, color] = CATEGORY[row.RCP_PAT2] || ['기타', '🍽️', '#EEF2E8'];
  const method = String(row.RCP_WAY2 || '기타').trim();
  const time = Math.max(
    10,
    Math.min(
      180,
      steps.reduce((sum, step) => sum + step.minutes, 0),
    ),
  );
  const tip = String(row.RCP_NA_TIP || '')
    .replace(/\s+/g, ' ')
    .trim();
  const hashtag = String(row.HASH_TAG || '').trim();
  const photo = String(row.ATT_FILE_NO_MAIN || row.ATT_FILE_NO_MK || '').trim();
  return {
    name,
    subtitle: hashtag ? `${hashtag}(으)로 만드는 ${category}` : `${method} 요리 · ${category}`,
    category,
    reason: tip.split(/(?<=[.!?요])\s/)[0] || '식약처가 소개한 건강한 집밥 레시피예요.',
    pair: '',
    time,
    prepTime: steps[0]?.title === '재료 손질' ? steps[0].minutes : 0,
    restTime: steps.filter((s) => s.passive).reduce((sum, s) => sum + s.minutes, 0),
    level: difficulty(steps, ingredients.length, time),
    ...nutrients,
    diet: [...new Set(diet)],
    allergens: [],
    tools: [{ name: TOOLS[method] || '볼', required: true }],
    tips: tip || undefined,
    storage:
      category === '국·찌개'
        ? '식힌 뒤 냉장 보관하고 2일 안에 다시 끓여 드세요.'
        : '밀폐 용기에 담아 냉장 보관하고 2일 안에 드세요.',
    // Scaled to the catalog's 2 servings (see `scale`).
    ingredients: ingredients.map((item) => ({
      ...item,
      amount: item.unit === '약간' ? 1 : Math.round(item.amount * scale * 100) / 100,
    })),
    steps,
    cuisine: WESTERN.test(name) ? 'western' : row.RCP_PAT2 === '후식' ? 'dessert' : 'korean',
    method,
    emoji,
    color,
    ...(photo
      ? {
          photo: {
            url: photo.replace(/^http:\/\//, 'https://'),
            generated: false,
            author: '식품의약품안전처',
            license: '공공데이터',
            sourceUrl: SOURCE.url,
          },
        }
      : {}),
  };
}

async function download(key) {
  const rows = [];
  for (let start = 1; ; start += 1000) {
    const url = `https://openapi.foodsafetykorea.go.kr/api/${key}/COOKRCP01/json/${start}/${start + 999}`;
    const body = await (await fetch(url)).json();
    const page = body.COOKRCP01;
    if (!page || page.RESULT?.CODE !== 'INFO-000')
      throw new Error(JSON.stringify(page?.RESULT || body));
    rows.push(...page.row);
    if (start + 999 >= Number(page.total_count)) break;
  }
  return rows;
}

async function main() {
  const files = process.argv.slice(2);
  let rows = [];
  if (files.length)
    for (const file of files) rows.push(...JSON.parse(await readFile(file, 'utf8')).COOKRCP01.row);
  else {
    const env = await readFile('.env', 'utf8').catch(() => '');
    const key = env.match(/^FOODSAFETY_API_KEY=(.+)$/m)?.[1]?.trim();
    if (!key) throw new Error('Put FOODSAFETY_API_KEY=... in .env (식품안전나라 오픈API 인증키).');
    rows = await download(key);
  }
  const seen = new Set();
  const recipes = [];
  for (const row of rows) {
    const recipe = convertRow(row);
    if (!recipe || seen.has(recipe.name)) continue;
    seen.add(recipe.name);
    recipes.push(recipe);
  }
  await writeFile('src/main/resources/public-recipes.json', JSON.stringify(recipes) + '\n');
  console.log(
    `Converted ${recipes.length} of ${rows.length} recipes → src/main/resources/public-recipes.json`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
