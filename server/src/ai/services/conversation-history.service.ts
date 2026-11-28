import { Conversation } from '../models/conversation.model.js';
import { listConversations } from './conversation.service.js';
import { wakeChatImageCleanup } from './chat-image-storage.service.js';

/** Persist cleanup intent first; the existing worker keeps keys until R2 succeeds. */
export async function clearConversationHistory(userId: string, deps = { conversations: Conversation, list: listConversations, wake: wakeChatImageCleanup }) {
  const now = new Date();
  await deps.conversations.updateMany({ userId, deletedAt: null, lockUntil: { $lte: now } }, { $set: {
    deletedAt: now, cleanupPending: true, cleanupNextAttemptAt: new Date(0), cleanupAttempts: 0,
    title: '', lockToken: '', activeRequestId: '', lockUntil: new Date(0),
  } });
  deps.wake();
  return { conversations: await deps.list(userId), cleanupPending: true };
}
