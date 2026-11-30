// Starts the built Spring Boot jar with the exported web UI and a local stand-in for OpenAI,
// so the browser tests never spend API money or depend on the network.
// Used as the Playwright webServer: it keeps running until Playwright stops it.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import sharp from 'sharp';

const port = Number(process.env.E2E_PORT || 3100);
const root = resolve(import.meta.dirname, '..');
if (!existsSync(join(root, 'dist', 'index.html')))
  throw new Error('dist/ is missing. Run `npm run build:web` first.');
const jars = (await readdir(join(root, 'build/libs'))).filter(
  (n) => n.endsWith('.jar') && !n.endsWith('-plain.jar'),
);
if (jars.length !== 1) throw new Error('Run `npm run build:api` first (build/libs/*.jar).');

function step(title, text, minutes, passive = false) {
  return { title, text, minutes, heat: '중약불', technique: 'basic', passive };
}
function recipe(name, ingredients, time, servings) {
  return {
    name,
    subtitle: 'E2E 시험 메뉴',
    category: '한 끼',
    reason: '입력한 재료로 바로 만들 수 있어요.',
    pair: '따뜻한 밥과 잘 어울려요.',
    time,
    level: 0,
    cuisine: 'korean',
    method: '볶음',
    ingredients: ingredients.map(([n, amount, unit]) => ({
      name: n,
      amount: (amount * servings) / 2,
      unit,
    })),
    prepTime: 3,
    restTime: 0,
    calories: 320,
    cost: 2500,
    tools: [{ name: '팬', required: true }],
    tips: '중약불로 천천히 익혀요.',
    storage: '냉장 1일 보관해요.',
    steps: [
      step('준비', '재료를 먹기 좋게 손질해 준비하세요.', 1),
      step('익히기', '팬에 재료를 넣고 중약불에서 익히세요.', 1, true),
    ],
    swaps: [],
  };
}
function embeddedJson(text) {
  const start = text.indexOf('{');
  for (let end = text.length; end > start; end--) {
    try {
      return JSON.parse(text.slice(start, end));
    } catch {
      /* Prompt can have prose after the JSON. */
    }
  }
  return {};
}

// A plain dish-colored square stands in for generated food photos.
const photo = (
  await sharp({ create: { width: 64, height: 64, channels: 3, background: '#e9a86b' } })
    .jpeg()
    .toBuffer()
).toString('base64');

const provider = http.createServer(async (req, res) => {
  if (req.url?.endsWith('/images/generations')) {
    for await (const _ of req);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ data: [{ b64_json: photo }] }));
    return;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
  } catch {
    res.writeHead(400);
    res.end('{}');
    return;
  }
  const schema = body.text?.format?.schema?.properties || {};
  const prompt = body.input?.[0]?.content?.[0]?.text || '';
  let result;
  if (schema.reviews) {
    const context = embeddedJson(prompt);
    result = {
      reviews: (context.recipes || []).map((_, index) => ({
        index,
        valid: true,
        recognizedDish: true,
        nameMatchesRecipe: true,
        methodMatchesRecipe: true,
        level: 0,
        reason: 'E2E 독립 검토를 통과했어요.',
      })),
    };
  } else if (schema.recipes || schema.menus) {
    const servings = embeddedJson(prompt)['설정']?.servings || 2;
    result = {
      recipes: [
        recipe(
          '토마토 달걀볶음',
          [
            ['달걀', 2, '개'],
            ['토마토', 1, '개'],
            ['대파', 0.5, '대'],
          ],
          10,
          servings,
        ),
        recipe(
          '대파 달걀국',
          [
            ['달걀', 2, '개'],
            ['대파', 1, '대'],
            ['물', 500, 'ml'],
          ],
          15,
          servings,
        ),
      ],
    };
    // Recommendation first picks menus, then writes each picked menu in its own request.
    const menuText = prompt.split('정확히 1개를 넣으세요: ')[1];
    if (schema.menus)
      result = {
        menus: result.recipes.map((r) => ({
          name: r.name,
          method: r.method,
          mainIngredient: r.ingredients[0].name,
        })),
      };
    else if (menuText) {
      const picked = JSON.parse(menuText).name;
      result.recipes = result.recipes.filter((r) => r.name === picked);
    }
  } else if (schema.ingredients) result = { ingredients: ['달걀', '토마토'] };
  else if (schema.explanation) result = { explanation: 'E2E 설명이에요.' };
  else result = { title: 'E2E 길라잡이', message: '불 세기를 중약불로 유지해주세요.' };
  res.setHeader('Content-Type', 'application/json');
  res.end(
    JSON.stringify({
      output: [{ content: [{ type: 'output_text', text: JSON.stringify(result) }] }],
    }),
  );
});
await new Promise((ok) => provider.listen(0, '127.0.0.1', ok));

const storage = await mkdtemp(join(tmpdir(), 'hankki-e2e-'));
const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java';
const server = spawn(
  java,
  [
    '-jar',
    join(root, 'build/libs', jars[0]),
    `--server.port=${port}`,
    '--server.address=127.0.0.1',
    // Serve the freshly exported dist/ even if the jar was built before it.
    `--spring.web.resources.static-locations=file:${join(root, 'dist')}/,classpath:/static/`,
    '--OPENAI_API_KEY=e2e-fixture-key',
    `--OPENAI_BASE_URL=http://127.0.0.1:${provider.address().port}/v1`,
    '--AI_REQUESTS_PER_HOUR=500',
    '--AI_TOTAL_REQUESTS_PER_DAY=5000',
    '--WRITE_REQUESTS_PER_MINUTE=500',
    '--YOUTUBE_API_KEY=',
    '--TTS_ENABLED=false',
    '--YOLO_URL=http://127.0.0.1:9',
    `--COMMUNITY_STORAGE=${join(storage, 'community')}`,
    `--RECIPE_PHOTO_STORAGE=${join(storage, 'photos')}`,
    `--RECIPE_STATS_STORAGE=${join(storage, 'stats')}`,
    `--MODERATION_STORAGE=${join(storage, 'moderation')}`,
    '--STARTER_RECIPES=false',
  ],
  { stdio: ['ignore', 'inherit', 'inherit'], cwd: root },
);

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  if (server.exitCode === null)
    await new Promise((ok) => {
      server.once('exit', ok);
      server.kill();
    });
  provider.close();
  await rm(storage, { recursive: true, force: true }).catch(() => undefined);
  process.exit(0);
}
server.once('exit', (code) => {
  if (!stopping) {
    console.error(`API server exited (${code})`);
    process.exit(1);
  }
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => void stop());
