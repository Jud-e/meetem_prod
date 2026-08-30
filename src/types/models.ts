export type EventItem = {
  id: string;
  name: string;
  time: string; // ISO string
  lat: number;
  lng: number;
  interestCount: number;
  isUgc: boolean;
};

export type Group = {
  id: string;
  eventId: string;
  eventName: string;
  memberIds: string[];
  memberCount: number; // kept in sync with memberIds.length via transactions
  excludedUserIds: string[];
  createdAt: number; // epoch millis
};

export const GROUP_CAPACITY = 20;

export type ChatMessage = {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  sentAt: number; // epoch millis
};
