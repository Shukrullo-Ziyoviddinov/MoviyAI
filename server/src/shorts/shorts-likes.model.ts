import { Schema, model } from 'mongoose';
const schema = new Schema({
  shortId: { type: String, required: true },
  userId: { type: String, required: true },
}, { timestamps: true, collection: 'shorts_likes' });
schema.index({ shortId: 1, userId: 1 }, { unique: true });
export const ShortLike = model('ShortLike', schema);
