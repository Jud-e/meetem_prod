import { collection, onSnapshot, query, orderBy, limit, Unsubscribe } from 'firebase/firestore';
import { apiFetch } from './api';
import { db } from './firebase';
import { ChatMessage } from '../types/models';

function messagesCol(groupId: string) {
  if (!db) return null;
  return collection(db, 'groups', groupId, 'messages');
}

export function subscribeToMessages(groupId: string, callback: (messages: ChatMessage[]) => void): Unsubscribe {
  const col = messagesCol(groupId);
  if (!col) {
    callback([]);
    return () => {};
  }

  const q = query(col, orderBy('sentAt', 'asc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const messages = snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }));
      callback(messages);
    },
    (error) => {
      console.warn('subscribeToMessages failed', error);
      callback([]);
    },
  );
}

/**
 * Sends a message through the MeetEm server. The server checks you're a member, rate-limits, and fills in
 * your username and the time itself, so none of those can be faked from the app.
 */
export async function sendMessage(groupId: string, text: string, imageData?: string, replyTo?: string, poll?: boolean): Promise<void> {
  const trimmed = text.trim();
  if (!trimmed && !imageData) return;
  await apiFetch(`/groups/${encodeURIComponent(groupId)}/messages`, {
    method: 'POST',
    body: { text: trimmed, imageData, replyTo, poll: poll || undefined },
  });
}

/** Live-subscribes to just the newest message in a group (null if the chat is empty). */
export function subscribeToLastMessage(groupId: string, callback: (message: ChatMessage | null) => void): Unsubscribe {
  const col = messagesCol(groupId);
  if (!col) {
    callback(null);
    return () => {};
  }
  const q = query(col, orderBy('sentAt', 'desc'), limit(1));
  return onSnapshot(
    q,
    (snapshot) => {
      const d = snapshot.docs[0];
      callback(d ? { id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) } : null);
    },
    (error) => {
      console.warn('subscribeToLastMessage failed', error);
      callback(null);
    },
  );
}