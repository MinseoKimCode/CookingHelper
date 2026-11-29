import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startTestServer } from './test-server.mjs';

test('the local edge-tts service speaks each sentence once; replays come from the cache', async () => {
  const calls = [];
  let down = false;
  const service = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    calls.push({ path: req.url, headers: req.headers, body: JSON.parse(Buffer.concat(chunks)) });
    if (down) return res.writeHead(503).end('{}');
    res.setHeader('Content-Type', 'audio/mpeg');
    res.end(Buffer.alloc(1500, 3));
  });
  await new Promise((resolve) => service.listen(0, '127.0.0.1', resolve));
  const storage = await mkdtemp(join(tmpdir(), 'hankki-tts-'));
  let server;
  try {
    server = await startTestServer(storage, [
      `--YOLO_URL=http://127.0.0.1:${service.address().port}`,
      '--YOLO_API_KEY=private-service-key',
      `--TTS_CACHE=${join(storage, 'tts')}`,
    ]);
    const speak = (text) => fetch(`${server.base}/api/tts?text=${encodeURIComponent(text)}`);
    assert.equal((await (await fetch(server.base + '/api/status')).json()).ttsEnabled, true);

    const first = await speak('2단계, 밥을 <넣고> & 볶아요.');
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('content-type'), 'audio/mpeg');
    assert.match(first.headers.get('cache-control'), /max-age=2592000/);
    assert.equal((await first.arrayBuffer()).byteLength, 1500);
    assert.equal(calls[0].path, '/tts');
    assert.equal(calls[0].headers.authorization, 'Bearer private-service-key');
    assert.deepEqual(calls[0].body, {
      text: '2단계, 밥을 <넣고> & 볶아요.',
      voice: 'ko-KR-SunHiNeural',
      rate: '-4%',
    });

    // Same sentence (even with different spacing): served from the cache.
    assert.equal((await speak('  2단계,  밥을 <넣고>   & 볶아요. ')).status, 200);
    assert.equal(calls.length, 1);
    assert.equal((await readdir(join(storage, 'tts'))).filter((f) => f.endsWith('.mp3')).length, 1);

    // Bad input never reaches the service.
    for (const text of ['', ' ', '가'.repeat(601), '줄\u0000바꿈'])
      assert.equal((await speak(text)).status, 400);
    assert.equal(calls.length, 1);

    // Service failing or off: clear errors, and the app uses the device voice.
    down = true;
    assert.equal((await speak('3단계')).status, 502);
    service.close();
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal((await speak('4단계')).status, 503);
  } finally {
    await server?.stop();
    service.close();
    await rm(storage, { recursive: true, force: true });
  }
});

test('TTS_ENABLED=false turns the natural voice off and status reports it', async () => {
  const storage = await mkdtemp(join(tmpdir(), 'hankki-tts-off-'));
  let server;
  try {
    server = await startTestServer(storage, [
      '--TTS_ENABLED=false',
      `--TTS_CACHE=${join(storage, 'tts')}`,
    ]);
    assert.equal((await (await fetch(server.base + '/api/status')).json()).ttsEnabled, false);
    assert.equal(
      (await fetch(`${server.base}/api/tts?text=${encodeURIComponent('안녕')}`)).status,
      503,
    );
  } finally {
    await server?.stop();
    await rm(storage, { recursive: true, force: true });
  }
});
