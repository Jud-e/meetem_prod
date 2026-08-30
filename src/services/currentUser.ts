import { auth } from './firebase';

export function currentUserId(): string {
  return auth?.currentUser?.uid ?? 'unknown-user';
}

export function currentUserName(): string {
  return auth?.currentUser?.displayName || auth?.currentUser?.email || 'MeetEm user';
}
