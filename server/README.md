# MeetEm API (server/)

Node + TypeScript + Express + firebase-admin. It verifies Firebase sign-in (and App Check when enabled),
rate-limits per account, and performs the writes the Firestore rules cannot safely allow clients to make.

## Endpoints (all under `/v1`, all need `Authorization: Bearer <Firebase ID token>`)

| Method | Path | Purpose |
|---|---|---|
| POST | `/groups/:groupId/messages` `{ text }` | Send a chat message. Sender name and time come from the server. 5 per 10 s, 40 per minute. |
| POST | `/groups/:groupId/reports` `{ reportedUserId, reason, messageId?, messageText? }` | File a report; 3 different reporters remove the member. 10 per hour. Optional account-age gate. |
| GET | `/username/available?name=` | Is a username free? 20 per minute. |
| POST | `/username` `{ username }` | Claim a username (3-20 chars `a-z 0-9 _ .`). Old name is held 14 days. |
| GET | `/health` | No auth. |

## Run locally

```powershell
cd server
npm install
copy .env.example .env      # then edit it; keep the service-account key OUTSIDE the repo
npm run dev
npm test                    # 41 tests, in-memory store, no Firebase needed
```

## What is and isn't tested

- Tested: auth checks, App Check enforcement, validation, rate limits, username holds, report rules (in-memory store).
- **Not tested here:** `src/firestoreStore.ts` (needs the Firestore emulator or a real project) and `verifyIdToken` / App Check
  against real Firebase. Try each endpoint once against your real project before relying on it.

## Not protected yet

Clients can still write to Firestore directly (rules still allow messages, reports, usernames-free profile docs...).
The backend only adds protection once the app calls it **and** the matching rules are tightened (see `docs/SECURITY.md`).
Rate limits are in-memory, so they are per server instance; use a shared store (Redis) if you run more than one.
