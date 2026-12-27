import { NextFunction, Request, Response } from 'express';
import { AuthProvider } from '../auth.js';
import { Config } from '../config.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      uid?: string;
    }
  }
}

/** Requires a valid Firebase ID token and, when enforced, a valid App Check token. */
export function authenticate(auth: AuthProvider, config: Config) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const header = req.header('authorization') ?? '';
    const match = /^Bearer (.+)$/.exec(header);
    if (!match || !match[1]) return void res.status(401).json({ error: 'Sign in required.' });

    if (config.appCheckEnforce) {
      const appCheck = req.header('x-firebase-appcheck');
      if (!appCheck || !(await auth.verifyAppCheck(appCheck))) {
        return void res.status(401).json({ error: 'App verification failed.' });
      }
    }

    const user = await auth.verifyIdToken(match[1]);
    if (!user) return void res.status(401).json({ error: 'Invalid or expired sign-in.' });
    req.uid = user.uid;
    next();
  };
}
