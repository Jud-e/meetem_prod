// Run from the repository root with server/node_modules/.bin/vitest run tests/exploreFilters.test.mjs
import { describe, it, expect } from 'vitest';
import { filterEvents, initialFilters, filterError } from '../src/data/exploreFilters';

const now = new Date(2027, 0, 8, 18).getTime(); // Friday evening, local time
const event = { id: 'a', time: '2027-01-09T00:30:00', category: 'sports', priceCents: 0,
  isUgc: true, setting: 'Both', lat: 49.24, lng: -123, interestCount: 22 };
const matches = (filters, item = event, groups = {}) =>
  filterEvents([item], { ...initialFilters, ...filters }, groups, now).length === 1;

describe('Explore filters', () => {
  it('combines sections while allowing multiple topics', () => {
    expect(matches({ topics: ['arts','sports'], source: 'Community', popular: true })).toBe(true);
    expect(matches({ topics: ['sports'], source: 'Curated' })).toBe(false);
  });
  it('uses local dates, weekends and overnight windows', () => {
    expect(matches({ date: 'Tomorrow', from: '23:00', to: '01:00' })).toBe(true);
    expect(matches({ date: 'Today' })).toBe(false);
    expect(matches({ date: 'This weekend', times: ['Late night'] })).toBe(true);
    expect(matches({ date: 'Custom', customDate: '2027-01-09' })).toBe(true);
    expect(filterError({ ...initialFilters, date: 'Custom', customDate: '2027-02-29' })).toBeTruthy();
    expect(filterError({ ...initialFilters, from: '24:00' })).toBeTruthy();
  });
  it('uses the next occurrence for weekly events', () => {
    expect(matches({ date: 'Today' }, { ...event, schedule: { weekday: 5, hour: 20, minute: 0 } })).toBe(true);
  });
  it('does not count missing prices as free', () => {
    expect(matches({ budget: 'Free only' }, { ...event, priceCents: undefined })).toBe(false);
    expect(matches({ budget: 'Free only', setting: 'Outdoor' })).toBe(true);
    expect(matches({ budget: 'Paid' })).toBe(false);
    expect(matches({ budget: 'Custom', maxPrice: '10.10' }, { ...event, priceCents: 1011 })).toBe(false);
    expect(matches({ budget: 'Up to $15' }, { ...event, priceCents: 1500 })).toBe(true);
  });
  it('uses straight-line distance from the selected map centre', () => {
    expect(matches({ centre: [-123,49.24], distance: '5 km' })).toBe(true);
    expect(matches({ centre: [-123,49.34], distance: '5 km' })).toBe(false);
  });
  it('requires capacity and vacancy in the same group', () => {
    const groups = { a: [{ limit: 4, open: false }, { limit: 10, open: true }] };
    expect(matches({ size: '2–5', open: true }, event, groups)).toBe(false);
    expect(matches({ size: '6–10', open: true }, event, groups)).toBe(true);
  });
});
