import mongoose, { type ClientSession } from 'mongoose';
import { z } from 'zod';
import { Short } from './shorts.model.js';
import { ShortLike } from './shorts-likes.model.js';
const idSchema = z.string().regex(/^[a-f0-9]{24}$/);
const inputSchema = z.object({ liked: z.boolean() }).strict();
const fail = (message: string, status: number) => Object.assign(new Error(message), { status });
let initialization: Promise<unknown> | undefined;
const defaults = {
  async transaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
    initialization ??= Promise.all([Short.init(), ShortLike.init()]).catch(error => { initialization = undefined; throw error; });
    await initialization;
    return mongoose.connection.transaction(work, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, maxCommitTimeMS: 10000 });
  },
  short: (id: string, session?: ClientSession) => Short.findOne({ _id: id, status: 'ready' }, { likeCount: 1 }, { session }).lean(),
  liked: (shortId: string, userId: string, session?: ClientSession) => ShortLike.exists({ shortId, userId }).session(session ?? null),
  insert: (shortId: string, userId: string, session: ClientSession) => ShortLike.create([{ shortId, userId }], { session }),
  remove: (shortId: string, userId: string, session: ClientSession) => ShortLike.deleteOne({ shortId, userId }, { session }),
  increment: (id: string, delta: number, session: ClientSession) => Short.findOneAndUpdate({ _id: id, status: 'ready' }, { $inc: { likeCount: delta } }, { session, returnDocument: 'after' }).select('likeCount').lean(),
};
export function createShortLikesService(deps = defaults) {
  function id(raw: unknown) { const parsed = idSchema.safeParse(raw); if (!parsed.success) throw fail('Invalid Shorts ID', 400); return parsed.data; }
  return {
    async read(rawId: unknown, userId?: string) {
      const shortId = id(rawId), row = await deps.short(shortId);
      if (!row) throw fail('Shorts not found', 404);
      return { shortId, likeCount: row.likeCount ?? 0, liked: userId ? Boolean(await deps.liked(shortId, userId)) : false };
    },
    async set(rawId: unknown, userId: string, raw: unknown) {
      const shortId = id(rawId), parsed = inputSchema.safeParse(raw);
      if (!userId) throw fail('Login required', 401);
      if (!parsed.success) throw fail('Invalid like request', 400);
      for (let attempt = 0; ; attempt++) {
        try {
          return await deps.transaction(async session => {
            const row = await deps.short(shortId, session);
            if (!row) throw fail('Shorts not found', 404);
            const liked = Boolean(await deps.liked(shortId, userId, session));
            if (liked === parsed.data.liked) return { shortId, liked, likeCount: row.likeCount ?? 0 };
            if (parsed.data.liked) await deps.insert(shortId, userId, session);
            else await deps.remove(shortId, userId, session);
            const updated = await deps.increment(shortId, parsed.data.liked ? 1 : (row.likeCount ?? 0) > 0 ? -1 : 0, session);
            if (!updated) throw fail('Shorts not found', 404);
            return { shortId, liked: parsed.data.liked, likeCount: updated.likeCount ?? 0 };
          });
        } catch (error) { if ((error as { code?: number }).code !== 11000 || attempt >= 2) throw error; }
      }
    },
  };
}
export const shortLikesService = createShortLikesService();
