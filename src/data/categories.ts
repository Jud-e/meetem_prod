import { EventCategory } from '@/types/models';

// Map pin colours. Idle pins are one of these two; a selected pin switches to its category colour
// with a ring in one of these two.
export const FEATURED_COLOR = '#1D4ED8'; // blue
export const COMMUNITY_COLOR = '#F59E0B'; // orange

export type CategoryMeta = { key: EventCategory; label: string; emoji: string; color: string };

export const CATEGORIES: CategoryMeta[] = [
  { key: 'sports', label: 'Sports', emoji: '🏐', color: '#DC2626' },
  { key: 'food', label: 'Food & Drink', emoji: '🍜', color: '#EA580C' },
  { key: 'music', label: 'Music', emoji: '🎵', color: '#9333EA' },
  { key: 'arts', label: 'Arts', emoji: '🎨', color: '#DB2777' },
  { key: 'learning', label: 'Learning', emoji: '📚', color: '#0891B2' },
  { key: 'games', label: 'Games & Social', emoji: '🎲', color: '#7C3AED' },
  { key: 'outdoors', label: 'Outdoors', emoji: '🌲', color: '#16A34A' },
  { key: 'tech', label: 'Tech', emoji: '💻', color: '#475569' },
];

const BY_KEY = Object.fromEntries(CATEGORIES.map((c) => [c.key, c])) as Record<EventCategory, CategoryMeta>;

export function categoryMeta(key: EventCategory): CategoryMeta {
  return BY_KEY[key] ?? CATEGORIES[0];
}

/** MapLibre expression: pin colour by category, with a fallback. */
export const CATEGORY_COLOR_EXPRESSION = [
  'match',
  ['get', 'category'],
  ...CATEGORIES.flatMap((c) => [c.key, c.color]),
  '#64748B',
] as const;