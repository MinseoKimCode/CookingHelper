import test from 'node:test';
import assert from 'node:assert/strict';
import {
  convertRow,
  parseIngredient,
  parseIngredients,
  parseNumber,
  parseStep,
  publicNutrition,
} from './import-cookrcp.mjs';

test('public nutrition retains source precision and withholds missing or inconsistent values', () => {
  const row = {
    INFO_ENG: '205.1',
    INFO_CAR: '35',
    INFO_PRO: '3',
    INFO_FAT: '6',
    INFO_NA: '68.2',
    INFO_WGT: '250',
  };
  const result = publicNutrition(row);
  assert.equal(result.calories, 205.1);
  assert.deepEqual(result.nutrition, { carbs: 35, protein: 3, fat: 6, sodium: 68.2 });
  assert.equal(result.nutritionInfo.sourceWeight, '250');
  assert.equal(result.nutritionInfo.basis, 'source');
  for (const change of [
    { INFO_PRO: '' },
    { INFO_PRO: '-1' },
    { INFO_NA: 'NaN' },
    { INFO_FAT: 'Infinity' },
    { INFO_ENG: '900' },
  ]) {
    const withheld = publicNutrition({ ...row, ...change });
    assert.equal(withheld.nutritionInfo.status, 'withheld');
    assert.equal(withheld.calories, undefined);
    assert.equal(withheld.nutrition, undefined);
  }
  assert.equal(publicNutrition({ ...row, INFO_NA: '0' }).nutrition.sodium, 0);
  // Actual API example: never multiply protein or overwrite the supplied energy to make it fit.
  const inconsistent = publicNutrition({
    INFO_ENG: '277.1',
    INFO_CAR: '1.79',
    INFO_PRO: '5.87',
    INFO_FAT: '2.73',
    INFO_NA: '776.6',
  });
  assert.equal(inconsistent.nutritionInfo.reason, 'energy-mismatch');
  assert.equal(inconsistent.nutritionInfo.raw.protein, '5.87');
});

test('every bundled public nutrition value agrees with its preserved source and audit status', async () => {
  const { readFile } = await import('node:fs/promises');
  const recipes = JSON.parse(await readFile('src/main/resources/public-recipes.json', 'utf8'));
  for (const recipe of recipes) {
    const info = recipe.nutritionInfo;
    assert.ok(info, recipe.name);
    const result = publicNutrition({
      INFO_ENG: info.raw.calories,
      INFO_CAR: info.raw.carbs,
      INFO_PRO: info.raw.protein,
      INFO_FAT: info.raw.fat,
      INFO_NA: info.raw.sodium,
      INFO_WGT: info.sourceWeight,
    });
    assert.deepEqual(recipe.nutrition, result.nutrition, recipe.name);
    assert.equal(recipe.calories, result.calories, recipe.name);
    assert.equal(info.status, result.nutritionInfo.status, recipe.name);
    if (info.status === 'withheld') {
      assert.ok(!recipe.diet.includes('저칼로리') && !recipe.diet.includes('고단백'), recipe.name);
    }
  }
});

test('amounts in the 식약처 text become numbers and metric units', () => {
  assert.equal(parseNumber('1⅓'), 1 + 1 / 3);
  assert.equal(parseNumber('3/4'), 0.75);
  assert.equal(parseNumber('½'), 0.5);
  assert.deepEqual(parseIngredient('연두부 75g(3/4모)'), {
    name: '연두부',
    amount: 75,
    unit: 'g',
    referenceMeasure: { amount: 0.75, unit: '모', grams: 75 },
  });
  assert.deepEqual(parseIngredient('물 300ml(1½컵)'), { name: '물', amount: 300, unit: 'ml' });
  assert.deepEqual(parseIngredient('참깨 약간'), { name: '참깨', amount: 1, unit: '약간' });
  // Modifiers are dropped so the fridge's 마늘 and 간장 match.
  assert.equal(parseIngredient('다진 마늘 2g(1/2쪽)').name, '마늘');
  assert.equal(parseIngredient('저염간장 3g(2/3작은술)').name, '간장');
  assert.equal(parseIngredient('저염간장 3g(2/3작은술)').nutritionName, '저염간장');
  assert.equal(parseIngredient('데친 시금치 20g').nutritionName, '데친 시금치');
  assert.equal(parseIngredient('생크림 13g(1큰술)').name, '생크림');
});

test('section labels, dish names and serving notes are not ingredients', () => {
  const text =
    '[1인분]조선부추 50g, 날콩가루 7g(1⅓작은술)\n·양념장 : 저염간장 3g(2/3작은술), 다진 대파 5g(1작은술), 참깨 약간\n고명\n시금치 10g(3줄기)';
  assert.deepEqual(
    parseIngredients(text).map((item) => item.name),
    ['조선부추', '날콩가루', '간장', '대파', '참깨', '시금치'],
  );
  assert.equal(parseIngredient('●양념장 :'), null);
  assert.equal(parseIngredient('새우두부계란찜'), null);
});

test('steps get a title from their main action, minutes, heat and stray letters removed', () => {
  const step = parseStep(
    '3. 시금치를 잘게 다져 그릇에 뿌리고 찜기에 넣고 중간 불에서 10분 정도 찐다.c',
  );
  assert.equal(step.title, '찌기');
  assert.equal(step.minutes, 10);
  assert.equal(step.heat, '중불');
  assert.equal(
    step.text,
    '시금치를 잘게 다져 그릇에 뿌리고 찜기에 넣고 중간 불에서 10분 정도 찐다.',
  );
  assert.equal(parseStep('1. 콩을 물에 담가 불려 둔다.').passive, true);
});

test('a row becomes a 2-serving catalog recipe with nutrition, diet tags and an https photo', () => {
  const recipe = convertRow({
    RCP_NM: '부추 콩가루 찜',
    RCP_PAT2: '반찬',
    RCP_WAY2: '찌기',
    INFO_ENG: '215',
    INFO_CAR: '20',
    INFO_PRO: '8',
    INFO_FAT: '11',
    INFO_NA: '180',
    RCP_PARTS_DTLS: '조선부추 50g, 날콩가루 7g\n·양념장 : 저염간장 3g, 참깨 약간',
    MANUAL01: '1. 부추를 4cm 길이로 썬다.a',
    MANUAL02: '2. 김이 오른 찜기에 5분간 찐다.b',
    MANUAL_IMG02: 'http://www.foodsafetykorea.go.kr/uploadimg/cook/20_1_2.png',
    ATT_FILE_NO_MAIN: 'http://www.foodsafetykorea.go.kr/uploadimg/cook/10_1_2.png',
    RCP_NA_TIP: '간장 대신 콩가루로 고소함을 더해요. 나트륨이 줄어요.',
  });
  assert.equal(recipe.name, '부추 콩가루 찜');
  assert.deepEqual(
    recipe.ingredients.map((i) => `${i.name} ${i.amount}${i.unit}`),
    ['조선부추 100g', '날콩가루 14g', '간장 6g', '참깨 1약간'],
  );
  assert.deepEqual(recipe.nutrition, { carbs: 20, protein: 8, fat: 11, sodium: 180 });
  assert.equal(recipe.calories, 215);
  assert.ok(recipe.diet.includes('비건') && recipe.diet.includes('저칼로리'));
  assert.equal(recipe.photo.url, 'https://www.foodsafetykorea.go.kr/uploadimg/cook/10_1_2.png');
  assert.equal(
    recipe.steps[1].image,
    'https://www.foodsafetykorea.go.kr/uploadimg/cook/20_1_2.png',
  );
  assert.equal(recipe.reason, '간장 대신 콩가루로 고소함을 더해요.');
  // Shrimp means it is neither vegan nor vegetarian.
  const shrimp = convertRow({
    RCP_NM: '새우 볶음',
    RCP_PARTS_DTLS: '새우 50g, 양파 30g',
    MANUAL01: '새우와 양파를 볶는다.',
  });
  assert.ok(!shrimp.diet.includes('비건') && !shrimp.diet.includes('채식'));
  assert.equal(convertRow({ RCP_NM: '빈 레시피', RCP_PARTS_DTLS: '', MANUAL01: '' }), null);
});

test('difficulty spans 초보, 중급 and 고급 from steps, heat, time and hard techniques', async () => {
  const { difficulty } = await import('./import-cookrcp.mjs');
  const step = (text, heat = '없음') => ({ text, heat });
  // Three plain steps: 초보.
  assert.equal(difficulty([step('썬다'), step('섞는다'), step('담는다')], 6, 10), 0);
  // Five steps with heat twice: 중급.
  assert.equal(
    difficulty(
      [
        step('썬다'),
        step('볶는다', '중불'),
        step('끓인다', '강불'),
        step('섞는다'),
        step('담는다'),
      ],
      8,
      25,
    ),
    1,
  );
  // Shaping dumplings and deep frying across seven steps: 고급.
  const hard = [
    '반죽을 치댄다',
    '소를 넣고 빚는다',
    '기름에 튀긴다',
    '건진다',
    '소스를 만든다',
    '버무린다',
    '담는다',
  ].map((text) => step(text, text.includes('튀긴') ? '강불' : '없음'));
  assert.equal(difficulty(hard, 12, 50), 2);
});
