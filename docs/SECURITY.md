# MeetEm security and safety notes

Living checklist. Status values: **Done** (written, not necessarily run on a device), **Tested** (verified by running),
**Open**, **Deferred**, **Accepted** (known limit, decided not to fix now).
Nothing in the Firestore rules has been run against the emulator yet, so "Done" for rules means "written and reviewed".

## 1. Decisions made

- Trust and safety scope: block a user, report a message or user, auto-removal from a group at 3 reports. Not "report an event".
- Physical safety: public places only, safety tips, minimal identities (usernames only; no emails or real names shown).
- Email verification and password rules are handled **last**, because test accounts are in use.
- Username uniqueness: format `a-z 0-9 _ .`, 3-20 chars, reserved words blocked. Ownership must not be public.
- Move to a Node backend for checks that Firestore rules cannot express (rate limits, moderation, verification).
- Claude does not commit or push unless the owner asks.

## 2. Firestore rules (`firestore.rules`) status

| # | Item | Status |
|---|---|---|
| 1 | Interest count inflation (stat could be bumped with no interest doc) | Done: stat change must commit with own interest doc (`existsAfter`) |
| 2 | Interest privacy probe (exists vs not-yours difference) | Done: reads decided by doc id |
| 3 | Ban list could be cleared/extended on join or leave | Done |
| 4 | Leave/removal could drop or swap other members | Done: new list must be subset of old |
| 5 | Duplicate member ids standing in for dropped members | Done: uniqueness check (added after independent audit) |
| 6 | Reported person could look up reports about themselves | Done |
| 7 | Non-reporters can still tell whether a report tally exists | Accepted until tallies are server-only |
| 8 | Extra/unknown fields on events, groups, messages, reports, blocks | Done: `hasOnly` allowlists + type/size checks |
| 9 | Message `sentAt` spoofing | Done: within 10 minutes of server time |
| 10 | Reports from non-members / about non-members | Done |
| 11 | Self-reports on tally update; tally growth after target left | Done |
| 12 | Delete of sourced (non-UGC) events | Done |
| 13 | `imageData` must be a JPEG data URI; event `time` must be ISO-like | Done |
| 14 | Events: public place required (`publicPlace == true`, venue 3-100 chars), lat/lng ranges | Done |
| 15 | Rules emulator tests (`firestore-tests/rules.test.mjs`, about 60 tests) | Written, **not yet run** |

Rules tests: `npx firebase emulators:exec --only firestore --project demo-meetem "node --test firestore-tests/rules.test.mjs"`.

## 3. Things rules cannot solve (need backend and/or App Check)

- No rate limits: events, groups, messages, reports, interests can be spammed within the allowed shapes.
- `senderName` is client-chosen, so one member can display another member's name.
- Report brigading: 3 throwaway accounts that join a group can remove someone.
- Group member lists (`memberIds`) are readable by every signed-in user.
- Blocking only hides messages on the blocker's device. A blocked person can still join the same group.
- `publicPlace` is a promise by the creator, not verified.
- Message and image moderation. Reports are only readable in the Firebase console.
- The interest threshold for creating a group is only enforced in the app.
- No cleanup of groups/interests when an event is deleted.

## 4. Backend plan (`server/`)

Node + TypeScript + Express + firebase-admin. Verifies Firebase ID tokens and (when enabled) App Check tokens.
Phase 1 endpoints: send message, claim username, file report. **Phase 1 is now wired into the app** (`src/services/api.ts`)
and `firestore.rules` denies direct client writes to messages, reports, report tallies, usernames and member removal.
`firestore.rules.phase1` is the previous ruleset (use it only to roll back). Event creation and group creation are also server-side now (public-place rule, 5 events per day, the 3-interested threshold for community events enforced by the server, group titles taken from the stored event). Join, leave and interest toggles still go straight to Firestore: the rules already stop tampering there, so they are not yet rate-limited. Push tokens are stored on the person's private user record (clients cannot read it) and are removed on log out and account deletion. Host tiers are computed by the server and cannot be set by clients. Chat photos (JPEG data URIs, 200k chars max, 3 per minute) and account deletion are also server-side. Phase 2: interest toggle, group join/leave, create event/group,
block-aware joins, moderation queue. The app must be able to reach the backend, or chat, reporting and usernames stop working.

## 5. Accounts and privacy

| # | Item | Status |
|---|---|---|
| 1 | Email verification | Deferred (last) |
| 2 | Password rules and reset flow | Deferred (last) |
| 3 | Username uniqueness | Done (server): format, reserved words, 14-day hold; needs real-device test |
| 4 | Account deletion (required by app stores) | Done (server `POST /v1/account/delete`; needs real-project test and a collection-group index on `messages.senderId`, scope Collection group, so chat messages can be anonymised; Firestore prints a one-click link in the backend log the first time) |
| 5 | Privacy policy and data retention | Draft in `docs/PRIVACY.md` (needs your details and a review); reports purge job `npm run purge-reports` (90 days, schedule it per `docs/DEPLOY.md`) |
| 6 | Audit what is stored about users' own location (should be nothing) | Done: no `expo-location`, no location permissions in `app.json`, no device coordinates stored. Only event venue coordinates picked by the creator are stored. Note: `events.createdBy` (the creator's uid) is readable by every signed-in user. It is an opaque id, not a name, but it links a person's events together. Consider moving it server-side later |
| 7 | Group member ids visible to members | Accepted for now (opaque ids would be a bigger change) |

## 6. Secrets and access

| # | Item | Status |
|---|---|---|
| 1 | `.env` ignored; `.env.example` added | Done |
| 2 | `.gitignore` blocks service-account keys, `google-services.json`, `.pem`, `.p12`, `.jks`, `.keystore` | Done |
| 3 | Check git history for committed keys: `git log --all -p -S "private_key"` | Open (owner must run; sandbox only sees one commit) |
| 4 | Keep the service-account key (seed script, backend) **outside** the repo; rotate if leaked | Standing rule |
| 5 | Firebase console access limited to people who need it; two-factor on the owning Google account | Open (account settings) |
| 6 | `EXPO_PUBLIC_FIREBASE_*` values are not secret; protection comes from rules + App Check | Noted |

## 7. App Check and abuse controls

| # | Item | Status |
|---|---|---|
| 1 | Firebase App Check (Play Integrity on Android, App Attest on iOS) for Firestore and the backend | Open (needs store-ready builds; debug token in development) |
| 2 | Budget alerts in Google Cloud | Open |
| 3 | Per-user rate limits | Backend phase 1 (in-memory; needs shared store when running more than one instance) |
| 4 | Account-age gate for reports (anti-sockpuppet) | Backend phase 1, configurable |
| 5 | Moderator review of `reports` and a 3-report review step before permanent bans | Open |
| 6 | Image/text moderation | Open |

## 8. Release checklist

- Run rules tests and fix failures; publish rules in the Firebase console.
- Enable App Check enforcement; add budget alerts.
- Lock down Firestore collections owned by the backend.
- Email verification, password rules, reset flow.
- Account deletion, privacy policy, retention for `reports`.
- Rotate any key that was ever shared or committed.


## 9. Event editing and moderation
- Hosts change or cancel events only through the backend (`PATCH /v1/events/:id`, `POST /v1/events/:id/cancel`). The server checks the caller created the event, allows only community events, and refuses anything on a cancelled or moderator-hidden event. Protected fields (creator, tier, public-place flag, cancelled/hidden) cannot be sent. Firestore rules still deny all client writes to `events`.
- Moderator actions (ban, hide, remove message, verify) exist only as a command line tool using the server's Firebase credentials. There is no moderation endpoint to attack. Anyone with the service-account key can use it, so keep the key off shared machines.
- Bans disable the Firebase Auth account and revoke sessions; the server already rejects revoked tokens.
- `hidden`/`cancelled` flags are enforced in the app (and the server for groups), but a modified client can still read the event document, as with all public event data.