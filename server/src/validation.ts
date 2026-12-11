// Shared validation rules. Kept separate so they can be unit-tested and reused by future endpoints.

export const USERNAME_RE = /^[a-z0-9_.]{3,20}$/;

export const RESERVED_USERNAMES = new Set([
  'admin', 'administrator', 'support', 'help', 'moderator', 'mod', 'meetem', 'official', 'staff', 'system',
  'security', 'safety', 'team', 'root', 'null', 'undefined', 'anonymous', 'deleted',
]);

export type UsernameCheck = { ok: true; name: string } | { ok: false; reason: string };

/** Lowercases, then enforces ASCII-only format (which also rules out look-alike Unicode characters). */
export function checkUsername(raw: unknown): UsernameCheck {
  if (typeof raw !== 'string') return { ok: false, reason: 'Username must be text.' };
  const name = raw.trim().toLowerCase();
  if (!USERNAME_RE.test(name)) {
    return { ok: false, reason: 'Use 3-20 characters: letters, numbers, "_" or ".".' };
  }
  if (name.startsWith('.') || name.endsWith('.') || name.includes('..')) {
    return { ok: false, reason: 'Dots cannot be at the start, the end, or doubled.' };
  }
  if (RESERVED_USERNAMES.has(name.replace(/[._]/g, ''))) return { ok: false, reason: 'That username is reserved.' };
  if (RESERVED_USERNAMES.has(name)) return { ok: false, reason: 'That username is reserved.' };
  return { ok: true, name };
}

export const REPORT_REASONS = ['spam', 'harassment', 'unsafe', 'inappropriate', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const MESSAGE_MAX = 2000;
export const REMOVAL_THRESHOLD = 3;
