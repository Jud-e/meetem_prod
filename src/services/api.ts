import { auth } from './firebase';

/** An error from the MeetEm server, with a message that is safe to show to a person. */
export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const BASE = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '');
const TIMEOUT_MS = 15000;

/**
 * Calls the MeetEm backend with the signed-in user's Firebase ID token.
 * The server address comes from EXPO_PUBLIC_API_URL (for the Android emulator: http://10.0.2.2:8080).
 */
export async function apiFetch<T>(path: string, options: { method?: 'GET' | 'POST' | 'PATCH'; body?: unknown } = {}): Promise<T> {
  if (!BASE) throw new ApiError(0, 'The server address is not set. Add EXPO_PUBLIC_API_URL to your .env and restart Metro.', 'not_configured');
  const user = auth?.currentUser;
  if (!user) throw new ApiError(401, 'Please sign in again.', 'unauthenticated');

  const token = await user.getIdToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${BASE}/v1${path}`, {
      method: options.method ?? 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(0, "Can't reach the MeetEm server. Check your connection and try again.", 'network');
  } finally {
    clearTimeout(timer);
  }

  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Something went wrong. Please try again.', data.code);
  return data as T;
}

/** A message safe to show in an Alert, whatever was thrown. */
export function friendlyError(e: unknown, fallback = 'Something went wrong. Please try again.'): string {
  return e instanceof ApiError ? e.message : fallback;
}