import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { friendlyText, guideSteps, stepMeta } from '../mobile/stepGuide.ts';

test('manual-style and formal steps read as friendly requests', () => {
  const cases = [
    ['손질된 새우를 끓는 물에 데쳐 건진다.', '손질된 새우를 끓는 물에 데쳐 건져 주세요.'],
    ['양파를 채 썬다.', '양파를 채 썰어 주세요.'],
    ['소스를 만든다.', '소스를 만들어 주세요.'],
    ['감자를 자른다.', '감자를 잘라 주세요.'],
    ['고기를 굽는다.', '고기를 구워 주세요.'],
    ['국물을 붓는다.', '국물을 부어 주세요.'],
    ['오븐에서 구워준다.', '오븐에서 구워 주세요.'],
    ['물에 담가둔다.', '물에 담가 두세요.'],
    ['한 번 더 볶아서 완성한다.', '한 번 더 볶아서 완성해요.'],
    ['곁들여 먹는다.', '곁들여 드세요.'],
    ['토마토를 썰어 준비합니다.', '토마토를 썰어 준비해 주세요.'],
    ['10분간 익힙니다. 익었으면 불을 끕니다.', '10분간 익혀 주세요. 익었으면 불을 꺼 주세요.'],
    ['거품이 생기지 않도록 저어 섞습니다.', '거품이 생기지 않도록 저어 섞어 주세요.'],
    ['이미 친절해요.', '이미 친절해요.'],
  ];
  for (const [input, expected] of cases) assert.equal(friendlyText(input), expected, input);
  assert.equal(friendlyText('새우(1)를 섞는다.', 3), '새우(1단계)를 섞어 주세요.');
});

test('nearly every public recipe step is converted', () => {
  const recipes = JSON.parse(
    readFileSync(new URL('../src/main/resources/public-recipes.json', import.meta.url), 'utf8'),
  );
  const steps = recipes.flatMap((r) => r.steps);
  const left = steps.filter((s) => /다[.!]?$/.test(friendlyText(s.text).trim()));
  assert.ok(left.length / steps.length < 0.01, `${left.length} of ${steps.length} left`);
});

test('heat in words, honest time and a cue for when to move on', () => {
  const [fry, cut, ai] = guideSteps({
    source: 'public',
    steps: [
      { title: '굽기', text: '베이컨을 넣고 굽는다.', minutes: 2, heat: '없음' },
      { title: '재료 손질', text: '양파를 썬다.', minutes: 2, heat: '없음' },
      { title: '끓이기', text: '국물이 끓을 때까지 끓인다. 5분', minutes: 5, heat: 'medium' },
    ],
  });
  assert.equal(stepMeta(fry), '보통 중약불');
  assert.match(fry.tip, /노릇/);
  assert.match(fry.tip, /속까지/);
  assert.equal(stepMeta(cut), '불 없이');
  assert.equal(stepMeta(ai), '약 5분 · 중불');
  assert.equal(ai.tip, undefined, 'the step already says when to stop');
});

test('dish names and past steaming do not turn other steps into steaming', () => {
  const [season, sauce, broth, steam] = guideSteps({
    source: 'public',
    steps: [
      { title: '찌기', text: '배즙을 찌개에 넣어 간을 맞춘다.', minutes: 2, heat: '' },
      { title: '조리하기', text: '전복찜에 소스를 바른다.', minutes: 2, heat: '' },
      { title: '끓이기', text: '굴을 쪄낸 물에 멸치를 넣고 끓인다.', minutes: 2, heat: '' },
      { title: '찌기', text: '찜기에 만두를 넣고 10분간 찐다.', minutes: 10, heat: '' },
    ],
  });
  assert.equal(season.tip, undefined);
  assert.equal(season.heat, '');
  assert.equal(sauce.tip, undefined);
  assert.equal(sauce.heat, '');
  assert.match(broth.tip, /끓어오르면/);
  assert.equal(broth.heat, '중불');
  assert.match(steam.tip, /뜨거운 김/);
  assert.doesNotMatch(steam.tip, /젓가락|김이 오른 뒤부터/);
});
