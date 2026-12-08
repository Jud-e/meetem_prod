import { addDoc, collection, limit, onSnapshot, orderBy, query, Unsubscribe } from 'firebase/firestore';
import { ChatMessage } from '../types/models';
import { db } from './firebase';

function messagesCol(groupId: string) {
  if (!db) return null;
  return collection(db, 'groups', groupId, 'messages');
}

export function subscribeToMessages(groupId: string, callback: (messages: ChatMessage[]) => void): Unsubscribe {
  const col = messagesCol(groupId);
  if (!col) {
    callback([]);
    return () => { };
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

export async function sendMessage(
  groupId: string,
  senderId: string,
  senderName: string,
  text: string,
): Promise<void> {
  const col = messagesCol(groupId);
  if (!col) return;
  const trimmed = text.trim();
  if (!trimmed) return;
  await addDoc(col, {
    senderId,
    senderName,
    text: trimmed,
    sentAt: Date.now(),
  });
}

/** Live-subscribes to just the newest message in a group (null if the chat is empty). */
export function subscribeToLastMessage(groupId: string, callback: (message: ChatMessage | null) => void): Unsubscribe {
  const col = messagesCol(groupId);
  if (!col) {
    callback(null);
    return () => { };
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