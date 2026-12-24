import express, { Router } from 'express';
import { z } from 'zod';
import { Config } from '../config.js';
import { perUser } from '../middleware/limits.js';
import { Store } from '../store.js';
import { COVER_BODY_LIMIT, COVER_MAX_CHARS, isValidJpegDataUri } from '../validation.js';

export const CATEGORIES = ['sports', 'food', 'music', 'arts', 'learning', 'games', 'outdoors', 'tech'] as const;
export const INTEREST_THRESHOLD = 3; // community events need this many interested people before a group can start
export const EVENTS_PER_DAY = 5;
const DAY = 86_400_000;

const eventBody = z
  .object({
    name: z.string().trim().min(3).max(80),
    category: z.enum(CATEGORIES),
    time: z.string().max(40).regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}T/),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    venue: z.string().trim().min(3).max(100),
    publicPlace: z.literal(true), // community events must be at a public meeting place
    schedule: z
      .object({ weekday: z.number().int().min(0).max(6), hour: z.number().int().min(0).max(23), minute: z.number().int().min(0).max(59) })
      .strict()
      .optional(),
    imageData: z.string().optional(),
  })
  .strict();

const groupBody = z
  .object({ eventName: z.string().trim().min(1).max(120).optional(), maxMembers: z.number().int().min(2).max(20) })
  .strict();

export function eventsRouter(store: Store, config: Config): Router {
  const r = Router();
  const hourly = perUser(3_600_000, 10, 'Too many events created. Try again later.');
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
    if ((await store.countEventsCreatedSince(uid, now - DAY)) >= EVENTS_PER_DAY) {
      return void res.status(429).json({ error: `You can create up to ${EVENTS_PER_DAY} events per day.` });
    }
    const id = await store.createEvent({
      name: d.name,
      category: d.category,
      time: d.time,
      lat: d.lat,
      lng: d.lng,
      venue: d.venue,
      publicPlace: true,
      ...(d.schedule ? { schedule: d.schedule } : {}),
      ...(d.imageData ? { imageData: d.imageData } : {}),
      createdBy: uid,
      createdAt: now,
    });
    res.status(201).json({ id });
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
  return r;
}