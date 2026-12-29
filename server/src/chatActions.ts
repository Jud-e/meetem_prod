import type { NewMessage } from './store.js';
export type Kind = 'reactions' | 'votes';
export function updateCounts(message: NewMessage, kind: Kind, index: number, previous?: number) {
  if (message.senderId === 'deleted' || message.text === '[removed by a moderator]') return null;
  const counts = [...(message[kind] ?? (kind === 'reactions' ? [0, 0, 0, 0] : []))];
  if (!Number.isInteger(index) || index < 0 || index >= counts.length) return null;
  if (previous !== undefined) counts[previous] = Math.max(0, (counts[previous] ?? 0) - 1);
  const selected = previous === index ? null : index;
  if (selected !== null) counts[selected] = (counts[selected] ?? 0) + 1;
  return { counts, selected };
}
