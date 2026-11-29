/**
 * Which fridge shelf an ingredient goes on and which emoji draws it.
 * Keyword match on the name; the first rule that matches wins, so longer or more
 * specific words (파스타, 양배추, 고추장) come before the short ones they contain (파, 배추, 고추).
 * Pure so it can be tested.
 */
export type Shelf = 'veg' | 'protein' | 'dairy' | 'grain' | 'etc';

export const shelves: { id: Shelf; label: string; emoji: string }[] = [
  { id: 'veg', label: '채소·과일', emoji: '🥬' },
  { id: 'protein', label: '고기·해산물', emoji: '🥩' },
  { id: 'dairy', label: '달걀·두부·유제품', emoji: '🥚' },
  { id: 'grain', label: '밥·면·빵', emoji: '🍚' },
  { id: 'etc', label: '양념·가공·기타', emoji: '🫙' },
];

const rules: [string[], string, Shelf][] = [
  // Sauces and pastes first: they contain vegetable words (고추장, 마늘소스).
  [
    [
      '고추장',
      '된장',
      '쌈장',
      '간장',
      '케첩',
      '마요',
      '소스',
      '식초',
      '설탕',
      '소금',
      '참기름',
      '들기름',
      '식용유',
      '올리브유',
      '굴소스',
      '액젓',
      '물엿',
      '올리고당',
      '꿀',
    ],
    '🫙',
    'etc',
  ],
  [['김치'], '🥬', 'etc'],
  [
    ['파스타', '스파게티', '라면', '국수', '우동', '소면', '쫄면', '냉면', '당면', '면'],
    '🍜',
    'grain',
  ],
  [['파프리카', '피망'], '🫑', 'veg'],
  [
    ['양배추', '배추', '상추', '시금치', '깻잎', '청경채', '케일', '부추', '미나리', '양상추'],
    '🥬',
    'veg',
  ],
  [['양파'], '🧅', 'veg'],
  [['대파', '쪽파', '파'], '🌿', 'veg'],
  [['마늘'], '🧄', 'veg'],
  [['생강'], '🫚', 'veg'],
  [['토마토'], '🍅', 'veg'],
  [['고구마'], '🍠', 'veg'],
  [['감자'], '🥔', 'veg'],
  [['당근'], '🥕', 'veg'],
  [['오이'], '🥒', 'veg'],
  [['단호박', '호박'], '🎃', 'veg'],
  [['브로콜리'], '🥦', 'veg'],
  [['버섯'], '🍄', 'veg'],
  [['고추'], '🌶️', 'veg'],
  [['옥수수'], '🌽', 'veg'],
  [['콩나물', '숙주'], '🌱', 'veg'],
  [['가지'], '🍆', 'veg'],
  [['무'], '🥬', 'veg'],
  [['사과'], '🍎', 'veg'],
  [['바나나'], '🍌', 'veg'],
  [['레몬'], '🍋', 'veg'],
  [['딸기'], '🍓', 'veg'],
  [['귤', '오렌지'], '🍊', 'veg'],
  [['포도'], '🍇', 'veg'],
  [['아보카도'], '🥑', 'veg'],
  [['베이컨', '삼겹', '목살', '돼지'], '🥓', 'protein'],
  [['닭'], '🍗', 'protein'],
  [['소고기', '쇠고기', '한우', '차돌', '불고기', '다짐육', '고기'], '🥩', 'protein'],
  [['햄', '소시지', '스팸'], '🌭', 'protein'],
  [['새우'], '🦐', 'protein'],
  [['오징어', '문어', '낙지', '주꾸미'], '🦑', 'protein'],
  [['조개', '바지락', '홍합', '굴'], '🦪', 'protein'],
  [['게맛살', '맛살', '게'], '🦀', 'protein'],
  [['어묵'], '🍢', 'protein'],
  [['참치', '연어', '고등어', '멸치', '생선', '갈치', '명태', '코다리'], '🐟', 'protein'],
  [['달걀', '계란', '메추리알'], '🥚', 'dairy'],
  [['두부', '순두부'], '🧈', 'dairy'],
  [['우유', '요거트', '요구르트', '생크림'], '🥛', 'dairy'],
  [['치즈'], '🧀', 'dairy'],
  [['버터'], '🧈', 'dairy'],
  [['밥', '쌀', '현미', '찹쌀'], '🍚', 'grain'],
  [['식빵', '빵', '또띠아'], '🍞', 'grain'],
  [['떡'], '🍡', 'grain'],
  [['만두'], '🥟', 'grain'],
  [['밀가루', '부침가루', '튀김가루', '전분'], '🌾', 'grain'],
  [['김'], '🍙', 'etc'],
];

export function ingredientInfo(name: string): { emoji: string; shelf: Shelf } {
  const text = name.replace(/\s+/g, '');
  for (const [words, emoji, shelf] of rules)
    if (words.some((word) => text.includes(word))) return { emoji, shelf };
  return { emoji: '🥫', shelf: 'etc' };
}

/** Ingredients grouped by shelf, in shelf order, skipping empty shelves. */
export function groupByShelf(names: string[]) {
  return shelves
    .map((shelf) => ({
      ...shelf,
      items: names
        .map((name) => ({ name, ...ingredientInfo(name) }))
        .filter((item) => item.shelf === shelf.id),
    }))
    .filter((shelf) => shelf.items.length > 0);
}
