import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { startTestServer } from './test-server.mjs';

const explain = (base, forwarded, body = { name: '감자볶음', reason: '감자가 있어요' }) =>
  fetch(base + '/api/explain', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': forwarded },
    body: JSON.stringify(body),
  });

test('behind a trusted proxy each visitor gets an AI quota and rejected input is refunded', async () => {
  const storage = await mkdtemp(join(tmpdir(), 'hankki-client-address-'));
  let server;
  try {
    server = await startTestServer(storage, [
      '--TRUSTED_PROXY_HOPS=1',
      '--AI_REQUESTS_PER_HOUR=1',
      '--AI_TOTAL_REQUESTS_PER_DAY=10',
    ]);
    // No OpenAI key: an accepted request reaches the AI layer and fails with 503, but is charged.
    assert.equal((await explain(server.base, 'spoofed, 198.51.100.1')).status, 503);
    // The proxy-appended entry identifies the visitor; the client-written part is ignored.
    assert.equal((await explain(server.base, 'other, 198.51.100.1')).status, 429);
    // A different visitor behind the same proxy has a quota of their own.
    assert.equal((await explain(server.base, '198.51.100.2')).status, 503);
    // Rejected input never calls the AI, so it does not use up the visitor's quota.
    for (let i = 0; i < 3; i++)
      assert.equal((await explain(server.base, '198.51.100.3', {})).status, 400);
    assert.equal((await explain(server.base, '198.51.100.3')).status, 503);

    // Viewer IDs are client-made, so one address can like a post only a few times.
    const send = (path, body, forwarded = '198.51.100.9') =>
      fetch(server.base + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': forwarded },
        body: JSON.stringify(body),
      });
    const created = await (
      await send('/api/community/posts', { author: '테스터', title: '감자', content: '맛있어요' })
    ).json();
    const like = (n, liked = true, forwarded) =>
      send(
        `/api/community/posts/${created.id}/like`,
        { viewer: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, liked },
        forwarded,
      );
    for (let n = 1; n <= 3; n++) assert.equal((await like(n)).status, 200);
    assert.equal((await like(4)).status, 429);
    // Another household is unaffected, and undoing a like frees a slot.
    const other = await (await like(5, true, '198.51.100.10')).json();
    assert.equal(other.likeCount, 4);
    assert.equal(other.likeSources, undefined);
    assert.equal((await like(1, false)).status, 200);
    assert.equal((await like(4)).status, 200);
  } finally {
    if (server) await server.stop();
    await rm(storage, { recursive: true, force: true });
  }
});
