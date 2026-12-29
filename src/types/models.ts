export type EventCategory = 'sports' | 'food' | 'music' | 'arts' | 'learning' | 'games' | 'outdoors' | 'tech';

/** Repeats weekly at this time. weekday: 0 = Sunday … 6 = Saturday (same as Date.getDay()). */
export type EventSchedule = { weekday: number; hour: number; minute: number };

/** Community-event host standing, set by the server. The host's identity is never shown. */
export type HostTier = 'new' | 'trusted' | 'verified';

export type EventItem = {
  id: string;
  name: string;
  time: string; // ISO string. For recurring events this is just an anchor; use nextStart() instead.
  lat: number;
  lng: number;
  interestCount: number; // base count + live interest taps (merged by useEvents)
  isUgc: boolean;
  category: EventCategory;
  schedule?: EventSchedule;
  priceCents?: number;
  setting?: 'Indoor' | 'Outdoor' | 'Both';
  venue?: string;
  description?: string;
  createdAt?: number; // server timestamp in milliseconds
  createdBy?: string; // uid, set on community events
  imageData?: string; // creator's cover photo as a compressed JPEG data URI; absent = category default
  hostTier?: HostTier; // community events only; older events have none
  cancelled?: boolean; // host cancelled it (hide from the map)
  hidden?: boolean; // removed by a moderator (hide everywhere)
};

export type Group = {
  id: string;
  eventId: string;
  eventName: string;
  memberIds: string[];
  memberCount: number; // kept in sync with memberIds.length via transactions
  maxMembers?: number; // set by the creator (2–20). Older groups have none and default to GROUP_CAPACITY.
  excludedUserIds: string[];
  createdAt: number; // epoch millis
};

export const GROUP_CAPACITY = 20; // hard ceiling for any group
export const GROUP_MIN_SIZE = 2;

export function groupLimit(group: Pick<Group, 'maxMembers'>): number {
  return group.maxMembers ?? GROUP_CAPACITY;
}

export type ChatMessage = {
  votes?: number[];
  reactions?: number[];
  replyTo?: string;
  removedByModerator?: boolean;
  id: string;
  senderId: string;
  senderName: string;
  text: string; // may be empty for a photo-only message
  imageData?: string; // data:image/jpeg;base64,… (chat photo)
  sentAt: number; // epoch millis
};