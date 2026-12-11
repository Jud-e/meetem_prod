import express, { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AuthProvider } from './auth.js';
import { Config } from './config.js';
import { authenticate } from './middleware/authenticate.js';
import { perIp } from './middleware/limits.js';
import { messagesRouter } from './routes/messages.js';
import { reportsRouter } from './routes/reports.js';
import { usernamesRouter } from './routes/usernames.js';
import { Store } from './store.js';

export type Deps = { store: Store; auth: AuthProvider; config: Config; trustProxy?: number };

export function createApp({ store, auth, config, trustProxy = 0 }: Deps) {
  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', trustProxy); // needed behind a host's load balancer, or every user shares one IP
  app.use(helmet());
  app.use(express.json({ limit: '10kb' }));

  app.get('/health', (_req, res) => void res.json({ ok: true }));

  const api = express.Router();
  api.use(perIp(60_000, 300));
  api.use(authenticate(auth, config));
  api.use(messagesRouter(store, config));
  api.use(usernamesRouter(store, config));
  api.use(reportsRouter(store, auth, config));
  app.use('/v1', api);

  app.use((_req, res) => void res.status(404).json({ error: 'Not found.' }));
  // Never leak stack traces or internals to clients.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = typeof err === 'object' && err && 'status' in err && typeof (err as { status: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 500;
    if (status >= 500) console.error('Unhandled error:', err);
    res.status(status >= 500 ? 500 : status).json({ error: status >= 500 ? 'Something went wrong.' : 'Bad request.' });
  });
  return app;
}
