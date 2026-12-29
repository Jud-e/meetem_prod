import express, { Router } from 'express';
import { z } from 'zod';
import { AuthProvider } from '../auth.js';
import { Config } from '../config.js';
import { perUser } from '../middleware/limits.js';
import { notifyEventChange, noopPushSender, PushSender } from '../push.js';
import { EventPatch, HostTier, Store } from '../store.js';
import { COVER_BODY_LIMIT, COVER_MAX_CHARS, isValidJpegDataUri } from '../validation.js';

export const CATEGORIES = ['sports', 'food', 'music', 'arts', 'learning', 'games', 'outdoors', 'tech'] as const;
export const INTEREST_THRESHOLD = 3; // community events need this many interested people before a group can start
/** Events a person may create per day, by host tier. */
export const EVENTS_PER_DAY: Record<HostTier, number> = { new: 2, trusted: 5, verified: 10 };
export const TRUSTED_MIN_ACCOUNT_AGE_MS = 7 * 86_400_000;
export const TRUSTED_MIN_PAST_EVENTS = 2;
const DAY = 86_400_000;

const eventBody = z
  .object({
    name: z.string().trim().min(3).max(80),
    category: z.enum(CATEGORIES),
    time: z.string().max(40).regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}T/),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    venue: z.string().trim().min(3).max(100),
    priceCents: z.number().int().min(0).max(9999999).optional(),
    setting: z.enum(['Indoor', 'Outdoor', 'Both']).optional(),
    publicPlace: z.literal(true), // community events must be at a public meeting place
    schedule: z
      .object({ weekday: z.number().int().min(0).max(6), hour: z.number().int().min(0).max(23), minute: z.number().int().min(0).max(59) })
      .strict()
      .optional(),
    imageData: z.string().optional(),
  })
  .strict();

const SCHEDULE = z
  .object({ weekday: z.number().int().min(0).max(6), hour: z.number().int().min(0).max(23), minute: z.number().int().min(0).max(59) })
  .strict();

/** Same rules as creating, but every field is optional. `null` removes the weekly repeat or the cover photo. */
const patchBody = z
  .object({
    name: z.string().trim().min(3).max(80),
    category: z.enum(CATEGORIES),
    time: z.string().max(40).regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}T/),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    venue: z.string().trim().min(3).max(100),
    priceCents: z.number().int().min(0).max(9999999).nullable(),
    setting: z.enum(['Indoor', 'Outdoor', 'Both']).nullable(),
    schedule: SCHEDULE.nullable(),
    imageData: z.string().nullable(),
  })
  .partial()
  .strict()
  .refine((o) => Object.keys(o).length > 0);

const groupBody = z
  .object({ eventName: z.string().trim().min(1).max(120).optional(), maxMembers: z.number().int().min(2).max(20) })
  .strict();

/**
 * Host tiers (shown to attendees as a badge; the host's identity is never shown):
 *  verified: marked by you in the database (`verified: true` on the user's record), for example a library or club
 *  trusted:  account at least 7 days old, at least 2 of their events already took place, and no removals after reports
 *  new:      everyone else
 */
export async function hostTierFor(store: Store, auth: AuthProvider, uid: string, now: number): Promise<HostTier> {
  const profile = await store.getProfile(uid);
  if (profile?.verified) return 'verified';
  if ((profile?.strikes ?? 0) > 0) return 'new';
  const created = await auth.accountCreatedAt(uid);
  if (created === 0 || now - created < TRUSTED_MIN_ACCOUNT_AGE_MS) return 'new';
  const stats = await store.getHostStats(uid, new Date(now).toISOString());
  return stats.pastEvents >= TRUSTED_MIN_PAST_EVENTS ? 'trusted' : 'new';
}

export function eventsRouter(store: Store, auth: AuthProvider, config: Config, push: PushSender = noopPushSender): Router {
  const r = Router();
  const hourly = perUser(3_600_000, 10, 'Too many events created. Try again later.');
  const editsHourly = perUser(3_600_000, 20, 'Too many changes. Try again later.');
  const groupsHourly = perUser(3_600_000, 10, 'Too many groups created. Try again later.');

  r.post('/events', hourly, express.json({ limit: COVER_BODY_LIMIT }), async (req, res) => {
    const parsed = eventBody.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Please check the event details.' });
    const d = parsed.data;
    if (!Number.isFinite(Date.parse(d.time))) return void res.status(400).json({ error: 'That date and time is not valid.' });
    if (d.imageData !== undefined && !isValidJpegDataUri(d.imageData, COVER_MAX_CHARS)) {
      return void res.status(400).json({ error: 'That cover photo could not be used.' });
    }
    const uid = req.uid!;
    const now = config.now();
    const hostTier = await hostTierFor(store, auth, uid, now);
    const cap = EVENTS_PER_DAY[hostTier];
    if ((await store.countEventsCreatedSince(uid, now - DAY)) >= cap) {
      return void res.status(429).json({ error: `You can create up to ${cap} events per day${hostTier === 'new' ? ' while you are a new host' : ''}.` });
    }
    const id = await store.createEvent({
      name: d.name,
      category: d.category,
      time: d.time,
      lat: d.lat,
      lng: d.lng,
      venue: d.venue,
      ...(d.priceCents !== undefined ? { priceCents: d.priceCents } : {}),
      ...(d.setting ? { setting: d.setting } : {}),
      publicPlace: true,
      ...(d.schedule ? { schedule: d.schedule } : {}),
      ...(d.imageData ? { imageData: d.imageData } : {}),
      createdBy: uid,
      createdAt: now,
      hostTier,
    });
    res.status(201).json({ id, hostTier });
  });

  /** Starts a group for an event. The server enforces the "3 interested" rule for community events. */
  r.post('/events/:eventId/groups', groupsHourly, async (req, res) => {
    const parsed = groupBody.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Group size must be between 2 and 20.' });
    const eventId = String(req.params.eventId);
    if (eventId.length === 0 || eventId.length > 60) return void res.status(400).json({ error: 'Unknown event.' });

    const info = await store.getEventInfo(eventId);
    let eventName: string;
    if (info) {
      if (info.cancelled || info.hidden) return void res.status(403).json({ error: 'This event is no longer available.', code: 'event_unavailable' });
      if (info.isUgc && info.interestCount < INTEREST_THRESHOLD) {
        return void res.status(403).json({
          error: `This event needs ${INTEREST_THRESHOLD} interested people before a group can start.`,
          code: 'not_enough_interest',
        });
      }
      eventName = info.name; // the stored name, so a client can't title a group however it likes
    } else {
      // Built-in events live inside the app, not the database: take the title the app sent.
      if (!parsed.data.eventName) return void res.status(400).json({ error: 'Unknown event.' });
      eventName = parsed.data.eventName;
    }
    const id = await store.createGroup({ eventId, eventName, creatorId: req.uid!, maxMembers: parsed.data.maxMembers, now: config.now() });
    res.status(201).json({ id });
  });

  /** Loads an event the caller may change: theirs, a community event, still live. Sends the error itself otherwise. */
  async function ownEvent(req: express.Request, res: express.Response) {
    const info = await store.getEventInfo(String(req.params.eventId));
    if (!info || !info.isUgc) return void res.status(404).json({ error: 'Unknown event.' });
    if (info.createdBy !== req.uid) return void res.status(403).json({ error: 'Only the host can change this event.' });
    if (info.hidden) return void res.status(403).json({ error: 'This event is no longer available.' });
    return info;
  }

  r.patch('/events/:eventId', editsHourly, express.json({ limit: COVER_BODY_LIMIT }), async (req, res) => {
    const info = await ownEvent(req, res);
    if (!info) return;
    if (info.cancelled) return void res.status(403).json({ error: 'This event was cancelled.' });
    const parsed = patchBody.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Please check the event details.' });
    const d = parsed.data;
    const now = config.now();
    if (d.time !== undefined) {
      const t = Date.parse(d.time);
      if (!Number.isFinite(t)) return void res.status(400).json({ error: 'That date and time is not valid.' });
      if (t < now - 3_600_000) return void res.status(400).json({ error: 'That time has already passed.' });
    }
    if ((d.lat === undefined) !== (d.lng === undefined)) return void res.status(400).json({ error: 'Please check the event details.' });
    if (typeof d.imageData === 'string' && !isValidJpegDataUri(d.imageData, COVER_MAX_CHARS)) {
      return void res.status(400).json({ error: 'That cover photo could not be used.' });
    }
    const patch: EventPatch = d as EventPatch;
    await store.updateEvent(info.id, patch, now);

    const changed: string[] = [];
    if (d.time !== undefined && d.time !== info.time) changed.push('time');
    if ((d.venue !== undefined && d.venue !== info.venue) || (d.lat !== undefined && (d.lat !== info.lat || d.lng !== info.lng))) changed.push('place');
    if (d.name !== undefined && d.name !== info.name) changed.push('name');
    if (changed.length > 0) await notifyEventChange({ store, push }, { id: info.id, name: d.name ?? info.name, hostId: req.uid! }, 'changed', changed);
    res.json({ ok: true });
  });

  /** Cancelling keeps the event record (so people with a group see why it vanished) but removes it from the map. */
  r.post('/events/:eventId/cancel', editsHourly, async (req, res) => {
    const info = await ownEvent(req, res);
    if (!info) return;
    if (!info.cancelled) {
      await store.cancelEvent(info.id, config.now());
      await notifyEventChange({ store, push }, { id: info.id, name: info.name, hostId: req.uid! }, 'cancelled');
    }
    res.json({ ok: true });
  });
  return r;
}