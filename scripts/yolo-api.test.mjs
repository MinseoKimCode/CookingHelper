import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startTestServer } from './test-server.mjs';

test('YOLO recognition sends image bytes privately, validates boxes and never needs an OpenAI key', async () => {
  const requests = [];
  let mode = 'ok';
  const provider = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    requests.push({ path: req.url, headers: req.headers, body: Buffer.concat(chunks) });
    res.setHeader('Content-Type', 'application/json');
    if (mode === 'malformed') {
      res.end('not json');
      return;
    }
    if (mode === 'null') {
      res.end('null');
      return;
    }
    if (mode === 'down') {
      res.writeHead(503).end('{}');
      return;
    }
    if (mode === 'large') {
      res.end(' '.repeat(128 * 1024 + 1));
      return;
    }
    const detection = {
      label: 'carrot',
      name: 'wrong upstream name',
      confidence: 0.9,
      box: [0.1, 0.2, 0.5, 0.8],
    };
    if (mode === 'bad') detection.box[2] = 2;
    res.end(
      JSON.stringify({
        image: { width: 100, height: 200 },
        detections:
          mode === 'empty'
            ? []
            : [detection, detection, { label: 'person', confidence: 0.9, box: [0, 0, 1, 1] }],
      }),
    );
  });
  await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve));
  const storage = await mkdtemp(join(tmpdir(), 'hankki-yolo-'));
  let server;
  try {
    server = await startTestServer(storage, [
      `--YOLO_URL=http://127.0.0.1:${provider.address().port}`,
      '--YOLO_API_KEY=private-test-key',
      '--AI_REQUESTS_PER_HOUR=100',
    ]);
    const image = 'data:image/jpeg;base64,' + Buffer.from([255, 216, 255, 0]).toString('base64');
    const recognize = (value = image) =>
      fetch(server.base + '/api/recognize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: value }),
      });
    let response = await recognize();
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.provider, 'yolo');
    assert.deepEqual(result.ingredients, ['당근']);
    assert.equal(result.detections.length, 2);
    assert.equal(result.detections[0].name, '당근');
    assert.deepEqual(result.image, { width: 100, height: 200 });
    assert.equal(requests[0].path, '/detect');
    assert.equal(requests[0].headers.authorization, 'Bearer private-test-key');
    assert.equal(requests[0].headers['content-type'], 'image/jpeg');
    assert.deepEqual([...requests[0].body], [255, 216, 255, 0]);
    assert.equal((await recognize('data:image/jpeg;base64,YmFk')).status, 400);
    assert.equal(requests.length, 1);
    mode = 'empty';
    assert.deepEqual((await (await recognize()).json()).ingredients, []);
    for (const [scenario, status] of [
      ['malformed', 502],
      ['null', 502],
      ['bad', 502],
      ['large', 502],
      ['down', 503],
    ]) {
      mode = scenario;
      assert.equal((await recognize()).status, status);
    }
    await new Promise((resolve, reject) =>
      provider.close((error) => (error ? reject(error) : resolve())),
    );
    assert.equal((await recognize()).status, 503);
  } finally {
    await server?.stop();
    provider.close();
    await rm(storage, { recursive: true, force: true });
  }
});
