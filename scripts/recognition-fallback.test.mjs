import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startTestServer } from './test-server.mjs';

test('OpenAI vision runs only when YOLO finds nothing, and is charged to the AI quota', async () => {
  let yoloFinds = true;
  let openAiFails = false;
  const openAiBodies = [];
  const provider = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/detect') {
      res.end(
        JSON.stringify({
          image: { width: 100, height: 100 },
          detections: yoloFinds
            ? [{ label: 'carrot', confidence: 0.9, box: [0.1, 0.1, 0.5, 0.5] }]
            : [],
        }),
      );
      return;
    }
    if (req.url === '/v1/responses') {
      openAiBodies.push(JSON.parse(Buffer.concat(chunks).toString()));
      if (openAiFails) {
        res.writeHead(500).end('{}');
        return;
      }
      const text = JSON.stringify({ ingredients: ['달걀', ' 양파 ', '달걀', ''] });
      res.end(JSON.stringify({ output: [{ content: [{ type: 'output_text', text }] }] }));
      return;
    }
    res.writeHead(404).end('{}');
  });
  await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve));
  const port = provider.address().port;
  const storage = await mkdtemp(join(tmpdir(), 'hankki-fallback-'));
  let server;
  try {
    server = await startTestServer(storage, [
      `--YOLO_URL=http://127.0.0.1:${port}`,
      '--OPENAI_API_KEY=fixture-key',
      `--OPENAI_BASE_URL=http://127.0.0.1:${port}/v1`,
      '--AI_REQUESTS_PER_HOUR=2',
    ]);
    const image = 'data:image/jpeg;base64,' + Buffer.from([255, 216, 255, 0]).toString('base64');
    const recognize = async () =>
      (
        await fetch(server.base + '/api/recognize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image }),
        })
      ).json();

    // YOLO found something: OpenAI is never called and no AI quota is used.
    for (let i = 0; i < 3; i++) assert.equal((await recognize()).provider, 'yolo');
    assert.equal(openAiBodies.length, 0);

    // YOLO found nothing: one OpenAI vision call with the same photo.
    yoloFinds = false;
    const fallback = await recognize();
    assert.equal(fallback.provider, 'openai');
    assert.deepEqual(fallback.ingredients, ['달걀', '양파']);
    assert.deepEqual(fallback.detections, []);
    assert.deepEqual(fallback.image, { width: 100, height: 100 });
    assert.equal(openAiBodies.length, 1);
    const content = openAiBodies[0].input[0].content;
    assert.equal(content.find((part) => part.type === 'input_image').image_url, image);

    // An OpenAI failure keeps the empty YOLO result with a message instead of an error.
    openAiFails = true;
    const failed = await recognize();
    assert.equal(failed.provider, 'yolo');
    assert.deepEqual(failed.ingredients, []);
    assert.match(failed.message, /실패/);

    // The hourly AI quota (2) is now used up: no further OpenAI calls.
    openAiFails = false;
    const limited = await recognize();
    assert.equal(limited.provider, 'yolo');
    assert.match(limited.message, /한도/);
    assert.equal(openAiBodies.length, 2);
  } finally {
    await server?.stop();
    provider.close();
    await rm(storage, { recursive: true, force: true });
  }
});
