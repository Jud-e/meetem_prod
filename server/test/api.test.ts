import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AuthProvider } from '../src/auth.js';
import { Config } from '../src/config.js';
import { MemoryStore } from '../src/memoryStore.js';
import { checkUsername } from '../src/validation.js';

const DAY = 86_400_000;
let clock = 1_800_000_000_000;

const fakeAuth = (created: Record<string, number> = {}, validAppCheck = 'good-appcheck'): AuthProvider => ({
  async verifyIdToken(t) {
    return t.startsWith('tok-') ? { uid: t.slice(4) } : null;
  },
  async verifyAppCheck(t) {
    return t === validAppCheck;
  },
  async accountCreatedAt(uid) {
    return created[uid] ?? 0;
  },
});

function setup(overrides: Partial<Config> = {}, created: Record<string, number> = {}) {
  const store = new MemoryStore();
  const config: Config = {
    appCheckEnforce: false,
    reportMinAccountAgeMs: 0,
    usernameHoldMs: 14 * DAY,
    now: () => clock,
    ...overrides,
  };
  const app = createApp({ store, auth: fakeAuth(created), config });
  store.groups.set('g1', { id: 'g1', memberIds: ['alice', 'bob', 'carol', 'dave'], excludedUserIds: [] });
  for (const u of ['alice', 'bob', 'carol', 'dave']) store.profiles.set(u, { username: u });
  const as = (uid: string) => ({ Authorization: `Bearer tok-${uid}` });
  return { store, app, as, config };
}

beforeEach(() => {
  clock = 1_800_000_000_000;
});

describe('authentication', () => {
  it('rejects requests with no token', async () => {
    const { app } = setup();
    await request(app).post('/v1/groups/g1/messages').send({ text: 'hi' }).expect(401);
  });
  it('rejects an invalid token', async () => {
    const { app } = setup();
    await request(app).post('/v1/groups/g1/messages').set('Authorization', 'Bearer nope').send({ text: 'hi' }).expect(401);
  });
  it('requires App Check when enforced', async () => {
    const { app, as } = setup({ appCheckEnforce: true });
    await request(app).post('/v1/groups/g1/messages').set(as('alice')).send({ text: 'hi' }).expect(401);
    await request(app).post('/v1/groups/g1/messages').set(as('alice')).set('X-Firebase-AppCheck', 'forged').send({ text: 'hi' }).expect(401);
    await request(app).post('/v1/groups/g1/messages').set(as('alice')).set('X-Firebase-AppCheck', 'good-appcheck').send({ text: 'hi' }).expect(201);
  });
  it('health check needs no token', async () => {
    const { app } = setup();
    await request(app).get('/health').expect(200);
  });
});

describe('messages', () => {
  it('stores the message with the server-side username and server time', async () => {
    const { app, as, store } = setup();
    await request(app).post('/v1/groups/g1/messages').set(as('alice')).send({ text: '  hello  ' }).expect(201);
    const m = store.messages[0]!.message;
    expect(m).toEqual({ senderId: 'alice', senderName: 'alice', text: 'hello', sentAt: clock });
  });
  it('refuses a client-supplied sender name or timestamp', async () => {
    const { app, as } = setup();
    await request(app).post('/v1/groups/g1/messages').set(as('alice')).send({ text: 'hi', senderName: 'bob' }).expect(400);
    await request(app).post('/v1/groups/g1/messages').set(as('alice')).send({ text: 'hi', sentAt: 1 }).expect(400);
  });
  it('rejects non-members and unknown groups identically', async () => {
    const { app, as } = setup();
    const a = await request(app).post('/v1/groups/g1/messages').set(as('mallory')).send({ text: 'hi' });
    const b = await request(app).post('/v1/groups/nope/messages').set(as('mallory')).send({ text: 'hi' });
    expect(a.status).toBe(403);
    expect(b.status).toBe(403);
    expect(a.body).toEqual(b.body);
  });
  it('rejects removed members', async () => {
    const { app, as, store } = setup();
    await store.removeMember('g1', 'dave');
    await request(app).post('/v1/groups/g1/messages').set(as('dave')).send({ text: 'hi' }).expect(403);
  });
  it('rejects empty, whitespace-only and oversized text', async () => {
    const { app, as } = setup();
    await request(app).post('/v1/groups/g1/messages').set(as('alice')).send({ text: '   ' }).expect(400);
    await request(app).post('/v1/groups/g1/messages').set(as('alice')).send({ text: 'x'.repeat(2001) }).expect(400);
    await request(app).post('/v1/groups/g1/messages').set(as('alice')).send({ text: 5 }).expect(400);
  });
  it('requires a username before chatting', async () => {
    const { app, as, store } = setup();
    store.profiles.delete('alice');
    const res = await request(app).post('/v1/groups/g1/messages').set(as('alice')).send({ text: 'hi' }).expect(403);
    expect(res.body.code).toBe('username_required');
  });
  it('rate limits bursts per account, not per other accounts', async () => {
    const { app, as } = setup();
    for (let i = 0; i < 5; i++) await request(app).post('/v1/groups/g1/messages').set(as('alice')).send({ text: `m${i}` }).expect(201);
    await request(app).post('/v1/groups/g1/messages').set(as('alice')).send({ text: 'too many' }).expect(429);
    await request(app).post('/v1/groups/g1/messages').set(as('bob')).send({ text: 'still fine' }).expect(201);
  });
  it('does not leak internals on bad JSON', async () => {
    const { app, as } = setup();
    const res = await request(app).post('/v1/groups/g1/messages').set(as('alice')).set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toMatch(/at |node_modules|SyntaxError/);
  });
  it('rejects oversized bodies', async () => {
    const { app, as } = setup();
    await request(app).post('/v1/groups/g1/messages').set(as('alice')).send({ text: 'x'.repeat(20_000) }).expect(413);
  });
});

describe('username validation', () => {
  it.each([
    ['Alex_99', 'alex_99'],
    ['  sam.k ', 'sam.k'],
  ])('normalizes %s', (raw, expected) => {
    expect(checkUsername(raw)).toEqual({ ok: true, name: expected });
  });
  it.each(['ab', 'a'.repeat(21), 'has space', 'émile', 'аlex' /* Cyrillic a */, '.dot', 'dot.', 'do..t', 'a-b', 'admin', 'Admin', 'meet.em', 'su_pport'])(
    'rejects %s',
    (raw) => {
      expect(checkUsername(raw).ok).toBe(false);
    },
  );
  it('rejects non-strings', () => {
    expect(checkUsername(42).ok).toBe(false);
    expect(checkUsername(undefined).ok).toBe(false);
  });
});

describe('usernames', () => {
  it('claims a name, then reports it taken for others', async () => {
    const { app, as } = setup();
    await request(app).post('/v1/username').set(as('erin')).send({ username: 'Erin_K' }).expect(200);
    const res = await request(app).post('/v1/username').set(as('frank')).send({ username: 'erin_k' });
    expect(res.status).toBe(409);
    const avail = await request(app).get('/v1/username/available?name=erin_k').set(as('frank'));
    expect(avail.body.available).toBe(false);
  });
  it('is idempotent for the owner', async () => {
    const { app, as } = setup();
    await request(app).post('/v1/username').set(as('erin')).send({ username: 'erin_k' }).expect(200);
    await request(app).post('/v1/username').set(as('erin')).send({ username: 'erin_k' }).expect(200);
  });
  it('holds a released name for the previous owner for 14 days', async () => {
    const { app, as } = setup();
    await request(app).post('/v1/username').set(as('erin')).send({ username: 'erin_k' }).expect(200);
    await request(app).post('/v1/username').set(as('erin')).send({ username: 'erin_new' }).expect(200);
    // Someone else can't grab the old name during the hold...
    await request(app).post('/v1/username').set(as('mallory')).send({ username: 'erin_k' }).expect(409);
    // ...but the previous owner can take it back.
    await request(app).post('/v1/username').set(as('erin')).send({ username: 'erin_k' }).expect(200);
  });
  it('releases the hold after the cooldown', async () => {
    const { app, as } = setup();
    await request(app).post('/v1/username').set(as('erin')).send({ username: 'erin_k' }).expect(200);
    await request(app).post('/v1/username').set(as('erin')).send({ username: 'erin_new' }).expect(200);
    clock += 15 * DAY;
    await request(app).post('/v1/username').set(as('mallory')).send({ username: 'erin_k' }).expect(200);
  });
  it('rejects invalid names and extra fields', async () => {
    const { app, as } = setup();
    await request(app).post('/v1/username').set(as('erin')).send({ username: 'admin' }).expect(400);
    await request(app).post('/v1/username').set(as('erin')).send({ username: 'okname', uid: 'bob' }).expect(400);
  });
  it('limits availability probing', async () => {
    const { app, as } = setup();
    for (let i = 0; i < 20; i++) await request(app).get(`/v1/username/available?name=probe${i}`).set(as('mallory')).expect(200);
    await request(app).get('/v1/username/available?name=probe99').set(as('mallory')).expect(429);
  });
});

describe('reports', () => {
  const report = (app: ReturnType<typeof setup>['app'], as: ReturnType<typeof setup>['as'], by: string, target = 'carol') =>
    request(app).post('/v1/groups/g1/reports').set(as(by)).send({ reportedUserId: target, reason: 'spam' });

  it('removes a member after 3 different reporters', async () => {
    const { app, as, store } = setup();
    expect((await report(app, as, 'alice')).body.removed).toBe(false);
    expect((await report(app, as, 'bob')).body.removed).toBe(false);
    const third = await report(app, as, 'dave');
    expect(third.status).toBe(201);
    expect(third.body.removed).toBe(true);
    expect(store.groups.get('g1')!.memberIds).not.toContain('carol');
    expect(store.groups.get('g1')!.excludedUserIds).toContain('carol');
  });
  it('does not count the same reporter twice', async () => {
    const { app, as, store } = setup();
    await report(app, as, 'alice');
    const again = await report(app, as, 'alice');
    expect(again.body.alreadyReported).toBe(true);
    await report(app, as, 'alice');
    expect(store.groups.get('g1')!.memberIds).toContain('carol');
  });
  it('rejects self-reports, non-member reporters and non-member targets', async () => {
    const { app, as } = setup();
    await report(app, as, 'alice', 'alice').then((r) => expect(r.status).toBe(400));
    await report(app, as, 'mallory').then((r) => expect(r.status).toBe(403));
    await report(app, as, 'alice', 'stranger').then((r) => expect(r.status).toBe(403));
  });
  it('rejects unknown reasons and extra fields', async () => {
    const { app, as } = setup();
    await request(app).post('/v1/groups/g1/reports').set(as('alice')).send({ reportedUserId: 'carol', reason: 'because' }).expect(400);
    await request(app).post('/v1/groups/g1/reports').set(as('alice')).send({ reportedUserId: 'carol', reason: 'spam', weight: 3 }).expect(400);
  });
  it('blocks brand-new accounts from reporting when the age gate is on', async () => {
    const { app, as, store } = setup({ reportMinAccountAgeMs: DAY }, { alice: clock - 2 * DAY, bob: clock - 3600_000, dave: 0 });
    await report(app, as, 'alice').then((r) => expect(r.status).toBe(201));
    await report(app, as, 'bob').then((r) => expect(r.status).toBe(403));
    await report(app, as, 'dave').then((r) => expect(r.status).toBe(403));
    expect(store.tallies.get('g1_carol')).toEqual(['alice']);
  });
  it('limits how many reports one account can file per hour', async () => {
    const { app, as } = setup();
    for (let i = 0; i < 10; i++) {
      // Different targets in a 4-member group repeat; reusing the same target is fine for limiter testing.
      await request(app).post('/v1/groups/g1/reports').set(as('alice')).send({ reportedUserId: 'carol', reason: 'spam' });
    }
    await report(app, as, 'alice').then((r) => expect(r.status).toBe(429));
  });
});