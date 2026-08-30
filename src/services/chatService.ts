import { collection, addDoc, onSnapshot, query, orderBy, Unsubscribe } from 'firebase/firestore';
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
