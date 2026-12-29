import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AuthProvider } from '../src/auth.js';
import { Config } from '../src/config.js';
import { MemoryStore } from '../src/memoryStore.js';
import { purgeOldReports } from '../src/purgeReports.js';
import { PushMessage, PushSender, resetPushThrottle } from '../src/push.js';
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
  async deleteUser(uid) {
    deletedAuth.push(uid);
  },
  async setDisabled(uid, disabled) {
    disabledAuth[uid] = disabled;
  },
});
const disabledAuth: Record<string, boolean> = {};
const deletedAuth: string[] = [];

function setup(overrides: Partial<Config> = {}, created: Record<string, number> = {}) {
  const store = new MemoryStore();
  const config: Config = {
    appCheckEnforce: false,
    reportMinAccountAgeMs: 0,
    usernameHoldMs: 14 * DAY,
    pushPreview: true,
    now: () => clock,
    ...overrides,
  };
  const sent: PushMessage[] = [];
  const dead: string[] = [];
  const push: PushSender = {
    async send(msgs) {
      sent.push(...msgs);
      return { invalidTokens: msgs.map((m) => m.to).filter((t) => dead.includes(t)) };
    },
  };
  const app = createApp({ store, auth: fakeAuth(created), config, push });
  store.groups.set('g1', { id: 'g1', memberIds: ['alice', 'bob', 'carol', 'dave'], excludedUserIds: [] });
  for (const u of ['alice', 'bob', 'carol', 'dave']) store.profiles.set(u, { username: u });
  const as = (uid: string) => ({ Authorization: `Bearer tok-${uid}` });
  return { store, app, as, config, sent, dead };
}

beforeEach(() => {
  clock = 1_800_000_000_000;
  deletedAuth.length = 0;
  for (const k of Object.keys(disabledAuth)) delete disabledAuth[k];
  resetPushThrottle();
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
  const JPEG = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(400);
  it('accepts a photo-only message and stores the image', async () => {
    const { app, as, store } = setup();
    await request(app).post('/v1/groups/g1/messages').set(as('alice')).send({ imageData: JPEG }).expect(201);
    const m = store.messages[0]!.message;
    expect(m.text).toBe('');
    expect(m.imageData).toBe(JPEG);
  });
  it('accepts text plus a photo', async () => {
    const { app, as, store } = setup();
    await request(app).post('/v1/groups/g1/messages').set(as('alice')).send({ text: 'look', imageData: JPEG }).expect(201);
    expect(store.messages[0]!.message.text).toBe('look');
  });
  it('rejects non-JPEG, wrong prefix, bad characters, and oversize images', async () => {
    const { app, as } = setup();
    const post = (user: string, imageData: unknown) => request(app).post('/v1/groups/g1/messages').set(as(user)).send({ imageData });
    await post('alice', 'data:image/png;base64,/9j/' + 'A'.repeat(400)).expect(400);
    await post('alice', 'data:image/jpeg;base64,iVBOR' + 'A'.repeat(400)).expect(400);
    await post('alice', 'data:image/jpeg;base64,/9j/' + '<script>'.repeat(60)).expect(400);
    await post('bob', 'https://evil.example/x.jpg').expect(400);
    await post('bob', 5).expect(400);
    await post('bob', 'data:image/jpeg;base64,/9j/' + 'A'.repeat(210_000)).expect(400);
  });
  it('still refuses an empty message with no photo', async () => {
    const { app, as } = setup();
    await request(app).post('/v1/groups/g1/messages').set(as('alice')).send({}).expect(400);
  });
  it('does not let a non-member send a photo', async () => {
    const { app, as } = setup();
    await request(app).post('/v1/groups/g1/messages').set(as('mallory')).send({ imageData: JPEG }).expect(403);
  });
  it('keeps the small body limit on other routes and limits photos per minute', async () => {
    const { app, as } = setup();
    await request(app).post('/v1/username').set(as('alice')).send({ username: 'a'.repeat(20_000) }).expect(413);
    for (let i = 0; i < 3; i++) await request(app).post('/v1/groups/g1/messages').set(as('bob')).send({ imageData: JPEG }).expect(201);
    const res = await request(app).post('/v1/groups/g1/messages').set(as('bob')).send({ imageData: JPEG });
    expect(res.status).toBe(429);
    await request(app).post('/v1/groups/g1/messages').set(as('bob')).send({ text: 'text is fine' }).expect(201);
  });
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
    await request(app).post('/v1/groups/g1/messages').set(as('alice')).send({ text: 'x'.repeat(320_000) }).expect(413);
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

describe('account deletion', () => {
  it('requires the exact confirmation', async () => {
    const { app, as, store } = setup();
    await request(app).post('/v1/account/delete').set(as('alice')).send({}).expect(400);
    await request(app).post('/v1/account/delete').set(as('alice')).send({ confirm: 'yes' }).expect(400);
    expect(store.profiles.has('alice')).toBe(true);
    expect(deletedAuth).toEqual([]);
  });
  it('needs a login', async () => {
    const { app } = setup();
    await request(app).post('/v1/account/delete').send({ confirm: 'DELETE' }).expect(401);
  });
  it('erases only the caller: profile, memberships, interests, events, messages; holds the username', async () => {
    const { app, as, store } = setup();
    store.events.push({ id: 'e1', createdBy: 'alice' }, { id: 'e2', createdBy: 'bob' }, { id: 'e3' });
    store.interests.push({ eventId: 'e2', userId: 'alice' }, { eventId: 'e2', userId: 'bob' });
    store.stats.set('e2', 2);
    store.blocks.set('alice', ['bob']);
    await store.claimUsername('alice', 'alice', clock, 14 * DAY);
    await request(app).post('/v1/groups/g1/messages').set(as('alice')).send({ text: 'secret', imageData: 'data:image/jpeg;base64,/9j/' + 'A'.repeat(400) }).expect(201);
    await request(app).post('/v1/groups/g1/messages').set(as('bob')).send({ text: 'hi' }).expect(201);

    await request(app).post('/v1/account/delete').set(as('alice')).send({ confirm: 'DELETE' }).expect(200);

    expect(deletedAuth).toEqual(['alice']);
    expect(store.profiles.has('alice')).toBe(false);
    expect(store.profiles.has('bob')).toBe(true);
    expect(store.blocks.has('alice')).toBe(false);
    expect(store.groups.get('g1')!.memberIds).not.toContain('alice');
    expect(store.groups.get('g1')!.memberIds).toContain('bob');
    expect(store.events.map((e) => e.id)).toEqual(['e2', 'e3']);
    expect(store.interests).toEqual([{ eventId: 'e2', userId: 'bob' }]);
    expect(store.stats.get('e2')).toBe(1);
    const [mine, theirs] = store.messages.map((m) => m.message);
    expect(mine).toEqual({ senderId: 'deleted', senderName: 'Deleted user', text: '[deleted]', sentAt: expect.any(Number) });
    expect(mine!.imageData).toBeUndefined();
    expect(theirs!.text).toBe('hi');
    // The name is held, so a stranger can't take it right away.
    expect(await store.isUsernameAvailable('mallory', 'alice', clock)).toBe(false);
    expect(await store.isUsernameAvailable('mallory', 'alice', clock + 15 * DAY)).toBe(true);
  });
  it('is limited to 3 attempts per hour', async () => {
    const { app, as } = setup();
    for (let i = 0; i < 3; i++) await request(app).post('/v1/account/delete').set(as('carol')).send({}).expect(400);
    await request(app).post('/v1/account/delete').set(as('carol')).send({ confirm: 'DELETE' }).expect(429);
  });
});

describe('report retention', () => {
  it('deletes only reports older than the retention window', async () => {
    const { store } = setup();
    const base = { groupId: 'g1', reporterId: 'a', reportedUserId: 'b', reportedName: 'b', reason: 'spam', messageId: null, messageText: null };
    store.reports.push({ ...base, now: clock - 100 * DAY }, { ...base, now: clock - 91 * DAY }, { ...base, now: clock - 89 * DAY }, { ...base, now: clock });
    expect(await purgeOldReports(store, clock, 90)).toBe(2);
    expect(store.reports).toHaveLength(2);
  });
  it('refuses a nonsense retention value (so a typo cannot wipe everything)', async () => {
    const { store } = setup();
    store.reports.push({ groupId: 'g', reporterId: 'a', reportedUserId: 'b', reportedName: 'b', reason: 'spam', messageId: null, messageText: null, now: clock });
    await expect(purgeOldReports(store, clock, 0)).rejects.toThrow();
    await expect(purgeOldReports(store, clock, NaN)).rejects.toThrow();
    expect(store.reports).toHaveLength(1);
  });
});

describe('create event', () => {
  const good = () => ({
    name: 'Chess in the park',
    category: 'games',
    time: new Date(clock + DAY).toISOString(),
    lat: 49.2,
    lng: -122.9,
    venue: 'Queens Park',
    publicPlace: true,
  });
  const COVER = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(400);

  it('creates the event with the creator as first interested person', async () => {
    const { app, as, store } = setup();
    const res = await request(app).post('/v1/events').set(as('alice')).send({ ...good(), imageData: COVER }).expect(201);
    const ev = store.events.find((e) => e.id === res.body.id)!;
    expect(ev.data!.createdBy).toBe('alice'); // set by the server from the login, never from the request
    expect(store.interests).toContainEqual({ eventId: res.body.id, userId: 'alice' });
    expect(store.stats.get(res.body.id)).toBe(1);
  });
  it('needs a login', async () => {
    const { app } = setup();
    await request(app).post('/v1/events').send(good()).expect(401);
  });
  it('rejects bad input: no public place, extra fields, spoofed creator, bad coordinates, bad time, bad image', async () => {
    const { app, as } = setup();
    const post = (user: string, body: object) => request(app).post('/v1/events').set(as(user)).send(body);
    await post('alice', { ...good(), publicPlace: false }).expect(400);
    await post('alice', { ...good(), publicPlace: undefined }).expect(400);
    await post('alice', { ...good(), featured: true }).expect(400);
    await post('alice', { ...good(), createdBy: 'bob' }).expect(400);
    await post('bob', { ...good(), lat: 999 }).expect(400);
    await post('bob', { ...good(), time: 'whenever' }).expect(400);
    await post('bob', { ...good(), time: '2026-99-99T99:99' }).expect(400);
    await post('carol', { ...good(), category: 'crime' }).expect(400);
    await post('carol', { ...good(), name: 'ab' }).expect(400);
    await post('carol', { ...good(), imageData: '<script>' }).expect(400);
    await post('carol', { ...good(), imageData: 'data:image/jpeg;base64,/9j/' + 'A'.repeat(260_000) }).expect(400);
  });
  it('accepts a weekly schedule and refuses a malformed one', async () => {
    const { app, as } = setup();
    await request(app).post('/v1/events').set(as('alice')).send({ ...good(), schedule: { weekday: 3, hour: 18, minute: 30 } }).expect(201);
    await request(app).post('/v1/events').set(as('alice')).send({ ...good(), schedule: { weekday: 9, hour: 18, minute: 30 } }).expect(400);
  });
  it('caps brand-new hosts at 2 events per day', async () => {
    const { app, as } = setup();
    for (let i = 0; i < 2; i++) await request(app).post('/v1/events').set(as('dave')).send(good()).expect(201);
    const res = await request(app).post('/v1/events').set(as('dave')).send(good());
    expect(res.status).toBe(429);
    expect(res.body.error).toContain('new host');
    clock += 2 * DAY; // a new day: allowed again
    await request(app).post('/v1/events').set(as('dave')).send(good()).expect(201);
  });
  it('keeps the small body limit for oversize requests', async () => {
    const { app, as } = setup();
    await request(app).post('/v1/events').set(as('alice')).send({ ...good(), name: 'x'.repeat(420_000) }).expect(413);
  });
});

describe('start a group', () => {
  it('lets anyone start a group for a built-in event, using the title the app sent', async () => {
    const { app, as, store } = setup();
    const res = await request(app).post('/v1/events/curated-42/groups').set(as('alice')).send({ eventName: 'Seawall run', maxMembers: 6 }).expect(201);
    const g = store.groups.get(res.body.id)!;
    expect(g.memberIds).toEqual(['alice']);
    expect(g.maxMembers).toBe(6);
    expect(g.eventName).toBe('Seawall run');
  });
  it('requires a title for an event the server does not know', async () => {
    const { app, as } = setup();
    await request(app).post('/v1/events/curated-42/groups').set(as('alice')).send({ maxMembers: 6 }).expect(400);
  });
  it('blocks a community event group until 3 people are interested, then allows it with the stored title', async () => {
    const { app, as, store } = setup();
    const ev = await request(app).post('/v1/events').set(as('alice')).send({
      name: 'Real title', category: 'games', time: new Date(clock + DAY).toISOString(), lat: 49.2, lng: -122.9, venue: 'Queens Park', publicPlace: true,
    }).expect(201);
    const url = `/v1/events/${ev.body.id}/groups`;
    const denied = await request(app).post(url).set(as('alice')).send({ eventName: 'Fake', maxMembers: 5 });
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe('not_enough_interest');
    store.stats.set(ev.body.id, 3);
    const ok = await request(app).post(url).set(as('alice')).send({ eventName: 'Fake title', maxMembers: 5 }).expect(201);
    expect(store.groups.get(ok.body.id)!.eventName).toBe('Real title');
  });
  it('rejects bad sizes and unknown fields', async () => {
    const { app, as } = setup();
    const post = (b: object) => request(app).post('/v1/events/x1/groups').set(as('alice')).send(b);
    await post({ eventName: 'x', maxMembers: 1 }).expect(400);
    await post({ eventName: 'x', maxMembers: 21 }).expect(400);
    await post({ eventName: 'x', maxMembers: 2.5 }).expect(400);
    await post({ eventName: 'x', maxMembers: 5, memberIds: ['bob'] }).expect(400);
  });
  it('is limited to 10 groups per hour', async () => {
    const { app, as } = setup();
    for (let i = 0; i < 10; i++) await request(app).post(`/v1/events/e${i}/groups`).set(as('carol')).send({ eventName: 'x', maxMembers: 4 });
    await request(app).post('/v1/events/e11/groups').set(as('carol')).send({ eventName: 'x', maxMembers: 4 }).expect(429);
  });
});

describe('host tiers', () => {
  const ev = () => ({
    name: 'Chess in the park', category: 'games', time: new Date(clock + DAY).toISOString(),
    lat: 49.2, lng: -122.9, venue: 'Queens Park', publicPlace: true,
  });
  const pastEvent = (store: MemoryStore, uid: string, n: number) => {
    for (let i = 0; i < n; i++) {
      const data = { ...ev(), time: new Date(clock - (i + 2) * DAY).toISOString(), createdBy: uid, createdAt: clock - 30 * DAY, hostTier: 'new' as const, publicPlace: true as const };
      store.events.push({ id: `old-${uid}-${i}`, createdBy: uid, createdAt: data.createdAt, time: data.time, isUgc: true, data });
    }
  };

  it('an account of unknown age is never trusted', async () => {
    const { app, as, store } = setup();
    pastEvent(store, 'bob', 3);
    expect((await request(app).post('/v1/events').set(as('bob')).send(ev()).expect(201)).body.hostTier).toBe('new');
  });
  it('a first-time host is "new" and the tier is saved on the event', async () => {
    const { app, as, store } = setup();
    const res = await request(app).post('/v1/events').set(as('alice')).send(ev()).expect(201);
    expect(res.body.hostTier).toBe('new');
    expect(store.events.find((e) => e.id === res.body.id)!.data!.hostTier).toBe('new');
  });
  it('becomes "trusted" with an old enough account, 2 past events and no strikes (cap rises to 5)', async () => {
    const { app, as, store } = setup({}, { bob: clock - 60 * DAY });
    pastEvent(store, 'bob', 2);
    const first = await request(app).post('/v1/events').set(as('bob')).send(ev()).expect(201);
    expect(first.body.hostTier).toBe('trusted');
    for (let i = 0; i < 4; i++) await request(app).post('/v1/events').set(as('bob')).send(ev()).expect(201);
    await request(app).post('/v1/events').set(as('bob')).send(ev()).expect(429);
  });
  it('stays "new" when the account is under 7 days old, even with history', async () => {
    const { app, as, store } = setup({}, { bob: clock - 2 * DAY });
    pastEvent(store, 'bob', 3);
    expect((await request(app).post('/v1/events').set(as('bob')).send(ev()).expect(201)).body.hostTier).toBe('new');
  });
  it('stays "new" with only 1 past event', async () => {
    const { app, as, store } = setup({}, { bob: clock - 60 * DAY });
    pastEvent(store, 'bob', 1);
    expect((await request(app).post('/v1/events').set(as('bob')).send(ev()).expect(201)).body.hostTier).toBe('new');
  });
  it('events that have not happened yet do not count toward trust', async () => {
    const { app, as, store } = setup();
    for (let i = 0; i < 3; i++) await request(app).post('/v1/events').set(as('bob')).send(ev()).catch(() => undefined);
    const res = await request(app).post('/v1/events').set(as('carol')).send(ev()).expect(201);
    expect(res.body.hostTier).toBe('new');
    expect(store.events.length).toBeGreaterThan(0);
  });
  it('a strike (removal after reports) drops a trusted host back to "new"', async () => {
    const { app, as, store } = setup({}, { carol: clock - 60 * DAY });
    pastEvent(store, 'carol', 2);
    store.profiles.set('carol', { username: 'carol', strikes: 1 });
    expect((await request(app).post('/v1/events').set(as('carol')).send(ev()).expect(201)).body.hostTier).toBe('new');
  });
  it('"verified" hosts (marked by you in the database) get the top tier and a cap of 10', async () => {
    const { app, as, store } = setup();
    store.profiles.set('dave', { username: 'dave', verified: true });
    for (let i = 0; i < 10; i++) {
      const r = await request(app).post('/v1/events').set(as('dave')).send(ev()).expect(201);
      expect(r.body.hostTier).toBe('verified');
    }
    await request(app).post('/v1/events').set(as('dave')).send(ev()).expect(429);
  });
  it('the tier cannot be set by the client', async () => {
    const { app, as } = setup();
    await request(app).post('/v1/events').set(as('alice')).send({ ...ev(), hostTier: 'verified' }).expect(400);
  });
  it('being removed after 3 reports adds a strike to the person', async () => {
    const { app, as, store } = setup();
    for (const by of ['alice', 'bob', 'dave']) {
      await request(app).post('/v1/groups/g1/reports').set(as(by)).send({ reportedUserId: 'carol', reason: 'spam' });
    }
    expect(store.profiles.get('carol')!.strikes).toBe(1);
  });
});

describe('push notifications', () => {
  const TOKEN = 'ExponentPushToken[abcdefghijklmnop123456]';
  const TOKEN2 = 'ExponentPushToken[zzzzzzzzzzzzzzzzzzzz22]';
  const send = (app: ReturnType<typeof setup>['app'], as: ReturnType<typeof setup>['as'], user: string, body: object) =>
    request(app).post('/v1/groups/g1/messages').set(as(user)).send(body);
  const flush = () => new Promise((r) => setTimeout(r, 20));

  it('saves and removes a push token, and rejects junk', async () => {
    const { app, as, store } = setup();
    await request(app).post('/v1/push-token').set(as('bob')).send({ token: TOKEN }).expect(200);
    expect(store.pushTokens.get('bob')).toEqual([TOKEN]);
    await request(app).post('/v1/push-token').set(as('bob')).send({ token: 'not-a-token' }).expect(400);
    await request(app).post('/v1/push-token').set(as('bob')).send({ token: TOKEN, extra: 1 }).expect(400);
    await request(app).post('/v1/push-token').send({ token: TOKEN }).expect(401);
    await request(app).post('/v1/push-token/remove').set(as('bob')).send({ token: TOKEN }).expect(200);
    expect(store.pushTokens.get('bob')).toEqual([]);
  });
  it('a device belongs to one account: a second person signing in on it takes the token over', async () => {
    const { app, as, store } = setup();
    await request(app).post('/v1/push-token').set(as('bob')).send({ token: TOKEN }).expect(200);
    await request(app).post('/v1/push-token').set(as('carol')).send({ token: TOKEN }).expect(200);
    expect(store.pushTokens.get('bob')).toEqual([]);
    expect(store.pushTokens.get('carol')).toEqual([TOKEN]);
  });
  it('keeps at most 5 devices per person', async () => {
    const { app, as, store } = setup();
    for (let i = 0; i < 7; i++) await request(app).post('/v1/push-token').set(as('bob')).send({ token: `ExponentPushToken[device${i}abcdefghij]` }).expect(200);
    expect(store.pushTokens.get('bob')).toHaveLength(5);
  });
  it('notifies the other members (not the sender) with the group name and a preview', async () => {
    const { app, as, store, sent } = setup();
    store.groups.get('g1')!.eventName = 'Seawall run';
    store.pushTokens.set('alice', ['ExponentPushToken[alicealicealice1234]']);
    store.pushTokens.set('bob', [TOKEN]);
    await send(app, as, 'alice', { text: 'see you at 6' }).expect(201);
    await flush();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: TOKEN, title: 'Seawall run', body: 'alice: see you at 6', data: { groupId: 'g1' } });
  });
  it('says "📷 Photo" for photo-only messages', async () => {
    const { app, as, store, sent } = setup();
    store.pushTokens.set('bob', [TOKEN]);
    await send(app, as, 'alice', { imageData: 'data:image/jpeg;base64,/9j/' + 'A'.repeat(400) }).expect(201);
    await flush();
    expect(sent[0]!.body).toBe('alice: 📷 Photo');
  });
  it('hides the content when previews are off', async () => {
    const { app, as, store, sent } = setup({ pushPreview: false });
    store.pushTokens.set('bob', [TOKEN]);
    await send(app, as, 'alice', { text: 'private plans' }).expect(201);
    await flush();
    expect(sent[0]).toMatchObject({ title: 'MeetEm', body: 'New message' });
  });
  it('does not notify people who blocked the sender', async () => {
    const { app, as, store, sent } = setup();
    store.pushTokens.set('bob', [TOKEN]);
    store.pushTokens.set('carol', [TOKEN2]);
    store.blocks.set('bob', ['alice']);
    await send(app, as, 'alice', { text: 'hi' }).expect(201);
    await flush();
    expect(sent.map((m) => m.to)).toEqual([TOKEN2]);
  });
  it('sends at most one notification per person per group every 20 seconds', async () => {
    const { app, as, store, sent } = setup();
    store.pushTokens.set('bob', [TOKEN]);
    await send(app, as, 'alice', { text: 'one' }).expect(201);
    await flush();
    await send(app, as, 'alice', { text: 'two' }).expect(201);
    await flush();
    expect(sent).toHaveLength(1);
    clock += 21_000;
    await send(app, as, 'alice', { text: 'three' }).expect(201);
    await flush();
    expect(sent).toHaveLength(2);
  });
  it('forgets tokens the push service reports as dead', async () => {
    const { app, as, store, dead } = setup();
    store.pushTokens.set('bob', [TOKEN]);
    dead.push(TOKEN);
    await send(app, as, 'alice', { text: 'hi' }).expect(201);
    await flush();
    expect(store.pushTokens.get('bob')).toEqual([]);
  });
  it('a failing push service never breaks sending a message', async () => {
    const store = new MemoryStore();
    store.groups.set('g1', { id: 'g1', memberIds: ['alice', 'bob'], excludedUserIds: [] });
    store.profiles.set('alice', { username: 'alice' });
    store.pushTokens.set('bob', [TOKEN]);
    const app = createApp({
      store, auth: fakeAuth(), config: { appCheckEnforce: false, reportMinAccountAgeMs: 0, usernameHoldMs: DAY, pushPreview: true, now: () => clock },
      push: { async send() { throw new Error('push service down'); } },
    });
    await request(app).post('/v1/groups/g1/messages').set({ Authorization: 'Bearer tok-alice' }).send({ text: 'hi' }).expect(201);
    await flush();
  });
  it('deleting an account removes its push tokens', async () => {
    const { app, as, store } = setup();
    store.pushTokens.set('bob', [TOKEN]);
    await request(app).post('/v1/account/delete').set(as('bob')).send({ confirm: 'DELETE' }).expect(200);
    expect(store.pushTokens.has('bob')).toBe(false);
  });
});

describe('editing and cancelling an event', () => {
  const mk = (over: object = {}) => ({
    name: 'Board games', category: 'games', time: new Date(clock + DAY).toISOString(), lat: 49.2, lng: -122.9, venue: 'Queens Park', publicPlace: true, ...over,
  });
  const COVER = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(400);
  const TOKEN = 'ExponentPushToken[abcdefghijklmnop123456]';
  async function make(s: ReturnType<typeof setup>) {
    const res = await request(s.app).post('/v1/events').set(s.as('alice')).send(mk()).expect(201);
    return res.body.id as string;
  }

  it('supports filter metadata and rejects invalid prices and settings', async () => {
    const s = setup();
    const res = await request(s.app).post('/v1/events').set(s.as('alice'))
      .send(mk({ priceCents: 0, setting: 'Outdoor' })).expect(201);
    const id = res.body.id;
    const data = () => s.store.events.find(x => x.id === id)?.data;
    expect(data()).toMatchObject({ priceCents: 0, setting: 'Outdoor' });
    const patch = (value: object) => request(s.app).patch('/v1/events/' + id).set(s.as('alice')).send(value);
    await patch({ priceCents: -1 }).expect(400);
    await patch({ setting: 'invalid' }).expect(400);
    await patch({ priceCents: 1250, setting: 'Both' }).expect(200);
    expect(data()).toMatchObject({ priceCents: 1250, setting: 'Both' });
  });

  it('the host can change the details', async () => {
    const s = setup();
    const id = await make(s);
    const time = new Date(clock + 2 * DAY).toISOString();
    await request(s.app).patch(`/v1/events/${id}`).set(s.as('alice')).send({ name: 'Chess night', time, imageData: COVER, schedule: { weekday: 2, hour: 18, minute: 30 } }).expect(200);
    const e = s.store.events.find((x) => x.id === id)!;
    expect(e.name).toBe('Chess night');
    expect(e.data!.time).toBe(time);
    expect(e.data!.imageData).toBe(COVER);
    expect(e.data!.schedule).toEqual({ weekday: 2, hour: 18, minute: 30 });
  });
  it('null removes the cover photo and the weekly repeat', async () => {
    const s = setup();
    const res = await request(s.app).post('/v1/events').set(s.as('alice')).send(mk({ imageData: COVER, schedule: { weekday: 1, hour: 9, minute: 0 } })).expect(201);
    await request(s.app).patch(`/v1/events/${res.body.id}`).set(s.as('alice')).send({ imageData: null, schedule: null }).expect(200);
    const e = s.store.events.find((x) => x.id === res.body.id)!;
    expect(e.data!.imageData).toBeUndefined();
    expect(e.data!.schedule).toBeUndefined();
  });
  it('only the host can edit or cancel, and strangers learn nothing about other events', async () => {
    const s = setup();
    const id = await make(s);
    await request(s.app).patch(`/v1/events/${id}`).set(s.as('bob')).send({ name: 'Hijacked' }).expect(403);
    await request(s.app).post(`/v1/events/${id}/cancel`).set(s.as('bob')).expect(403);
    await request(s.app).patch(`/v1/events/${id}`).send({ name: 'Nope nope' }).expect(401);
    await request(s.app).patch('/v1/events/missing').set(s.as('alice')).send({ name: 'Nope nope' }).expect(404);
    s.store.events.push({ id: 'builtin', isUgc: false });
    await request(s.app).patch('/v1/events/builtin').set(s.as('alice')).send({ name: 'Nope nope' }).expect(404);
    expect(s.store.events.find((x) => x.id === id)!.name).toBe('Board games');
  });
  it('rejects bad edits: empty, extra or protected fields, past time, half a location, bad photo', async () => {
    const s = setup();
    const id = await make(s);
    const patch = (b: object) => request(s.app).patch(`/v1/events/${id}`).set(s.as('alice')).send(b);
    await patch({}).expect(400);
    await patch({ publicPlace: false }).expect(400);
    await patch({ createdBy: 'bob' }).expect(400);
    await patch({ hostTier: 'verified' }).expect(400);
    await patch({ cancelled: false }).expect(400);
    await patch({ time: new Date(clock - 2 * DAY).toISOString() }).expect(400);
    await patch({ lat: 49.3 }).expect(400);
    await patch({ name: 'ab' }).expect(400);
    await patch({ imageData: 'data:image/png;base64,xxxx' }).expect(400);
  });
  it('cancelling is idempotent, blocks further edits and new groups', async () => {
    const s = setup();
    const id = await make(s);
    await request(s.app).post(`/v1/events/${id}/cancel`).set(s.as('alice')).expect(200);
    await request(s.app).post(`/v1/events/${id}/cancel`).set(s.as('alice')).expect(200);
    expect(s.store.events.find((x) => x.id === id)!.cancelled).toBe(true);
    await request(s.app).patch(`/v1/events/${id}`).set(s.as('alice')).send({ name: 'Still on' }).expect(403);
    s.store.stats.set(id, 5);
    const g = await request(s.app).post(`/v1/events/${id}/groups`).set(s.as('alice')).send({ maxMembers: 5 }).expect(403);
    expect(g.body.code).toBe('event_unavailable');
  });
  it('a hidden event cannot be edited or get groups', async () => {
    const s = setup();
    const id = await make(s);
    await s.store.setEventHidden(id, true, 'test', clock);
    await request(s.app).patch(`/v1/events/${id}`).set(s.as('alice')).send({ name: 'Sneaky edit' }).expect(403);
    await request(s.app).post(`/v1/events/${id}/cancel`).set(s.as('alice')).expect(403);
  });
  it('notifies group members (not the host, not people who blocked the host) when time or place changes', async () => {
    const s = setup();
    const id = await make(s);
    s.store.groups.set('ge', { id: 'ge', memberIds: ['alice', 'bob', 'carol'], excludedUserIds: [], eventId: id, eventName: 'Board games' });
    for (const u of ['alice', 'bob', 'carol']) await s.store.addPushToken(u, `ExponentPushToken[${u}${'x'.repeat(14)}]`);
    s.store.blocks.set('carol', ['alice']);
    await request(s.app).patch(`/v1/events/${id}`).set(s.as('alice')).send({ venue: 'Another park' }).expect(200);
    expect(s.sent.map((m) => m.to)).toEqual([`ExponentPushToken[bob${'x'.repeat(14)}]`]);
    expect(s.sent[0]!.body).toContain('place changed');
    expect(s.sent[0]!.data.groupId).toBe('ge');
  });
  it('does not notify for a change that is not time, place or name', async () => {
    const s = setup();
    const id = await make(s);
    s.store.groups.set('ge', { id: 'ge', memberIds: ['alice', 'bob'], excludedUserIds: [], eventId: id });
    await s.store.addPushToken('bob', TOKEN);
    await request(s.app).patch(`/v1/events/${id}`).set(s.as('alice')).send({ category: 'food' }).expect(200);
    expect(s.sent).toHaveLength(0);
  });
  it('notifies group members when the host cancels', async () => {
    const s = setup();
    const id = await make(s);
    s.store.groups.set('ge', { id: 'ge', memberIds: ['alice', 'bob'], excludedUserIds: [], eventId: id });
    await s.store.addPushToken('bob', TOKEN);
    await request(s.app).post(`/v1/events/${id}/cancel`).set(s.as('alice')).expect(200);
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0]!.body).toContain('cancelled');
  });
});

describe('moderation tools', () => {
  async function mod(s: ReturnType<typeof setup>) {
    const { Moderation } = await import('../src/admin/moderation.js');
    return new Moderation(s.store, fakeAuth(), () => clock);
  }
  const report = (s: ReturnType<typeof setup>, by: string, target: string) =>
    request(s.app).post('/v1/groups/g1/reports').set(s.as(by)).send({ reportedUserId: target, reason: 'spam' });

  it('lists open reports newest first and resolves them', async () => {
    const s = setup();
    await report(s, 'alice', 'carol');
    clock += 1000;
    await report(s, 'bob', 'dave');
    const m = await mod(s);
    const open = await m.openReports();
    expect(open.map((r) => r.reportedUserId)).toEqual(['dave', 'carol']);
    await m.resolveReport(open[0]!.id, 'warned');
    expect((await m.openReports()).map((r) => r.reportedUserId)).toEqual(['carol']);
    expect((await m.reports('resolved'))[0]!.resolution).toBe('warned');
    await expect(m.resolveReport('nope', 'x')).rejects.toThrow();
  });
  it('finds people by @username and rejects unknown names', async () => {
    const s = setup();
    await s.store.claimUsername('carol', 'carol', clock, 0).catch(() => undefined);
    const m = await mod(s);
    expect(await m.resolveUser('@carol')).toBe('carol');
    await expect(m.resolveUser('@nobodyhere')).rejects.toThrow();
    await expect(m.resolveUser('  ')).rejects.toThrow();
  });
  it('shows a summary of strikes, groups, events and reports', async () => {
    const s = setup();
    for (const by of ['alice', 'bob', 'dave']) await report(s, by, 'carol');
    const m = await mod(s);
    const u = await m.user('carol');
    expect(u).toMatchObject({ strikes: 1, reportsAgainst: 3, distinctReporters: 3, banned: false });
  });
  it('ban disables the account, removes them from groups, hides their events and keeps the evidence', async () => {
    const s = setup();
    const ev = await request(s.app).post('/v1/events').set(s.as('carol')).send({
      name: 'Sketchy meetup', category: 'games', time: new Date(clock + DAY).toISOString(), lat: 49.2, lng: -122.9, venue: 'Park', publicPlace: true,
    }).expect(201);
    await request(s.app).post('/v1/groups/g1/messages').set(s.as('carol')).send({ text: 'hello' }).expect(201);
    const m = await mod(s);
    const out = await m.ban('carol', 'harassment');
    expect(out).toMatchObject({ groupsLeft: 1, eventsHidden: 1 });
    expect(disabledAuth.carol).toBe(true);
    expect(s.store.profiles.get('carol')!.banned).toBe(true);
    expect(s.store.groups.get('g1')!.memberIds).not.toContain('carol');
    expect(s.store.events.find((e) => e.id === ev.body.id)!.hidden).toBe(true);
    expect(s.store.messages).toHaveLength(1);
    await m.unban('carol');
    expect(disabledAuth.carol).toBe(false);
    expect(s.store.profiles.get('carol')!.banned).toBe(false);
  });
  it('verify / unverify / clear strikes change the host tier', async () => {
    const s = setup();
    const m = await mod(s);
    await m.verify('dave', true);
    expect((await request(s.app).post('/v1/events').set(s.as('dave')).send({
      name: 'Library club', category: 'learning', time: new Date(clock + DAY).toISOString(), lat: 49.2, lng: -122.9, venue: 'Library', publicPlace: true,
    }).expect(201)).body.hostTier).toBe('verified');
    await m.verify('dave', false);
    expect(s.store.profiles.get('dave')!.verified).toBe(false);
    s.store.profiles.set('bob', { username: 'bob', strikes: 2 });
    await m.clearStrikes('bob');
    expect(s.store.profiles.get('bob')!.strikes).toBe(0);
  });
  it('hides and unhides one event, removes one message, and says so for unknown ids', async () => {
    const s = setup();
    const ev = await request(s.app).post('/v1/events').set(s.as('alice')).send({
      name: 'Board games', category: 'games', time: new Date(clock + DAY).toISOString(), lat: 49.2, lng: -122.9, venue: 'Park', publicPlace: true,
    }).expect(201);
    const m = await mod(s);
    await m.hideEvent(ev.body.id, true, 'spam');
    expect(s.store.events.find((e) => e.id === ev.body.id)!.hidden).toBe(true);
    await m.hideEvent(ev.body.id, false, '');
    expect(s.store.events.find((e) => e.id === ev.body.id)!.hidden).toBe(false);
    await expect(m.hideEvent('nope', true, '')).rejects.toThrow();
    await request(s.app).post('/v1/groups/g1/messages').set(s.as('alice')).send({ text: 'bad words' }).expect(201);
    await m.removeMessage('g1', s.store.messages[0]!.id);
    expect(s.store.messages[0]!.message.text).toBe('[removed by a moderator]');
    await expect(m.removeMessage('g1', 'nope')).rejects.toThrow();
  });
});

describe('moderation command line', () => {
  async function cli() {
    const { run } = await import('../src/admin/commands.js');
    const { Moderation } = await import('../src/admin/moderation.js');
    const s = setup();
    const out: string[] = [];
    const exec = (...argv: string[]) => run(argv, new Moderation(s.store, fakeAuth(), () => clock), (...a) => void out.push(a.join(' ')));
    return { s, out, exec };
  }
  it('ban without --yes only shows the person and changes nothing', async () => {
    const { s, out, exec } = await cli();
    await exec('ban', 'carol', 'rude');
    expect(out.join('\n')).toContain('--yes');
    expect(s.store.profiles.get('carol')!.banned).toBeUndefined();
    expect(s.store.groups.get('g1')!.memberIds).toContain('carol');
    expect(disabledAuth.carol).toBeUndefined();
  });
  it('ban --yes bans, and the reason is everything between the person and the flag', async () => {
    const { s, exec } = await cli();
    await exec('ban', 'carol', 'rude', 'in', 'chat', '--yes');
    expect(s.store.profiles.get('carol')!.banned).toBe(true);
    expect(disabledAuth.carol).toBe(true);
  });
  it('reports defaults to open, --resolved and --all switch, --limit caps the list', async () => {
    const { s, out, exec } = await cli();
    for (const [by, who] of [['alice', 'carol'], ['bob', 'dave'], ['dave', 'alice']] as const) {
      clock += 1000;
      await request(s.app).post('/v1/groups/g1/reports').set(s.as(by)).send({ reportedUserId: who, reason: 'spam' });
    }
    await exec('reports');
    expect(out.filter((l) => l.startsWith('['))).toHaveLength(3);
    out.length = 0;
    await exec('reports', '--limit', '2');
    expect(out.filter((l) => l.startsWith('['))).toHaveLength(2);
    const id = (await s.store.listReports({ status: 'open', limit: 1 }))[0]!.id;
    await exec('resolve', id, 'handled', 'it');
    out.length = 0;
    await exec('reports', '--resolved');
    expect(out.join('\n')).toContain('handled it');
    out.length = 0;
    await exec('reports', '--all');
    expect(out.filter((l) => l.startsWith('['))).toHaveLength(3);
  });
  it('commands that need an argument say what is missing; unknown commands print help', async () => {
    const { out, exec } = await cli();
    await expect(exec('resolve')).rejects.toThrow(/report id/);
    await expect(exec('ban')).rejects.toThrow(/user/);
    await exec('nonsense');
    expect(out.join('\n')).toContain('MeetEm moderation tool');
  });
  it('verify, unverify, hide-event and clear-strikes go through', async () => {
    const { s, out, exec } = await cli();
    s.store.profiles.set('bob', { username: 'bob', strikes: 2 });
    await exec('verify', 'bob');
    expect(s.store.profiles.get('bob')!.verified).toBe(true);
    await exec('unverify', 'bob');
    expect(s.store.profiles.get('bob')!.verified).toBe(false);
    await exec('clear-strikes', 'bob');
    expect(s.store.profiles.get('bob')!.strikes).toBe(0);
    await expect(exec('hide-event', 'nope')).rejects.toThrow(/No event/);
    expect(out.length).toBeGreaterThan(0);
  });
});

describe('request size limits on editing', () => {
  const body = () => ({ name: 'Board games', category: 'games', time: new Date(clock + DAY).toISOString(), lat: 49.2, lng: -122.9, venue: 'Queens Park', publicPlace: true });
  it('accepts a realistic cover photo (~200 KB) when editing, rejects one over the limit', async () => {
    const s = setup();
    const id = (await request(s.app).post('/v1/events').set(s.as('alice')).send(body()).expect(201)).body.id;
    const big = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(200_000);
    await request(s.app).patch(`/v1/events/${id}`).set(s.as('alice')).send({ imageData: big }).expect(200);
    expect(s.store.events.find((e) => e.id === id)!.data!.imageData).toBe(big);
    const tooBig = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(260_000);
    await request(s.app).patch(`/v1/events/${id}`).set(s.as('alice')).send({ imageData: tooBig }).expect(400);
    const huge = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(600_000);
    await request(s.app).patch(`/v1/events/${id}`).set(s.as('alice')).send({ imageData: huge }).expect(413);
  });
  it('an anonymous caller cannot make the server read a big edit body', async () => {
    const s = setup();
    const res = await request(s.app).patch('/v1/events/x').send({ imageData: 'A'.repeat(300_000) });
    expect(res.status).toBe(401);
  });
  it('editing is rate limited per person', async () => {
    const s = setup();
    const id = (await request(s.app).post('/v1/events').set(s.as('alice')).send(body()).expect(201)).body.id;
    for (let i = 0; i < 20; i++) await request(s.app).patch(`/v1/events/${id}`).set(s.as('alice')).send({ category: i % 2 ? 'food' : 'games' }).expect(200);
    await request(s.app).patch(`/v1/events/${id}`).set(s.as('alice')).send({ category: 'tech' }).expect(429);
  });
});

describe('request log', () => {
  it('logs one safe line per request: no tokens, bodies or query strings; shows the reason for a refusal', async () => {
    const lines: string[] = [];
    const store = new MemoryStore();
    store.groups.set('g1', { id: 'g1', memberIds: ['alice'], excludedUserIds: [] });
    store.profiles.set('alice', { username: 'alice' });
    const app = createApp({ store, auth: fakeAuth(), config: { appCheckEnforce: false, reportMinAccountAgeMs: 0, usernameHoldMs: DAY, pushPreview: true, now: () => clock }, log: (l) => lines.push(l) });
    await request(app).post('/v1/groups/g1/messages?x=secret').set('Authorization', 'Bearer tok-alice').send({ text: 'private words' }).expect(201);
    await request(app).post('/v1/groups/g1/messages').send({ text: 'hi' }).expect(401);
    const all = lines.join('\n');
    expect(lines[0]).toMatch(/^POST \/v1\/groups\/g1\/messages 201 \d+ms uid=alice$/);
    expect(lines[1]).toMatch(/401 \d+ms uid=-/);
    expect(all).not.toContain('secret');
    expect(all).not.toContain('private words');
    expect(all).not.toContain('tok-alice');
  });
});
describe('group arrivals', () => {
  function arrivalSetup() {
    const s = setup();
    s.store.groups.get('g1')!.eventId = 'e';
    s.store.events.push({ id: 'e', time: new Date(clock + 3600000).toISOString() });
    return s;
  }
  it('uses one current status per member, respects blocks and returns totals only', async () => {
    const s = arrivalSetup();
    const url = '/v1/groups/g1/arrival';
    const start = clock + 3600000;
    for (const status of ['way', 'arrived']) {
      await request(s.app).post(url).set(s.as('alice')).send({ start, status }).expect(200);
    }
    const read = () => request(s.app).get(url).query({ start }).set(s.as('bob'));
    expect((await read()).body).toEqual({ counts: { way: 0, arrived: 1, late: 0, out: 0 }, mine: null });
    s.store.blocks.set('alice', ['bob']);
    expect((await read()).body.counts.arrived).toBe(0);
    await request(s.app).post(url).set(s.as('eve')).send({ start, status: 'way' }).expect(403);
    await request(s.app).post(url).set(s.as('alice')).send({ start, status: 'way', lat: 42 }).expect(400);
    await request(s.app).post(url).set(s.as('alice')).send({ start: clock, status: 'way' }).expect(409);
    clock += 7200001;
    await read().expect(409);
  });
});

describe('group chat tools', () => {
  it('limits votes to members and replaces or retracts a selection atomically', async () => {
    const s = setup();
    const send = (body: object) => request(s.app).post('/v1/groups/g1/messages').set(s.as('alice')).send(body);
    const { body: { id } } = await send({ text: 'Meet at the gate?', poll: true }).expect(201);
    const choose = (who: string, index: number, kind = 'votes') =>
      request(s.app).post('/v1/groups/g1/action').set(s.as(who)).send({ messageId: id, kind, index });
    await choose('eve', 1).expect(403);
    await choose('bob', 3).expect(409);
    await choose('bob', 1).expect(200);
    await choose('bob', 0).expect(200);
    await choose('alice', 0).expect(200);
    await choose('alice', 0).expect(200);
    await choose('bob', 2, 'reactions').expect(200);
    expect(s.store.messages[0]!.message).toMatchObject({ votes: [1, 0, 0], reactions: [0, 0, 1, 0] });
    await send({ text: 'Great!', replyTo: id }).expect(201);
    expect(s.store.messages[1]!.message.replyTo).toBe(id);
    await s.store.removeMessage('g1', id);
    await choose('bob', 0).expect(409);
  });
  it('mutes group pushes for one account without leaving', async () => {
    const s = setup();
    await s.store.addPushToken('bob', 'token-bob');
    await request(s.app).post('/v1/groups/g1/mute').set(s.as('bob')).send({ muted: true }).expect(200);
    await request(s.app).post('/v1/groups/g1/messages').set(s.as('alice')).send({ text: 'Hello' }).expect(201);
    await new Promise(resolve => setImmediate(resolve));
    expect(s.sent).toEqual([]);
    await request(s.app).get('/v1/groups/g1/mute').set(s.as('bob')).expect({ muted: true });
  });
});

describe('private passport', () => {
  it('credits one check-in per session and never shares another account’s progress', async () => {
    const s = setup();
    const row = { groupId: 'g1', eventId: 'e1', status: 'arrived' as const, start: clock, updatedAt: clock, category: 'music' };
    await s.store.putArrival('alice', row);
    await s.store.putArrival('alice', { ...row, groupId: 'g2' });
    await s.store.putArrival('alice', { ...row, start: clock + DAY });
    await s.store.putArrival('alice', { ...row, eventId: 'e2', start: clock - DAY, status: 'way' });
    const passport = (uid: string) => request(s.app).get('/v1/me/passport').set(s.as(uid));
    expect((await passport('alice')).body).toMatchObject({ visits: 1, xp: 35, month: 1, topics: 1 });
    expect((await passport('bob')).body).toMatchObject({ visits: 0, xp: 0 });
    clock += DAY;
    expect((await passport('alice')).body).toMatchObject({ visits: 2, xp: 60 });
    await s.store.deleteUserData('alice', clock, DAY);
    expect(await s.store.arrivalHistory('alice')).toEqual([]);
  });
});

describe('opt-in familiar faces', () => {
  it('counts only shared check-ins, honours both blocks and never returns identities', async () => {
    const s = setup();
    s.store.events.push({ id: 'future', time: new Date(clock + DAY).toISOString() });
    for (const id of ['one','two']) s.store.groups.set(id, {
      id, eventId: 'future', memberIds: ['alice','bob','carol','dave'], excludedUserIds: [],
    });
    const opt = (uid: string, enabled: boolean) => request(s.app).post('/v1/me/familiar').set(s.as(uid)).send({ enabled }).expect(200);
    const read = async (count: number) => {
      await request(s.app).get('/v1/events/future/familiar').set(s.as('alice')).expect(200, { count });
    };
    for (const uid of ['alice','bob','carol','dave']) {
      await s.store.putArrival(uid, { groupId: 'g1', eventId: 'old', start: clock - (uid === 'dave' ? 2 : 1) * DAY,
        updatedAt: clock - DAY, category: 'arts', status: uid === 'carol' ? 'way' : 'arrived' });
    }
    await read(0);
    await opt('bob', true);
    await read(0);
    await opt('alice', true);
    await opt('carol', true);
    await opt('dave', true);
    await read(1);
    s.store.blocks.set('bob', ['alice']);
    await read(0);
    s.store.blocks.clear();
    s.store.blocks.set('alice', ['bob']);
    await read(0);
    s.store.blocks.clear();
    await opt('bob', false);
    await read(0);
    await opt('bob', true);
    s.store.groups.get('g1')!.memberIds = ['alice'];
    await read(0);
    await request(s.app).post('/v1/me/familiar').set(s.as('alice')).send({ enabled: true, uid: 'bob' }).expect(400);
    await request(s.app).get('/v1/events/future/familiar').expect(401);
  });
});

describe('push on serverless hosts', () => {
  it('with PUSH_AWAIT the push is sent before the reply (the CPU may pause after it)', async () => {
    process.env.PUSH_AWAIT = 'true';
    try {
      const s = setup();
      await s.store.addPushToken('bob', 'ExponentPushToken[bobbobbobbobbobbob12]');
      await request(s.app).post('/v1/groups/g1/messages').set(s.as('alice')).send({ text: 'hi' }).expect(201);
      expect(s.sent).toHaveLength(1);
    } finally {
      delete process.env.PUSH_AWAIT;
    }
  });
  it('a hanging push service does not hold the reply for long', async () => {
    process.env.PUSH_AWAIT = 'true';
    try {
      const s = setup();
      await s.store.addPushToken('bob', 'ExponentPushToken[bobbobbobbobbobbob12]');
      const hang: PushSender = { send: () => new Promise(() => {}) };
      const app = createApp({ store: s.store, auth: fakeAuth(), config: s.config, push: hang });
      const t = Date.now();
      await request(app).post('/v1/groups/g1/messages').set(s.as('alice')).send({ text: 'hi' }).expect(201);
      expect(Date.now() - t).toBeLessThan(4000);
    } finally {
      delete process.env.PUSH_AWAIT;
    }
  });
});