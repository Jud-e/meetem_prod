# Moderation tools

A command line tool for you (the admin). It runs on your laptop with the same Firebase key as the backend. There is no web page or endpoint for it, so nobody else can reach it.

## Setup
In `server/`, make sure `.env` has `GOOGLE_APPLICATION_CREDENTIALS=C:\\keys\\meetem-serviceAccount.json` (the key stays outside the repo). Then:

```
cd server
npm run mod -- <command>
```
(`--` matters: it passes the command through npm.) On a deployed build use `npm run mod:prod -- <command>` after `npm run build`.

A person can be given as a user id or `@username`.

## Commands
| Command | What it does |
|---|---|
| `reports` / `reports --all` / `reports --resolved` / `--limit 20` | List reports, newest first (default: open) |
| `resolve <reportId> [note]` | Close a report |
| `user <ref>` | Strikes, reports against them (and from how many different people), groups, events |
| `ban <ref> [reason] --yes` | Disables sign-in, signs out existing sessions, removes them from all groups, hides their events. Their messages stay as evidence. Without `--yes` it only shows the summary |
| `unban <ref>` | Allows sign-in again. Their events stay hidden until you unhide each |
| `verify <ref>` / `unverify <ref>` | Gives or removes the Verified host badge and the 10 events/day cap |
| `clear-strikes <ref>` | Resets strikes so the person can become a Trusted host again |
| `hide-event <eventId> [reason]` / `unhide-event <eventId>` | Takes an event off (or back onto) the map |
| `remove-message <groupId> <messageId>` | Replaces a message (and its photo) with "[removed by a moderator]". Ids are shown by `reports` |

## Suggested routine
1. `reports` once a day.
2. For each: read the quoted text, `user <ref>` to see if it is a pattern (several different reporters matters more than many reports by one person).
3. Act (`remove-message`, `hide-event`, `ban`), then `resolve` with a short note.
Three reports from different people already remove a person from that group automatically and add a strike.

## Notes
- Apple and Google expect a way to act on reports promptly; this plus the in-app Report button is your answer. Keep a rough habit of checking within 24 hours.
- Reports are deleted automatically after the retention period (`REPORT_RETENTION_DAYS`).
- Banned accounts are disabled, not deleted. To erase an account entirely, use the delete-account flow or the Firebase console.