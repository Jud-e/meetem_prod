import { Router } from 'express';
import { z } from 'zod';
import { AuthProvider } from '../auth.js';
import { Config } from '../config.js';
import { perUser } from '../middleware/limits.js';
import { Store } from '../store.js';
import { REMOVAL_THRESHOLD, REPORT_REASONS } from '../validation.js';

const body = z
  .object({
    reportedUserId: z.string().min(1).max(128),
    reason: z.enum(REPORT_REASONS),
    messageId: z.string().max(60).nullish(),
    messageText: z.string().max(500).nullish(),
  })
  .strict();

export function reportsRouter(store: Store, auth: AuthProvider, config: Config): Router {
  const r = Router();
  const limit = perUser(3_600_000, 10, 'Too many reports. Try again later.');

  r.post('/groups/:groupId/reports', limit, async (req, res) => {
    const parsed = body.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Invalid report.' });
    const { reportedUserId, reason } = parsed.data;
    const uid = req.uid!;
    const groupId = String(req.params.groupId);

    if (reportedUserId === uid) return void res.status(400).json({ error: "You can't report yourself." });

    const group = await store.getGroup(groupId);
    if (!group || !group.memberIds.includes(uid) || !group.memberIds.includes(reportedUserId)) {
      return void res.status(403).json({ error: 'Both people must be members of this group.' });
    }

    // New accounts can't report: raises the cost of using throwaway accounts to push someone out.
    if (config.reportMinAccountAgeMs > 0) {
      const created = await auth.accountCreatedAt(uid);
      if (created === 0 || config.now() - created < config.reportMinAccountAgeMs) {
        return void res.status(403).json({ error: 'Your account is too new to file reports.' });
      }
    }

    const target = await store.getProfile(reportedUserId);
    const result = await store.fileReport({
      groupId,
      reporterId: uid,
      reportedUserId,
      reportedName: target?.username ?? 'MeetEm user',
      reason,
      messageId: parsed.data.messageId ?? null,
      messageText: parsed.data.messageText ?? null,
      now: config.now(),
    });

    let removed = false;
    if (result.reportCount >= REMOVAL_THRESHOLD) {
      removed = await store.removeMember(groupId, reportedUserId);
      if (removed) await store.addStrike(reportedUserId); // a removal counts against their host standing
    }
    res.status(result.alreadyReported ? 200 : 201).json({ alreadyReported: result.alreadyReported, removed });
  });
  return r;
}