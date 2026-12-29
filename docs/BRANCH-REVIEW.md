# Reviewing steps 5–9

Start with `discover`. Each row adds one commit on top of the previous row.
Use the matching app and server from each branch. These changes do not deploy a backend.
Use a test Firebase project with the existing rules, a configured Expo development build and two test accounts. Point the app's EXPO_PUBLIC_API_URL at your test server. Type-check both packages and restart the server after switching branches.

| Branch | What to test |
| --- | --- |
| arrival-coordination | Join the same group on both accounts. Open the chat for a server-backed event starting in 15 minutes. Change “On my way” to “I've arrived”. The second account should see one arrival and no duplicate within 30 seconds. Collapse the card. An event starting in two hours should have no card. |
| animations-skeletons | Try a cold launch on a throttled connection. Inspect Discover, My Plans, group lists and chat while data loads. Tap the heart and switch tabs. Repeat with reduced motion enabled. |
| messaging-improvements | Hold a message for Reply, reactions or safety actions. Create a Yes/Maybe/No poll using the chart icon and vote from both accounts. Tap the same choice again to undo. Test photo preview and a blocked sender. Mute one account and verify it gets no new chat pushes. Event-change alerts remain enabled. |
| gamification | After the event starts, open Profile → Adventure Passport. A first arrival in a new topic earns 35 XP. Changing groups for the same session must not double the score. An account without an arrival should have zero. |
| familiar-faces | Both accounts must have selected Arrived for the same group and occurrence. Keep both in that group. Once the check-in window closes, have one join a different future event. Both opt in under Profile → Privacy & safety. Open the new event as the other account, verify the count, then opt out or block in either direction and reopen. |

## Scope and data

- The arrival card runs from one hour before to one hour after the start. It uses the event's public venue and voluntary group status totals. No GPS or background tracking. Weekly schedules assume the Vancouver market. A built-in example without a matching event in the backend cannot accept a check-in.
- The app reads messages through the existing group listener. Replies store only a message ID. Poll and reaction totals are shared. Personal choices, muted chats and check-ins are stored under each private user document. Unread markers are local to this installation. The inbox dot reflects the latest message, not a full unread count.
- The passport counts self-reported check-ins, not verified attendance. It awards 25 XP per event session plus 10 per distinct topic. Levels advance every 100 XP. The monthly goal is three sessions, using Vancouver time.
- Familiar Faces defaults off. Opting in includes prior check-ins. Only a count is returned, and small groups may still allow inference. The viewer's latest 20 closed check-ins are considered. Leaving the original group breaks that match. Events with more than 100 eligible candidates suppress the count. The count refreshes on opening the event. This feature does not change existing group membership read rules.
- Existing account deletion recursively removes private user records. There is no automatic expiry for check-in history. Review retention before a public rollout.
- No new environment variables or dependencies are required. Live Firestore transactions, production notifications and native device behavior need separate verification.

## Automated checks

From the repository root with both sets of dependencies installed, run the following in a shell.

```sh
npx tsc --noEmit
server/node_modules/.bin/vitest run tests/*.test.mjs
cd server
npm run typecheck
npm test
```
