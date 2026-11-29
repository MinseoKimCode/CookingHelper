import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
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

/** A tiny real PNG so the server can read the photo size itself. */
function png(width, height) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 0; // grayscale
  const rows = Buffer.alloc((width + 1) * height); // filter byte 0 + black pixels
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('with no YOLO service (single-server deployment), photos go straight to OpenAI vision', async () => {
  const openAi = http.createServer(async (req, res) => {
    for await (const chunk of req) void chunk;
    res.setHeader('Content-Type', 'application/json');
    const text = JSON.stringify({ ingredients: ['두부'] });
    res.end(JSON.stringify({ output: [{ content: [{ type: 'output_text', text }] }] }));
  });
  await new Promise((resolve) => openAi.listen(0, '127.0.0.1', resolve));
  // A port nobody listens on stands in for the missing YOLO service.
  const closed = http.createServer();
  await new Promise((resolve) => closed.listen(0, '127.0.0.1', resolve));
  const deadPort = closed.address().port;
  await new Promise((resolve) => closed.close(resolve));
  const storage = await mkdtemp(join(tmpdir(), 'hankki-noyolo-'));
  let server;
  try {
    server = await startTestServer(storage, [
      `--YOLO_URL=http://127.0.0.1:${deadPort}`,
      '--OPENAI_API_KEY=fixture-key',
      `--OPENAI_BASE_URL=http://127.0.0.1:${openAi.address().port}/v1`,
    ]);
    const image = 'data:image/png;base64,' + png(4, 3).toString('base64');
    const response = await fetch(server.base + '/api/recognize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.provider, 'openai');
    assert.deepEqual(result.ingredients, ['두부']);
    assert.deepEqual(result.image, { width: 4, height: 3 });
  } finally {
    await server?.stop();
    openAi.close();
    await rm(storage, { recursive: true, force: true });
  }
});
