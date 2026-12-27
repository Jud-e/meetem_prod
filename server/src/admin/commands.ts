import { Moderation } from './moderation.js';

export const USAGE = `MeetEm moderation tool

  reports [--all | --resolved] [--limit N]   list reports (default: open ones, newest first)
  resolve <reportId> [note]                  close a report
  user <uid|@username>                       show strikes, reports, groups, events
  ban <uid|@username> [reason] --yes         disable sign-in, remove from all groups, hide their events
  unban <uid|@username>                      allow sign-in again (their events stay hidden)
  verify <uid|@username>                     give the "Verified host" badge
  unverify <uid|@username>
  clear-strikes <uid|@username>
  hide-event <eventId> [reason]              take an event off the map
  unhide-event <eventId>
  remove-message <groupId> <messageId>       replace a message with "[removed by a moderator]"
`;

const when = (ms: number) => new Date(ms).toISOString().replace('T', ' ').slice(0, 16);

export async function run(argv: string[], mod: Moderation, log: (...a: unknown[]) => void = console.log) {
  const flags = new Set(argv.filter((a) => a.startsWith('--') && !/^--limit/.test(a)));
  const limitIdx = argv.indexOf('--limit');
  const limit = limitIdx >= 0 ? Number(argv[limitIdx + 1]) || 50 : 50;
  const args = argv.filter((a, i) => !a.startsWith('--') && !(limitIdx >= 0 && i === limitIdx + 1));
  const [cmd, a, ...rest] = args;
  if (!cmd) return void log(USAGE);

  const need = (v: string | undefined, what: string) => {
    if (!v) throw new Error(`Missing ${what}.\n\n${USAGE}`);
    return v;
  };

  switch (cmd) {
    case 'reports': {
      const status = flags.has('--all') ? 'all' : flags.has('--resolved') ? 'resolved' : 'open';
      const rows = await mod.reports(status, limit);
      if (rows.length === 0) return void log(`No ${status} reports.`);
      for (const r of rows) {
        log(`[${r.id}] ${when(r.createdAt)}  ${r.status}  reported: ${r.reportedName} (${r.reportedUserId})`);
        log(`   reason: ${r.reason}   group: ${r.groupId}   message: ${r.messageId ?? '-'}`);
        if (r.messageText) log(`   text: ${r.messageText.slice(0, 200)}`);
        if (r.resolution) log(`   resolution: ${r.resolution}`);
      }
      return;
    }
    case 'resolve':
      await mod.resolveReport(need(a, 'report id'), rest.join(' '));
      return void log('Report resolved.');
    case 'user':
      return void log(await mod.user(need(a, 'user')));
    case 'ban': {
      const ref = need(a, 'user');
      if (!flags.has('--yes')) {
        log(await mod.user(ref));
        return void log('\nThis disables their account. Run the same command with --yes to confirm.');
      }
      return void log('Banned:', await mod.ban(ref, rest.join(' ')));
    }
    case 'unban':
      return void log('Unbanned:', await mod.unban(need(a, 'user')));
    case 'verify':
      return void log('Verified:', await mod.verify(need(a, 'user'), true));
    case 'unverify':
      return void log('Unverified:', await mod.verify(need(a, 'user'), false));
    case 'clear-strikes':
      return void log('Strikes cleared:', await mod.clearStrikes(need(a, 'user')));
    case 'hide-event':
      await mod.hideEvent(need(a, 'event id'), true, rest.join(' '));
      return void log('Event hidden.');
    case 'unhide-event':
      await mod.hideEvent(need(a, 'event id'), false, '');
      return void log('Event visible again.');
    case 'remove-message':
      await mod.removeMessage(need(a, 'group id'), need(rest[0], 'message id'));
      return void log('Message removed.');
    default:
      log(USAGE);
  }
}