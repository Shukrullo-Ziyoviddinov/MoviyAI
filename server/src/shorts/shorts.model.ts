import { Schema, model } from 'mongoose';
const schema = new Schema({
  _id: { type: String, required: true },
  movieId: { type: Number, required: true },
  likeCount: { type: Number, default: 0, min: 0 },
  title: { type: String, required: true }, description: { type: String, default: '' },
  videoKey: { type: String, required: true }, thumbnailKey: { type: String, default: '' },
  manual: { type: Boolean, default: false }, manualPoster: { type: String, default: '' },
  fileHash: { type: String, required: true, unique: true },
  assetHash: { type: String, default: null },
  duration: { type: Number, required: true }, width: Number, height: Number,
  fingerprintVersion: { type: Number, default: 1 },
  frames: [{ _id: false, time: Number, hash: String }],
  status: { type: String, enum: ['ready', 'review', 'deleted'], default: 'ready' },
  correctionToken: { type: String, default: '' },
  recognitionRejected: { type: Boolean, default: false },
  deletedAt: { type: Date, default: null },
  cleanupPending: { type: Boolean, default: false }, cleanupAttempts: { type: Number, default: 0 },
  cleanupNextAt: { type: Date, default: new Date(0) },
}, { timestamps: true, collection: 'shorts' });
schema.index({ status: 1, _id: -1 });
schema.index({status:1,createdAt:-1,_id:-1});
schema.index({ movieId: 1, fingerprintVersion: 1, duration: 1 });
schema.index({ cleanupPending: 1, cleanupNextAt: 1 });
export const Short = model('Short', schema);

const job = new Schema({
  correctionRevision: { type: String, default: '' },
  correctionState: { type: String, enum: ['', 'analyzing', 'verified', 'remove', 'settled', 'removed'], default: '' },
  correctionHold: { type: Boolean, default: false },
  correctionExpiresAt: { type: Date, default: new Date(0) },
  correctionNextAt: { type: Date, default: new Date(0) },
  correctionMovie: { type: Schema.Types.Mixed, default: null },
  correctionSource: { type: Schema.Types.Mixed, default: null },
  processingHash: { type: String, default: '' },
  publicationFence: { type: Number, default: 0 },
  _id: { type: String, required: true }, movie: { type: Schema.Types.Mixed, required: true },
  source: { type: Schema.Types.Mixed, required: true },
  sourceRetainUntil: { type: Date, default: () => new Date(Date.now() + 86400000) },
  status: { type: String, default: 'pending', enum: ['uploading', 'pending', 'processing', 'retry', 'completed', 'duplicate', 'failed'] },
  manual: { type: Boolean, default: false }, manualMovieId: Number,
  manualDirect: { type: Boolean, default: false }, manualDuration: { type: Number, default: 0 },
  presentation: { title: String, description: String },
  uploadSize: Number, uploadType: String, uploadExpiresAt: Date,
  uploadCleaned: { type: Boolean, default: false },
  uploadCleanupNextAt: { type: Date, default: new Date(0) }, uploadCleanupAttempts: { type: Number, default: 0 },
  attempts: { type: Number, default: 0 }, nextAttemptAt: { type: Date, default: Date.now },
  leaseUntil: { type: Date, default: new Date(0) }, token: { type: String, default: '' },
  reservedVideoKey: String, reservedThumbnailKey: String, shortId: String, error: String,
  sourceCleanupPending: { type: Boolean, default: false },
  sourceCleanupNextAt: { type: Date, default: new Date(0) }, sourceCleanupAttempts: { type: Number, default: 0 },
  sourceCleanupReviewedAt: { type: Date, default: null },
}, { timestamps: true, collection: 'shorts_jobs' });
job.index({ status: 1, nextAttemptAt: 1 });
job.index({ correctionState: 1, correctionExpiresAt: 1 });
job.index({ 'source.kind': 1, 'source.key': 1, status: 1 });
job.index({ sourceCleanupPending: 1, status: 1, sourceCleanupNextAt: 1 });
job.index({ manual: 1, uploadCleaned: 1, status: 1, uploadCleanupNextAt: 1, uploadExpiresAt: 1 });
export const ShortsJob = model('ShortsJob', job);
const deletion = new Schema({
  _id: { type: String, required: true },
  attempts: { type: Number, default: 0 }, nextAttemptAt: { type: Date, default: new Date(0) },
}, { timestamps: true, collection: 'shorts_source_deletions' });
deletion.index({ nextAttemptAt: 1, createdAt: 1 });
export const ShortsSourceDeletion = model('ShortsSourceDeletion', deletion);
const lock = new Schema({ _id: String, token: String, until: Date });
export const ShortsLock = model('ShortsLock', lock);
