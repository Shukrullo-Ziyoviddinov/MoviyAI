import { Short } from './shorts.model.js';
export type ReservedShort = { reservedVideoKey?: string | null; reservedThumbnailKey?: string | null };
const read = (videoKey: string, thumbnailKey: string) => Short.findOne({ status: { $in: ['ready', 'deleted'] }, videoKey, thumbnailKey }).select('_id movieId status').lean();
/** A published independent pair is proof the original media is no longer needed. */
export async function findPublishedReservation(input: ReservedShort, lookup = read) {
  const video = input.reservedVideoKey, poster = input.reservedThumbnailKey;
  if (!video || !/^shorts\/[a-f0-9]{64}\/video\.(mp4|webm)$/.test(video)
    || poster !== video.replace(/video\.(mp4|webm)$/, 'poster.jpg')) return null;
  return lookup(video, poster);
}
