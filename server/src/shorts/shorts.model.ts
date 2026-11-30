import { Schema, model } from 'mongoose';
const schema = new Schema({
  _id: { type: String, required: true },
  movieId: { type: Number, required: true },
  title: { type: String, required: true }, description: { type: String, default: '' },
  videoKey: { type: String, required: true }, thumbnailKey: { type: String, required: true },
  fileHash: { type: String, required: true, unique: true },
  duration: { type: Number, required: true }, width: Number, height: Number,
  fingerprintVersion: { type: Number, default: 1 },
  frames: [{ _id: false, time: Number, hash: String }],
  status: { type: String, enum: ['ready'], default: 'ready' },
}, { timestamps: true, collection: 'shorts' });
schema.index({ status: 1, _id: -1 });
schema.index({ movieId: 1, fingerprintVersion: 1, duration: 1 });
export const Short = model('Short', schema);

const job = new Schema({
  _id: { type: String, required: true }, movie: { type: Schema.Types.Mixed, required: true },
  source: { type: Schema.Types.Mixed, required: true },
  sourceRetainUntil: { type: Date, default: () => new Date(Date.now() + 86400000) },
  status: { type: String, default: 'pending', enum: ['pending', 'processing', 'retry', 'completed', 'duplicate', 'failed'] },
  attempts: { type: Number, default: 0 }, nextAttemptAt: { type: Date, default: Date.now },
  leaseUntil: { type: Date, default: new Date(0) }, token: { type: String, default: '' },
  reservedVideoKey: String, reservedThumbnailKey: String, shortId: String, error: String,
  sourceCleanupPending: { type: Boolean, default: false },
  sourceCleanupNextAt: { type: Date, default: new Date(0) }, sourceCleanupAttempts: { type: Number, default: 0 },
  sourceCleanupReviewedAt: { type: Date, default: null },
}, { timestamps: true, collection: 'shorts_jobs' });
job.index({ status: 1, nextAttemptAt: 1 });
job.index({ 'source.kind': 1, 'source.key': 1, status: 1 });
job.index({ sourceCleanupPending: 1, status: 1, sourceCleanupNextAt: 1 });
export const ShortsJob = model('ShortsJob', job);
const deletion = new Schema({
  _id: { type: String, required: true },
  attempts: { type: Number, default: 0 }, nextAttemptAt: { type: Date, default: new Date(0) },
}, { timestamps: true, collection: 'shorts_source_deletions' });
deletion.index({ nextAttemptAt: 1, createdAt: 1 });
export const ShortsSourceDeletion = model('ShortsSourceDeletion', deletion);
const lock = new Schema({ _id: String, token: String, until: Date });
export const ShortsLock = model('ShortsLock', lock);
