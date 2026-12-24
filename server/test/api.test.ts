import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AuthProvider } from '../src/auth.js';
import { Config } from '../src/config.js';
import { MemoryStore } from '../src/memoryStore.js';
import { purgeOldReports } from '../src/purgeReports.js';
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
});
const deletedAuth: string[] = [];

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
  deletedAuth.length = 0;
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
  it('caps people at 5 events per day', async () => {
    const { app, as } = setup();
    for (let i = 0; i < 5; i++) await request(app).post('/v1/events').set(as('dave')).send(good()).expect(201);
    await request(app).post('/v1/events').set(as('dave')).send(good()).expect(429);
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