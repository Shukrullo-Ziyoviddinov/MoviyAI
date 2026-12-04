import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import type { Express } from 'express';
import { model, Schema } from 'mongoose';
import multer from 'multer';
import { env } from '../config/env.js';
import { readAdminSession } from '../services/adminAccess.service.js';
import { getR2Client } from '../services/r2.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { telegram, TelegramError } from './api.js';
import { BotSession } from './models.js';

const mb = 1_000_000;
const maxButtons = 100;
const leaseMs = 180_000;
const epoch = new Date(0);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * mb, files: 1, fields: 3, fieldSize: 256_000 },
}).single('media');

const buttonSchema = new Schema({
  text: { type: String, required: true },
  url: { type: String, required: true },
}, { _id: false });
const advertisementSchema = new Schema({
  _id: { type: String, required: true },
  text: { type: String, default: '' },
  buttons: [buttonSchema],
  status: { type: String, enum: ['uploading', 'queued', 'sending', 'completed', 'failed'], required: true },
  mediaType: { type: String, enum: ['photo', 'video'] },
  mimeType: String,
  mediaKey: String,
  telegramFileId: String,
  audienceCutoff: { type: Date, required: true },
  cursor: { type: String, default: '' },
  sent: { type: Number, default: 0 },
  failed: { type: Number, default: 0 },
  attempts: { type: Number, default: 0 },
  nextAttemptAt: { type: Date, default: epoch },
  lockUntil: { type: Date, default: epoch },
  lockToken: String,
  error: String,
}, { timestamps: true, collection: 'telegram_advertisements' });
advertisementSchema.index({ status: 1, createdAt: 1 });
advertisementSchema.index({ createdAt: -1 });
const Advertisement = model('TelegramAdvertisement', advertisementSchema);
type AdvertisementRecord = NonNullable<Awaited<ReturnType<typeof findAdvertisement>>>;

async function findAdvertisement(id: string) {
  return Advertisement.findById(id).lean();
}

function publicStatus(ad: AdvertisementRecord) {
  return { id: ad._id, status: ad.status, sent: ad.sent, failed: ad.failed, error: ad.error };
}

export function parseAdvertisementButtons(value: unknown) {
  if (!Array.isArray(value) || value.length > maxButtons) return null;
  const buttons: Array<{ text: string; url: string }> = [];
  for (const row of value) {
    if (typeof row?.text !== 'string' || typeof row?.url !== 'string') return null;
    const text = row.text.trim();
    const input = row.url.trim();
    if (!text || text.length > 64 || !input || input.length > 2048 || /[\s\\]/.test(input)) return null;
    try {
      const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(input) ? input : `https://${input}`);
      if (!['https:', 'http:'].includes(url.protocol) || !url.hostname.includes('.') || url.username || url.password || url.href.length > 2048) return null;
      buttons.push({ text, url: url.href });
    } catch { return null; }
  }
  return buttons;
}

function mediaFormat(file: Express.Multer.File) {
  const bytes = file.buffer;
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return { kind: 'photo', mime: 'image/jpeg', name: 'reklama.jpg', max: 10 * mb } as const;
  }
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return { kind: 'photo', mime: 'image/png', name: 'reklama.png', max: 10 * mb } as const;
  }
  if (bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp' &&
      (file.mimetype === 'video/mp4' || /\.mp4$/i.test(file.originalname))) {
    return { kind: 'video', mime: 'video/mp4', name: 'reklama.mp4', max: 50 * mb } as const;
  }
  return null;
}

export function attachBotAdvertisements(app: Express) {
  const path = '/api/admin/bot-advertisements';
  app.use(path, (req, res, next) => {
    const token = req.header('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
    res.set('Cache-Control', 'no-store');
    if (!token || !readAdminSession(token)) {
      res.status(401).json({ error: 'Admin hisobiga qayta kiring.' });
      return;
    }
    next();
  });
  app.get(path, asyncHandler(async (req, res) => {
    const id = req.query.id;
    const ad = typeof id === 'string'
      ? await findAdvertisement(id)
      : await Advertisement.findOne().sort({ createdAt: -1 }).lean();
    res.json({ advertisement: ad ? publicStatus(ad) : null });
  }));
  app.post(path, (req, res, next) => {
    upload(req, res, error => {
      if (!error) { next(); return; }
      const tooLarge = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE';
      res.status(tooLarge ? 413 : 400).json({ error: tooLarge ? 'Video hajmi 50 MB dan oshmasligi kerak.' : 'Fayl yuklanmadi. Qayta urinib ko‘ring.' });
    });
  }, asyncHandler(async (req, res) => {
    const { requestId, text: rawText, buttons: rawButtons } = req.body ?? {};
    if (!env.telegramBotToken) {
      res.status(503).json({ error: 'Telegram bot serverda sozlanmagan.' });
      return;
    }
    if (typeof requestId !== 'string' || !/^[a-f\d]{32}$/.test(requestId) || typeof rawText !== 'string' || typeof rawButtons !== 'string') {
      res.status(400).json({ error: 'Reklama ma’lumotlari to‘liq yuborilmadi.' });
      return;
    }
    const previous = await findAdvertisement(requestId);
    if (previous) { res.status(202).json({ advertisement: publicStatus(previous) }); return; }
    const text = rawText.trim();
    let buttons: ReturnType<typeof parseAdvertisementButtons> = null;
    try { buttons = parseAdvertisementButtons(JSON.parse(rawButtons)); } catch { /* Invalid JSON. */ }
    if (!buttons) {
      res.status(400).json({ error: 'Har bir tugma uchun nom va to‘g‘ri veb-havola kiriting. Eng ko‘pi bilan 100 ta tugma qo‘shish mumkin.' });
      return;
    }
    const media = req.file ? mediaFormat(req.file) : null;
    if (req.file && (!media || req.file.size > media.max)) {
      res.status(400).json({ error: '10 MB gacha JPG yoki PNG rasm, yoxud 50 MB gacha MP4 video yuklang.' });
      return;
    }
    const maxText = media ? 1024 : 4096;
    if ((!text && !media) || text.length > maxText) {
      res.status(400).json({ error: `Reklama matnini kiriting yoki fayl yuklang. Matn chegarasi ${maxText} belgi.` });
      return;
    }
    const mediaKey = media ? `telegram-ads/${requestId}/${media.name}` : undefined;
    let advertisement;
    try {
      advertisement = await Advertisement.create({
        _id: requestId, text, buttons, audienceCutoff: new Date(), status: media ? 'uploading' : 'queued',
        mediaType: media?.kind, mimeType: media?.mime, mediaKey,
      });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      const existing = await findAdvertisement(requestId);
      if (!existing) throw error;
      res.status(202).json({ advertisement: publicStatus(existing) });
      return;
    }
    if (media && mediaKey && req.file) {
      try {
        await getR2Client().send(new PutObjectCommand({
          Bucket: env.r2Bucket, Key: mediaKey, Body: req.file.buffer, ContentType: media.mime, CacheControl: 'private, no-store',
        }), { abortSignal: AbortSignal.timeout(45_000) });
      } catch {
        await Advertisement.updateOne({ _id: requestId, status: 'uploading' }, {
          $set: { status: 'failed', error: 'Reklama faylini saqlab bo‘lmadi.' },
        });
        const failed = await findAdvertisement(requestId);
        res.status(202).json({ advertisement: failed ? publicStatus(failed) : null });
        return;
      }
      const queued = await Advertisement.findOneAndUpdate(
        { _id: requestId, status: 'uploading' }, { $set: { status: 'queued' } }, { returnDocument: 'after' },
      ).lean();
      if (!queued) { res.status(409).json({ error: 'Fayl yuklash vaqti tugadi. Qayta urinib ko‘ring.' }); return; }
      advertisement = queued;
    }
    res.status(202).json({ advertisement: publicStatus(advertisement) });
    void drainAdvertisements();
  }));
}

type SentMedia = { photo?: Array<{ file_id: string }>; video?: { file_id: string } };

async function sendAdvertisement(ad: AdvertisementRecord, chatId: string, file?: Blob) {
  const markup = ad.buttons.length ? { inline_keyboard: ad.buttons.map(({ text, url }) => [{ text, url }]) } : undefined;
  const payload = { chat_id: Number(chatId), reply_markup: markup };
  if (!ad.mediaType) {
    await telegram('sendMessage', { ...payload, text: ad.text, link_preview_options: { is_disabled: true } });
    return;
  }
  const method = ad.mediaType === 'photo' ? 'sendPhoto' : 'sendVideo';
  if (ad.telegramFileId) {
    await telegram(method, { ...payload, [ad.mediaType]: ad.telegramFileId, caption: ad.text });
    return ad.telegramFileId;
  }
  if (!file) throw new Error('Advertisement media unavailable');
  const form = new FormData();
  form.append('chat_id', chatId);
  if (ad.text) form.append('caption', ad.text);
  if (markup) form.append('reply_markup', JSON.stringify(markup));
  form.append(ad.mediaType, file, ad.mediaKey?.split('/').at(-1));
  const sent = await telegram<SentMedia>(method, form, { timeoutMs: 90_000 });
  return sent.video?.file_id ?? sent.photo?.at(-1)?.file_id;
}

let running = false;
let timer: ReturnType<typeof setInterval> | undefined;

async function drainAdvertisements() {
  if (running || !env.telegramBotToken) return;
  running = true;
  try {
    const now = new Date();
    await Advertisement.updateMany({ status: 'uploading', createdAt: { $lt: new Date(now.getTime() - leaseMs) } }, {
      $set: { status: 'failed', error: 'Fayl yuklash yakunlanmadi.' },
    });
    // A single active broadcast across workers shares the bot's Telegram rate limit.
    const first = await Advertisement.findOne({ status: { $in: ['queued', 'sending'] } }).sort({ createdAt: 1, _id: 1 }).lean();
    if (first) await deliverBatch(first._id, now);
    const cleanup = await Advertisement.findOne({ status: { $in: ['completed', 'failed'] }, mediaKey: { $exists: true } }).sort({ updatedAt: 1 }).lean();
    if (cleanup?.mediaKey) {
      await getR2Client().send(new DeleteObjectCommand({ Bucket: env.r2Bucket, Key: cleanup.mediaKey }), { abortSignal: AbortSignal.timeout(15_000) });
      await Advertisement.updateOne({ _id: cleanup._id }, { $unset: { mediaKey: 1 } });
    }
  } catch {
    console.warn('[TELEGRAM_ADS] Broadcast work deferred');
  } finally { running = false; }
}

async function deliverBatch(id: string, now: Date) {
  const lockToken = randomUUID();
  const lease = () => new Date(Date.now() + leaseMs);
  const ad = await Advertisement.findOneAndUpdate({
    _id: id, status: { $in: ['queued', 'sending'] }, lockUntil: { $lte: now }, nextAttemptAt: { $lte: now },
  }, { $set: { status: 'sending', lockToken, lockUntil: lease() } }, { returnDocument: 'after' }).lean();
  if (!ad) return;
  const owned = { _id: id, lockToken };
  try {
    const recipients = await BotSession.find({
      _id: { $gt: ad.cursor, $regex: /^[1-9]\d{0,15}$/ }, createdAt: { $lte: ad.audienceCutoff },
    }).sort({ _id: 1 }).limit(25).select('_id').lean();
    if (!recipients.length && !ad.cursor) {
      await Advertisement.updateOne(owned, { $set: { status: 'failed', error: 'Reklama yuborish uchun botga yozgan foydalanuvchilar topilmadi.' } });
      return;
    }
    let file: Blob | undefined;
    if (recipients.length && ad.mediaKey && !ad.telegramFileId) {
      try {
        const object = await getR2Client().send(new GetObjectCommand({ Bucket: env.r2Bucket, Key: ad.mediaKey }), { abortSignal: AbortSignal.timeout(20_000) });
        const bytes = await object.Body?.transformToByteArray();
        if (!bytes?.length) throw new Error('Missing media');
        file = new Blob([Uint8Array.from(bytes)], { type: ad.mimeType ?? undefined });
      } catch {
        const attempts = ad.attempts + 1;
        await Advertisement.updateOne(owned, { $set: attempts >= 3
          ? { status: 'failed', error: 'Reklama faylini o‘qib bo‘lmadi.' }
          : { attempts, nextAttemptAt: new Date(Date.now() + 30_000) },
        });
        return;
      }
    }
    for (const recipient of recipients) {
      let stat: 'sent' | 'failed' = 'sent';
      try {
        ad.telegramFileId = await sendAdvertisement(ad, recipient._id, file) ?? ad.telegramFileId;
      } catch (error) {
        if (!(error instanceof TelegramError)) throw error;
        if (error.status === 401) {
          await Advertisement.updateOne(owned, { $set: { status: 'failed', error: 'Telegram bot avtorizatsiyadan o‘tmadi.' } });
          return;
        }
        if (error.status === 429 || (error.status >= 500 && ad.attempts < 2)) {
          await Advertisement.updateOne(owned, { $set: {
            attempts: ad.attempts + Number(error.status !== 429),
            nextAttemptAt: new Date(Date.now() + error.retryAfter * 1000),
          } });
          return;
        }
        stat = 'failed';
      }
      const saved = await Advertisement.updateOne(owned, {
        $inc: { [stat]: 1 },
        $set: { cursor: recipient._id, attempts: 0, nextAttemptAt: epoch, lockUntil: lease(),
          ...(ad.telegramFileId ? { telegramFileId: ad.telegramFileId } : {}) },
      });
      if (!saved.matchedCount) return;
      ad.attempts = 0;
      ad[stat]++;
      await delay(80);
    }
    if (recipients.length < 25) {
      const result = ad.sent > 0
        ? { status: 'completed' }
        : { status: 'failed', error: 'Reklama birorta foydalanuvchiga yetkazilmadi.' };
      await Advertisement.updateOne(owned, { $set: result });
    }
  } finally {
    await Advertisement.updateOne(owned, { $set: { lockUntil: epoch }, $unset: { lockToken: 1 } });
  }
}

export function startBotAdvertisementWorker() {
  if (timer || !env.telegramBotToken) return;
  timer = setInterval(() => void drainAdvertisements(), 4000);
  timer.unref();
  void drainAdvertisements();
}
