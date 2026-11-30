import { randomUUID } from 'node:crypto';
import { ChatTurn, Conversation } from '../models/conversation.model.js';
import { ChatUpload } from '../services/direct-image.service.js';
import { ChatVideoUpload } from '../services/direct-video.service.js';
import { chatImageKey, chatVideoKey, deleteChatImage } from '../../services/r2.service.js';
import { cleanupRetryDelay, cleanupErrorInfo } from '../utils/cleanup-retry.js';

const attachments = { $or: [{ 'images.0': { $exists: true } }, { 'videos.0': { $exists: true } }] };

/** Hide only saved user attachments. Keep keys until the worker has deleted R2 objects. */
export async function clearUserMedia(userId: string, deps = { turns: ChatTurn, wake: wakeUserMediaCleanup }) {
  const at = new Date();
  const result = await deps.turns.updateMany({ userId, mediaDeletedAt: null, status: { $in: ['completed', 'failed', 'stopped', 'processing'] }, ...attachments }, {
    $set: { mediaDeletedAt: at, mediaCleanupPending: true, mediaCleanupAttempts: 0, mediaCleanupNextAttemptAt: new Date(0) },
  });
  // A deleted failed upload must not block unrelated new messages forever.
  await deps.turns.updateMany({ userId, mediaDeletedAt: { $ne: null }, status: 'failed' }, { $set: { status: 'stopped', failureCode: null, progressStage: null } });
  deps.wake();
  const remaining = await deps.turns.countDocuments({ userId, mediaDeletedAt: null, ...attachments });
  return { clearedCount: result.modifiedCount, remaining, pending: true };
}

type MediaTurn = { _id: unknown; userId: string; conversationId: string; requestId: string };
const repository = { turns: ChatTurn, conversations: Conversation, images: ChatUpload, videos: ChatVideoUpload, remove: deleteChatImage };

/** Never removes turns, answers, generated posters/portraits, Search history or catalogue assets. */
export async function cleanupUserMedia(turn: MediaTurn, deps = repository) {
  const token = randomUUID();
  const locked = await deps.conversations.findOneAndUpdate({ _id: turn.conversationId, userId: turn.userId, deletedAt: null, lockUntil: { $lte: new Date() } }, {
    $set: { lockToken: token, activeRequestId: '', lockUntil: new Date(Date.now() + 120000) },
  }, { returnDocument: 'after' });
  if (!locked) {
    // Yield this batch slot to later jobs while an active request owns the chat.
    await deps.turns.updateOne({ _id: turn._id, userId: turn.userId, mediaCleanupPending: true }, { $set: { mediaCleanupNextAttemptAt: new Date(Date.now() + 15000) } });
    return;
  }
  try {
    const row = await deps.turns.findOne({ _id: turn._id, userId: turn.userId, conversationId: turn.conversationId, mediaCleanupPending: true, mediaDeletedAt: { $ne: null } }).lean();
    if (!row) return;
    // We acquired an expired/idle conversation lease. A processing turn left by
    // a crashed server must not retain private files forever or commit a late answer.
    if (row.status === 'processing') {
      await deps.turns.updateOne({ _id: row._id, userId: row.userId, mediaCleanupPending: true, status: 'processing' }, {
        $set: { status: 'stopped', progressStage: null, failureCode: null },
      });
    }
    const keys = new Set<string>();
    for (const [index, image] of (row.images ?? []).entries()) {
      const expected = chatImageKey(row.conversationId, row.requestId, index, image.hash);
      if (image.key && image.key !== expected) throw Error('INVALID_USER_IMAGE_KEY');
      keys.add(expected);
    }
    for (const video of row.videos ?? []) {
      if (video.key !== chatVideoKey(row.conversationId, row.requestId, video.hash)) throw Error('INVALID_USER_VIDEO_KEY');
      keys.add(video.key);
    }
    // Reservations stay until their original expiry. The expiry worker repeats deletion
    // for an already-issued PUT that finishes after this cleanup.
    for (const upload of await deps.images.find({ userId: row.userId, conversationId: row.conversationId, requestId: row.requestId }).lean()) {
      for (const [index, image] of upload.images.entries()) {
        const expected = chatImageKey(row.conversationId, row.requestId, index, image.hash!);
        if (image.key !== expected) throw Error('INVALID_USER_IMAGE_KEY');
        keys.add(expected);
      }
    }
    for (const upload of await deps.videos.find({ userId: row.userId, conversationId: row.conversationId, requestId: row.requestId }).lean()) {
      if (upload.key !== chatVideoKey(row.conversationId, row.requestId, upload.hash)) throw Error('INVALID_USER_VIDEO_KEY');
      keys.add(upload.key);
    }
    for (const key of keys) await deps.remove(key);
    await deps.turns.updateOne({ _id: row._id, userId: row.userId, mediaDeletedAt: row.mediaDeletedAt, mediaCleanupPending: true }, {
      $set: { images: [], videos: [], checkpoints: {}, attachmentKind: null, mediaCleanupPending: false, mediaCleanupAttempts: 0,
        ...(row.status === 'failed' ? { status: 'stopped', failureCode: null, progressStage: null } : {}) },
    });
  } catch (error) {
    const row = await deps.turns.findOne({ _id: turn._id, userId: turn.userId, mediaCleanupPending: true }).lean();
    const attempts = (row?.mediaCleanupAttempts ?? 0) + 1;
    await deps.turns.updateOne({ _id: turn._id, userId: turn.userId, mediaCleanupPending: true }, { $set: {
      mediaCleanupAttempts: attempts, mediaCleanupNextAttemptAt: new Date(Date.now() + cleanupRetryDelay(attempts)),
    } });
    console.warn('[USER_MEDIA_CLEANUP]', { attempts, ...cleanupErrorInfo(error) });
  } finally {
    await deps.conversations.updateOne({ _id: turn.conversationId, userId: turn.userId, lockToken: token }, { $set: { lockToken: '', lockUntil: new Date(0) } });
  }
}

let wakeCleanup = () => {};
export function wakeUserMediaCleanup() { wakeCleanup(); }
export function startUserMediaCleanup() {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      const rows = await ChatTurn.find({ mediaCleanupPending: true, mediaCleanupNextAttemptAt: { $lte: new Date() } }).sort({ mediaCleanupNextAttemptAt: 1 }).limit(20).select('-images.data').lean();
      for (const row of rows) await cleanupUserMedia(row);
    } catch { console.warn('[USER_MEDIA_CLEANUP] Cleanup will retry'); }
    finally { running = false; }
  };
  wakeCleanup = () => { void run(); };
  void run(); setInterval(() => { void run(); }, 15000).unref();
}
