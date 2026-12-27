import { getAppCheck } from 'firebase-admin/app-check';
import { getAuth } from 'firebase-admin/auth';

/** What the API needs from Firebase Auth / App Check. Faked in tests. */
export interface AuthProvider {
  /** Returns the uid for a valid Firebase ID token, or null. */
  verifyIdToken(token: string): Promise<{ uid: string } | null>;
  verifyAppCheck(token: string): Promise<boolean>;
  /** Account creation time in ms since epoch (0 if unknown). */
  accountCreatedAt(uid: string): Promise<number>;
  /** Deletes the Firebase Auth account (also invalidates their sessions). */
  deleteUser(uid: string): Promise<void>;
  /** Blocks (or re-allows) sign-in for an account and signs out its existing sessions. */
  setDisabled(uid: string, disabled: boolean): Promise<void>;
}

export const firebaseAuthProvider: AuthProvider = {
  async verifyIdToken(token) {
    try {
      const decoded = await getAuth().verifyIdToken(token, true); // true = also reject revoked tokens
      return { uid: decoded.uid };
    } catch {
      return null;
    }
  },
  async verifyAppCheck(token) {
    try {
      await getAppCheck().verifyToken(token);
      return true;
    } catch {
      return false;
    }
  },
  async accountCreatedAt(uid) {
    const user = await getAuth().getUser(uid);
    const t = Date.parse(user.metadata.creationTime);
    return Number.isFinite(t) ? t : 0;
  },
  async deleteUser(uid) {
    await getAuth().deleteUser(uid);
    await getAuth().revokeRefreshTokens(uid).catch(() => {}); // best effort; the account is already gone
  },
  async setDisabled(uid, disabled) {
    await getAuth().updateUser(uid, { disabled });
    if (disabled) await getAuth().revokeRefreshTokens(uid); // existing logins stop working at once
  },
};