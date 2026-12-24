# MeetEm test plan (run everything at once)

Setup: backend running (`cd server && npm run dev`), `.env` has `EXPO_PUBLIC_API_URL=http://10.0.2.2:8080`, app started with
`npx expo start --dev-client --clear`. Use **two accounts** (A and B), ideally on two emulators or sign out/in.
Keep the OLD rules published until part 1 passes; publish the new `firestore.rules` at step 1.9.

Mark each line: pass / fail / notes.

## 0. Automated first
- [ ] `npx tsc --noEmit` clean (root) and in `server/`
- [ ] `cd server && npm test`: 64 tests pass
- [ ] Rules tests (emulator): all pass, including the new lockdown denials (messages create, reports, member removal)

## 1. Backend path (old rules still live)
- [ ] 1.1 `http://localhost:8080/health` returns `{"ok":true}`
- [ ] 1.2 A sends a chat message: appears in chat
- [ ] 1.3 Stop the backend, send a message: friendly "message not sent" alert and the text stays in the box; restart backend, resend works
- [ ] 1.4 Account with no username sends a message: prompted to choose a username
- [ ] 1.5 Report B's message from A: "Report sent". Report again: "Already reported"
- [ ] 1.6 Three different accounts report B: B is removed from the group, sees the removed alert, cannot rejoin that group
- [ ] 1.7 B can still join OTHER groups after being removed from one (earlier bug report)
- [ ] 1.8 Leave a group yourself: no false "removed" alert
- [ ] 1.9 Publish the new `firestore.rules`, repeat 1.2 and 1.5: still work. In the Firebase console Rules playground (or by trying) a direct client write to messages is denied

## 2. Chat photos (new)
- [ ] 2.1 Tap the camera button, pick a photo: thumbnail shows above the input with Remove
- [ ] 2.2 Send photo only: bubble shows the image; other account sees it
- [ ] 2.3 Send photo + caption: both show
- [ ] 2.4 Messages tab preview for a photo-only message reads "📷 Photo"
- [ ] 2.5 Very large photo (full-res camera shot) is accepted after compression, or shows "Photo too large" (no crash)
- [ ] 2.6 Send 4 photos within a minute: 4th is refused with a friendly message; text still sends
- [ ] 2.7 Long-press someone's photo: report works (excerpt shows "[photo]"); block hides their photos
- [ ] 2.8 Backend off: photo send fails with alert, thumbnail is kept so you can retry

## 3. Edit profile (new)
- [ ] 3.1 Profile > Edit profile shows the current username
- [ ] 3.2 Type an invalid name (2 chars, spaces): inline format error, Save disabled
- [ ] 3.3 Type a name another account owns: "not available", Save disabled
- [ ] 3.4 Type a free name: "✓ Available", Save enabled; Save: alert, back on Profile showing the new name
- [ ] 3.5 New messages show the new name; old messages keep the old one (expected)
- [ ] 3.6 Old name is not takeable by the other account right away (14-day hold) but you can switch back to it
- [ ] 3.7 More than 10 changes in an hour: refused politely

## 4. Account deletion (new). Use a throwaway account C
- [ ] 4.1 C: join a group, post a message (and a photo), mark interest, create an event
- [ ] 4.2 Profile > Delete account > Delete forever: returns to start screen
- [ ] 4.3 Log in as C: fails (account gone)
- [ ] 4.4 A sees C's messages as "Deleted user / [deleted]", photo gone; C's event is gone from the map; C is not in the member count
- [ ] 4.5 Interest counts on events C liked dropped by 1
- [ ] 4.6 C's old username cannot be claimed by A right away
- [ ] 4.7 Backend log: if you see "could not anonymise messages (missing collection-group index?)", open the link in the log to create the index, then repeat with another throwaway account. Firestore console: users/{C}, blocks gone
- [ ] 4.8 Cancel at the confirm dialog changes nothing

## 5. Pin clustering (new)
- [ ] 5.1 At the starting zoom, nearby pins merge into dark numbered bubbles; lone pins stay coloured pins
- [ ] 5.2 Numbers are visible in the bubbles. If bubbles show no number, the style's font name differs: tell me, it is a one-line fix
- [ ] 5.3 Tap a bubble: map zooms in and it splits; keep tapping until single pins
- [ ] 5.4 Tap a single pin: selects it, card shows, selected pin styling unchanged
- [ ] 5.5 Pick an event from search: flies there, shows as a single selected pin (not inside a bubble)
- [ ] 5.6 Filters/categories change which pins cluster; counts update
- [ ] 5.7 Tap empty map: selection clears; "add event" placement mode still works

## 6. Earlier unconfirmed items
- [ ] 6.1 Safety tips gate: clear app storage first. Join/create shows tips once; after accepting, not again; Profile > Meeting people safely always opens (does not set the flag)
- [ ] 6.2 Create event with cover photo works; requires Public place + confirm switch
- [ ] 6.3 Block a user from a chat: their messages vanish everywhere; Profile > Blocked users lists them and Unblock works
- [ ] 6.4 Messages tab shows "Message from a blocked user" for a blocked sender

## 7. Deployment and retention (new, when you pick a host)
- [ ] 7.1 Deploy per `docs/DEPLOY.md`; `/health` returns ok from your phone's browser
- [ ] 7.2 App with `EXPO_PUBLIC_API_URL` pointing at the host: send a message, report, claim a username
- [ ] 7.3 Two quick users behind the host are NOT rate-limited together (needs `TRUST_PROXY=1`)
- [ ] 7.4 `npm run purge-reports:dev` locally: prints "Deleted N report(s)". Check in the console that only old reports went

## 8. Server-side event and group creation (new)
- [ ] 8.1 Create an event (with and without a cover photo, one-off and weekly): appears on the map; you are counted as interested (count 1); you can un-toggle and re-toggle
- [ ] 8.2 Backend off: creating an event shows a friendly error, the form stays filled
- [ ] 8.3 Try 6 events in a day: the 6th is refused with "up to 5 events per day"
- [ ] 8.4 Your community event with fewer than 3 interested: "Create group" is refused with the "needs 3 interested people" message; after two other accounts mark interest, it works
- [ ] 8.5 A built-in (curated) event: starting a group works at any interest level; the group title is the event name
- [ ] 8.6 Group size slider values 2 and 20 work; the created group opens in chat
- [ ] 8.7 After publishing the new rules: direct event/group creation from the client is denied (rules tests cover this)

## Known gaps (not tested here because they need your setup)
- Firestore-backed server code has never run against a real project until you run 1.x
- Rate limits are in memory (single server instance only)
- Email verification and password rules are intentionally last
