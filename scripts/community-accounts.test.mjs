import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { startTestServer } from './test-server.mjs';

// The Firebase Auth emulator issues unsigned tokens; the server accepts them only in emulator mode.
const project = 'demo-hankki';
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
function token(uid, change = {}) {
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({
    iss: `https://securetoken.google.com/${project}`,
    aud: project,
    sub: uid,
    iat: now,
    exp: now + 3600,
    ...change,
  })}.`;
}

test('posts written while signed in belong to the account on every device', async () => {
  const storage = await mkdtemp(join(tmpdir(), 'hankki-accounts-'));
  const viewer = '00000000-0000-4000-8000-000000000003';
  let server;
  try {
    server = await startTestServer(storage, [
      `--FIREBASE_PROJECT_ID=${project}`,
      '--FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099',
    ]);
    const call = (path, data, auth) =>
      fetch(server.base + path, {
        method: data ? 'POST' : 'GET',
        headers: {
          ...(data ? { 'Content-Type': 'application/json' } : {}),
          ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
        },
        body: data ? JSON.stringify(data) : undefined,
      });
    const alice = token('alice'),
      bob = token('bob');

    const created = await (
      await call(
        '/api/community/posts',
        { author: '앨리스', title: '첫 글', content: '안녕' },
        alice,
      )
    ).json();
    assert.equal(created.mine, true);
    assert.equal(created.ownerUid, undefined, 'the account id is never sent to clients');

    // Another device of the same account: no owner token, still allowed.
    const feed = await (await call(`/api/community/posts?viewer=${viewer}`, null, alice)).json();
    assert.equal(feed.posts[0].mine, true);
    assert.equal(
      (await (await call(`/api/community/posts?viewer=${viewer}`, null, bob)).json()).posts[0].mine,
      false,
    );
    const edited = await call(
      `/api/community/posts/${created.id}/edit`,
      { viewer, title: '고친 글', content: '다른 기기에서 고쳤어요' },
      alice,
    );
    assert.equal(edited.status, 200);
    assert.equal((await edited.json()).title, '고친 글');

    // Someone else, a bad signature claim or an expired token cannot.
    for (const auth of [bob, token('alice', { aud: 'other' }), token('alice', { exp: 1 }), null])
      assert.equal(
        (
          await call(
            `/api/community/posts/${created.id}/edit`,
            { viewer, title: 'x', content: 'x' },
            auth,
          )
        ).status,
        403,
      );

    // Bob's post with Alice's comment; deleting Alice's account takes her post and comment only.
    const bobs = await (
      await call('/api/community/posts', { author: '밥', title: '밥의 글', content: '안녕' }, bob)
    ).json();
    await call(
      `/api/community/posts/${bobs.id}/comments`,
      { viewer, author: '앨리스', content: '반가워요' },
      alice,
    );
    assert.equal((await call('/api/community/posts/mine/delete', {}, null)).status, 401);
    const deleted = await (await call('/api/community/posts/mine/delete', {}, alice)).json();
    assert.deepEqual(deleted, { posts: 1, comments: 1 });
    const left = await (await call(`/api/community/posts?viewer=${viewer}`)).json();
    assert.deepEqual(
      left.posts.map((p) => [p.title, p.commentCount]),
      [['밥의 글', 0]],
    );
  } finally {
    await server?.stop();
    await rm(storage, { recursive: true, force: true });
  }
});
