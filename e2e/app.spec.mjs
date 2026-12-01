import { test, expect } from '@playwright/test';

const tabs = ['홈', '내 냉장고', '저장', '커뮤니티', '마이페이지'];

/** Fails the test on uncaught page errors (React crashes, bad imports). */
test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.errors = errors;
});
test.afterEach(async ({ page }) => {
  expect(page.errors, 'uncaught errors in the page').toEqual([]);
});

async function addIngredients(page, text) {
  await page.getByRole('tab', { name: '내 냉장고' }).click();
  await page.getByPlaceholder('예: 달걀, 토마토, 대파').fill(text);
  await page.getByText('추가', { exact: true }).click();
}

async function recommendAndOpen(page, name) {
  await addIngredients(page, '달걀, 토마토, 대파');
  // The first search looks through registered recipes. On a fresh server there are none and
  // the result page offers the AI suggestion; once an earlier test made the recipe with AI it
  // has joined the catalog and is found directly. Either way the results page opens.
  await page.getByText('이 재료로 요리 찾기').click();
  const recipe = page.getByRole('button', { name: `${name} 레시피 보기` }).first();
  const ai = page.getByText('AI로 새 레시피 제안받기');
  await expect(recipe.or(ai).first()).toBeVisible();
  if (!(await recipe.isVisible())) {
    await expect(page.getByText('등록된 레시피 중에는 맞는 요리가 없어요')).toBeVisible();
    await ai.click();
    await expect(page.getByText(/가지 요리를 찾았어요/).first()).toBeVisible();
  }
  await page
    .getByRole('button', { name: `${name} 레시피 보기` })
    .first()
    .click();
  await expect(page.getByText('요리 시작하기')).toBeVisible();
}

test('앱이 열리고 모든 탭으로 이동할 수 있다', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('뭘 해먹을까요?')).toBeVisible();
  await expect(page.getByRole('button', { name: '분식 요리', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '퓨전 요리', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '전체 요리', exact: true }).click();
  await expect(page.getByRole('tab', { name: '한식', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: '분식', exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: '퓨전', exact: true })).toHaveCount(0);
  for (const name of tabs) {
    const tab = page.getByRole('tab', { name });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
  }
  await page.getByRole('tab', { name: '커뮤니티' }).click();
  await expect(page.getByRole('button', { name: '글쓰기' })).toBeVisible();
});

test('재료 입력 → AI 추천 → 상세 → 저장, 새로고침 후에도 유지', async ({ page }) => {
  await page.goto('/');
  await recommendAndOpen(page, '토마토 달걀볶음');
  await expect(page.getByText('알레르기 성분')).toBeVisible();
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByRole('button', { name: '저장 취소', exact: true })).toBeVisible();

  await page.reload();
  const saved = page.getByRole('tab', { name: /저장/ });
  await expect(saved).toContainText('1');
  await saved.click();
  await expect(
    page.getByRole('button', { name: '토마토 달걀볶음 레시피 보기' }).first(),
  ).toBeVisible();
  // Pantry ingredients are stored on the device as well.
  await page.getByRole('tab', { name: '내 냉장고' }).click();
  await expect(page.getByText('토마토', { exact: true }).first()).toBeVisible();
});

test('인분을 바꾸면 재료 양이 함께 바뀐다', async ({ page }) => {
  await page.goto('/');
  await recommendAndOpen(page, '토마토 달걀볶음');
  await expect(page.getByText('2개').first()).toBeVisible();
  await page.getByRole('button', { name: '1인분 늘리기' }).click();
  await page.getByRole('button', { name: '1인분 늘리기' }).click();
  await expect(page.getByText('4인분').first()).toBeVisible();
  await expect(page.getByText('4개').first()).toBeVisible();
});

test('조리 모드: 단계 이동과 타이머 완료 안내', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await recommendAndOpen(page, '토마토 달걀볶음');
  await page.getByText('요리 시작하기').click();
  const cooking = page.getByRole('dialog');
  await expect(cooking.getByText('1 / 2단계')).toBeVisible();
  await expect(cooking.getByText('01:00')).toBeVisible();

  await cooking.getByText('타이머 시작').click();
  await page.clock.runFor(10_000);
  await expect(cooking.getByText('00:50')).toBeVisible();
  // The web build explains that the timer only runs while the screen is open.
  await expect(cooking.getByText(/웹에서는 이 화면이 열려 있는 동안/)).toBeVisible();
  await page.clock.runFor(51_000);
  await expect(cooking.getByText(/타이머가 끝났어요/).first()).toBeVisible();

  await cooking.getByText('다음 단계', { exact: true }).click();
  await expect(cooking.getByText('2 / 2단계')).toBeVisible();
  await expect(cooking.getByText('익히기').first()).toBeVisible();
  await cooking.getByText('이전', { exact: true }).click();
  await expect(cooking.getByText('1 / 2단계')).toBeVisible();
});

test('장보기 리스트에 추가하고 체크할 수 있다', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: '내 냉장고' }).click();
  await page.getByLabel('장보기 재료 입력').fill('두부');
  await page.getByLabel('장보기 재료 입력').press('Enter');
  const item = page.getByRole('checkbox', { name: '두부 구매 전' });
  await expect(item).not.toBeChecked();
  await item.click();
  await expect(page.getByRole('checkbox', { name: '두부 구매 완료' })).toBeChecked();
  // Bought items move to their own group, and the summary shows nothing left to buy.
  await expect(page.getByText('산 재료 1개')).toBeVisible();
  await expect(page.getByText('다 샀어요!', { exact: false })).toBeVisible();
});

test('냉장고 칩에서 수량·소비기한을 편집하고 다시 열 수 있다', async ({ page }, testInfo) => {
  await page.goto('/');
  await addIngredients(page, '달걀, 토마토, 대파');
  const chip = page.getByRole('button', { name: /^토마토.*눌러서 수정$/ });
  await chip.click();
  await expect(chip).toHaveAttribute('aria-selected', 'true');
  await page.getByLabel('수량', { exact: true }).fill('3');
  await page.getByLabel('단위', { exact: true }).fill('개');
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
  await page.getByLabel('소비기한 (선택)', { exact: true }).fill(today);
  const save = page.getByRole('button', { name: '저장', exact: true });
  await save.scrollIntoViewIfNeeded();
  await expect(save).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('fridge-editor.png') });
  await save.click();
  await expect(page.getByText('🚪 먼저 쓸 재료', { exact: true })).toBeVisible();
  await expect(chip).toHaveAttribute('aria-selected', 'false');
  await page.reload();
  await page.getByRole('tab', { name: '내 냉장고' }).click();
  await chip.click();
  await expect(page.getByLabel('수량', { exact: true })).toHaveValue('3');
  await expect(page.getByLabel('소비기한 (선택)', { exact: true })).toHaveValue(today);
  await page.getByRole('button', { name: '닫기', exact: true }).click();
  await expect(page.getByLabel('수량', { exact: true })).toHaveCount(0);
  const preferences = page.getByRole('button', { name: /추천 설정/ });
  await preferences.scrollIntoViewIfNeeded();
  await expect(preferences).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('fridge-bottom.png') });
});

test('커뮤니티에 글을 올리고 좋아요·댓글을 남길 수 있다', async ({ page }) => {
  const title = `E2E 후기 ${Date.now()}`;
  await page.goto('/');
  await page.getByRole('tab', { name: '커뮤니티' }).click();
  await page.getByRole('button', { name: '글쓰기' }).click();
  await page.getByLabel('닉네임').fill('테스터');
  await page.getByLabel('제목').fill(title);
  await page.getByLabel('요리 이야기').fill('토마토 달걀볶음을 만들어 봤어요. 간단하고 맛있어요.');
  await page.getByText('게시하기').click();

  const post = page.getByRole('button', { name: `${title} 게시글 보기` });
  await expect(post).toBeVisible();
  await page.getByText('좋아요 0').first().click();
  await expect(page.getByText('좋아요 1').first()).toBeVisible();

  await post.click();
  await page.getByLabel('댓글 닉네임').fill('테스터2');
  await page.getByLabel('댓글', { exact: true }).fill('저도 해볼게요!');
  await page.getByText('댓글 남기기').click();
  await expect(page.getByText('저도 해볼게요!')).toBeVisible();
});
