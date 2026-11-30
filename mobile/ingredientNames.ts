// One name per ingredient, the same rule the server uses (src/main/resources/ingredient-names.json,
// "aliases"): a fridge holding "계란" has the recipe's "달걀". scripts/ingredient-names.test.mjs
// keeps this table equal to the server's.
export const INGREDIENT_ALIASES: Record<string, string> = {
  소세지: '소시지',
  계란: '달걀',
  계란들: '달걀',
  파: '대파',
  쪽파: '대파',
  흰쌀밥: '밥',
  쌀밥: '밥',
  양송이: '버섯',
  양송이버섯: '버섯',
  느타리버섯: '버섯',
  새송이버섯: '버섯',
  스파게티: '파스타',
  스파게티면: '파스타',
  파스타면: '파스타',
  신김치: '김치',
  쇠고기: '소고기',
  고추가루: '고춧가루',
  후춧가루: '후추',
  케찹: '케첩',
  토마토케첩: '케첩',
  토마토케찹: '케첩',
  마요네스: '마요네즈',
  깐마늘: '마늘',
  통마늘: '마늘',
  닭: '닭고기',
  흰우유: '우유',
  백설탕: '설탕',
  부침두부: '두부',
  찌개두부: '두부',
  중력분: '밀가루',
  참치캔: '참치',
  참치통조림: '참치',
};

/**
 * The name ingredients are compared by: spaces ignored ("닭 가슴살" is "닭가슴살") and aliases
 * applied. Display keeps the name the user or recipe wrote.
 */
export function canonicalIngredient(name: string): string {
  const compact = name.normalize('NFKC').replace(/\s+/g, '');
  return INGREDIENT_ALIASES[compact] ?? compact;
}

/** A lookup that answers "do I have this?" for any spelling of an ingredient. */
export function ingredientSet(names: Iterable<string>) {
  const set = new Set<string>();
  for (const name of names) set.add(canonicalIngredient(name));
  return { has: (name: string) => set.has(canonicalIngredient(name)) };
}

/** Names without repeats of the same ingredient; the first spelling is kept ("계란" stays). */
export function uniqueIngredients(names: Iterable<string>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const name of names) {
    const key = canonicalIngredient(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  return result;
}

export const sameIngredient = (a: string, b: string) =>
  canonicalIngredient(a) === canonicalIngredient(b);
