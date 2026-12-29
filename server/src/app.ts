import express, { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AuthProvider } from './auth.js';
import { Config } from './config.js';
import { authenticate } from './middleware/authenticate.js';
import { perIp } from './middleware/limits.js';
import { arrivalRouter } from './routes/arrival.js';
import { chatActionsRouter } from './routes/chatActions.js';
import { passportRouter } from './routes/passport.js';
import { familiarRouter } from './routes/familiar.js';
import { accountRouter } from './routes/account.js';
import { eventsRouter } from './routes/events.js';
import { messagesRouter } from './routes/messages.js';
import { pushRouter } from './routes/push.js';
import { reportsRouter } from './routes/reports.js';
import { usernamesRouter } from './routes/usernames.js';
import { noopPushSender, PushSender } from './push.js';
import { Store } from './store.js';

export type Deps = { store: Store; auth: AuthProvider; config: Config; push?: PushSender; trustProxy?: number; log?: (line: string) => void };

export function createApp({ store, auth, config, push = noopPushSender, trustProxy = 0, log }: Deps) {
  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', trustProxy); // needed behind a host's load balancer, or every user shares one IP
  app.use(helmet());
  if (log) {
    // One line per request: method, path (no query string), status, time, user id. Never bodies, tokens or photos.
    app.use((req, res, next) => {
      const started = Date.now();
      let reason = '';
      const json = res.json.bind(res);
      res.json = (body?: unknown) => {
        if (res.statusCode >= 400 && body && typeof body === 'object' && 'error' in body) reason = ` "${String((body as { error: unknown }).error)}"`;
        return json(body);
      };
      res.on('finish', () => {
        const path = req.originalUrl.split('?')[0];
        log(`${req.method} ${path} ${res.statusCode} ${Date.now() - started}ms uid=${req.uid ?? '-'}${reason}`);
      });
      next();
    });
  }
  // Small body limit everywhere, except the chat-message and create-event routes, which parse its own larger body AFTER
  // authentication and rate limiting (so anonymous callers can't make the server buffer big uploads).
  const smallJson = express.json({ limit: '10kb' });
  app.use((req, res, next) =>
    (req.method === 'POST' && /^\/v1\/(groups\/[^/]+\/messages|events)\/?$/.test(req.path)) ||
    (req.method === 'PATCH' && /^\/v1\/events\/[^/]+\/?$/.test(req.path)) ? next() : smallJson(req, res, next),
  );

  app.get('/health', (_req, res) => void res.json({ ok: true }));

  const api = express.Router();
  api.use(perIp(60_000, 300));
  api.use(authenticate(auth, config));
  api.use(messagesRouter(store, config, push));
  api.use(pushRouter(store));
  api.use(eventsRouter(store, auth, config, push));
  api.use(usernamesRouter(store, config));
  api.use(reportsRouter(store, auth, config));
  api.use(arrivalRouter(store, config));
  api.use(chatActionsRouter(store, config));
  api.use(passportRouter(store, config));
  api.use(familiarRouter(store, config));
  api.use(accountRouter(store, auth, config));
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