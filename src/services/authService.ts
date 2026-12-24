import { createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { apiFetch } from './api';
import { auth } from './firebase';

/** Turns Firebase auth error codes into messages a person can act on. */
export function authErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try logging in.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Try again in a few minutes.';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled in the Firebase console.';
    default:
      return 'Something went wrong. Please try again.';
  }
}

function requireAuth() {
  if (!auth) throw new Error('Firebase is not configured. Check your .env file.');
  return auth;
}

export async function signUp(email: string, password: string, fullName: string): Promise<void> {
  const cred = await createUserWithEmailAndPassword(requireAuth(), email.trim(), password);
  await updateProfile(cred.user, { displayName: fullName.trim() });
}

export async function logIn(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(requireAuth(), email.trim(), password);
}

/**
 * Claims a username on the server (3-20 characters: a-z, 0-9, "_" and "."; unique across MeetEm) and then
 * uses it as the display name. Throws an ApiError with a readable message if it's taken or invalid.
 */
export async function setUsername(username: string): Promise<string> {
  const user = requireAuth().currentUser;
  if (!user) throw new Error('Not signed in.');
  const res = await apiFetch<{ username: string }>('/username', {
    method: 'POST',
    body: { username: username.trim().replace(/^@/, '') },
  });
  await updateProfile(user, { displayName: res.username });
  return res.username;
}