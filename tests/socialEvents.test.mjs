import { it, expect } from 'vitest';
import { buildPlans, collections, upcoming } from '../src/data/socialEvents';

const now = new Date(2027, 0, 8, 16).getTime(); // Friday
const row = (id, hour, extra = {}) => ({
  id, time: new Date(2027, 0, 8, hour).toISOString(), category: 'music', interestCount: 0, ...extra,
});
const group = { id: 'chat', eventId: 'joined', memberIds: ['me'] };
const ids = rows => rows.map(row => row.id);

it('keeps interests separate from commitments and sorts by next start', () => {
  const rows = [row('saved', 17), row('joined', 20), row('host', 18, { createdBy: 'me' }), row('other', 22)];
  const { plans, chats } = buildPlans(rows, 'me', new Set(['saved', 'host']), [group, group], now);
  expect(ids(plans.Upcoming)).toEqual(['host', 'joined']);
  expect(ids(plans.Hosting)).toEqual(['host']);
  expect(ids(plans.Interested)).toEqual(['saved']);
  expect(chats.get('joined').id).toBe('chat');
});
it('drops hidden, cancelled and unrelated events and isolates accounts', () => {
  const rows = [row('joined', 19), row('gone', 20, { hidden: true }), row('off', 20, { cancelled: true })];
  expect(ids(upcoming(rows, now))).toEqual(['joined']);
  expect(buildPlans(rows, 'other', new Set(['off','gone']), [group], now).plans.Upcoming).toEqual([]);
  expect(buildPlans(rows, undefined, new Set(['joined']), [group], now).plans.Interested).toEqual([]);
});
it('keeps weekly events upcoming and orders past items newest first', () => {
  const rows = [row('early', 9), row('late', 12), row('repeat', 8, { schedule: { weekday: 5, hour: 8, minute: 0 } })];
  const { plans } = buildPlans(rows, 'me', new Set(ids(rows)), [], now);
  expect(ids(plans.Past)).toEqual(['late', 'early']);
  expect(ids(plans.Interested)).toEqual(['repeat']);
});
it('groups tonight, weekend, known free events, fresh listings and available groups', () => {
  const rows = [row('tonight', 18, { priceCents: 0 }), row('sat', 26, { createdAt: now, interestCount: 32 }),
    row('sun', 51), row('mon', 73, { category: 'arts' })];
  const sections = Object.fromEntries(collections(rows, ['music'], {
    sat: [{ open: false }], sun: [{ open: true }],
  }, now).map(s => [s.title, ids(s.items)]));
  expect(sections.Tonight).toEqual(['tonight']);
  expect(sections['This weekend']).toEqual(['sat','sun']);
  expect(sections['Free to join']).toEqual(['tonight']);
  expect(sections['Recently added']).toEqual(['sat']);
  expect(sections.Popular).toEqual(['sat']);
  expect(sections['Open groups']).toEqual(['sun']);
  expect(sections['Try something different']).toEqual(['mon']);
});
it('keeps Sunday in the current weekend and hides empty sections', () => {
  const sunday = new Date(2027,0,10,10).getTime();
  const rows = [row('sun', 60), row('next', 209)];
  const result = collections(rows, [], {}, sunday);
  expect(result.map(s => s.title)).toEqual(['For you','This weekend']);
  expect(ids(result[1].items)).toEqual(['sun']);
  expect(collections([], [], {}, sunday)).toEqual([]);
});
