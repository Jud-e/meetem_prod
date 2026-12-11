import { auth } from './firebase';

export function currentUserId(): string {
  return auth?.currentUser?.uid ?? 'unknown-user';
}

/** The name other people see. Never falls back to the email address, so it can't leak into chat. */
export function currentUserName(): string {
  return auth?.currentUser?.displayName || 'MeetEm user';
}
