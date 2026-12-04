// @ts-check
import { randomUUID } from 'node:crypto';
import { Schema, model } from 'mongoose';
import { readAdminSession } from '../services/adminAccess.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { telegram } from './api.js';

const channelSchema = new Schema({
  url: { type: String, required: true },
  chatId: { type: String, required: true },
  title: { type: String, required: true },
}, { _id: false });
const SubscriptionSettings = model('TelegramSubscriptionSettings', new Schema({
  _id: { type: String, required: true },
  revision: { type: String, required: true },
  channels: [channelSchema],
}, { collection: 'telegram_subscription_settings' }));
const settingsId = 'required-channels';
export const subscriptionCallback = 'subscription:check';
const maxChannels = 10;
const checkButton = { text: '✅ Tekshirish', callback_data: subscriptionCallback };
const telegramTimeout = { timeoutMs: 5000 };

/** @param {unknown} value */
export function parseSubscriptionChannel(value) {
  if (!value || typeof value !== 'object' || !('url' in value) || typeof value.url !== 'string') return null;
  const url = value.url.trim();
  const match = /^(?:https:\/\/)?t\.me\/([a-z][a-z\d_]{3,31})\/?$/i.exec(url);
  if (match) {
    const username = match[1].toLowerCase();
    return { url: `https://t.me/${username}`, target: `@${username}` };
  }
  const invite = /^(?:https:\/\/)?t\.me\/(\+[\w-]+|joinchat\/[\w-]+)$/i.exec(url);
  if (!invite || !('chatId' in value) || typeof value.chatId !== 'string' || !/^-100\d{4,16}$/.test(value.chatId.trim())) return null;
  const target = Number(value.chatId.trim());
  const code = invite[1].replace(/^joinchat\//i, '+');
  return Number.isSafeInteger(target) ? { url: `https://t.me/${code}`, target } : null;
}

/** @param {{status: string, is_member?: boolean}} member */
export function isSubscribed(member) {
  return ['creator', 'administrator', 'member'].includes(member.status) ||
    (member.status === 'restricted' && member.is_member === true);
}

/** @param {number} userId */
export async function subscriptionNotice(userId, verify = false) {
  const channels = (await SubscriptionSettings.findById(settingsId).lean())?.channels ?? [];
  const checks = await Promise.allSettled(channels.map(async channel => {
    const member = /** @type {{status: string, is_member?: boolean}} */ (
      await telegram('getChatMember', { chat_id: Number(channel.chatId), user_id: userId }, telegramTimeout)
    );
    return isSubscribed(member);
  }));
  const missing = channels.filter((_, index) => {
    const check = checks[index];
    return check.status === 'fulfilled' && !check.value;
  });
  const unavailable = checks.some(check => check.status === 'rejected');
  const buttons = [...missing.map(channel => [{ text: `📢 ${channel.title}`, url: channel.url }]), [checkButton]];
  if (unavailable) {
    return { rich: false, text: 'Obunani to‘liq tekshirib bo‘lmadi. Birozdan keyin «Tekshirish» tugmasini bosing.', buttons };
  }
  if (missing.length) {
    return {
      rich: false,
      text: 'Moviy AI’dan to‘liq foydalanish uchun quyidagi Telegram kanallariga obuna bo‘ling. So‘ng «Tekshirish» tugmasini bosing.',
      buttons,
    };
  }
  if (verify) {
    return {
      rich: false,
      text: '✅ Obuna tasdiqlandi! Endi izlayotgan kino yoki serial nomini, undan rasm yoki video parchani, yoxud Instagram, TikTok yoki YouTube havolasini yuboring.',
      buttons: [],
    };
  }
  return null;
}

/** @param {import('express').Express} app */
export function attachSubscriptionAdmin(app) {
  const path = '/api/admin/bot-subscriptions';
  app.use(path, (req, res, next) => {
    const token = req.header('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
    res.set('Cache-Control', 'no-store');
    if (!token || !readAdminSession(token)) {
      res.status(401).json({ error: 'Admin hisobiga qayta kiring.' });
      return;
    }
    next();
  });
  app.get(path, asyncHandler(async (_req, res) => {
    const settings = await SubscriptionSettings.findById(settingsId).lean();
    res.json({ channels: settings?.channels ?? [], revision: settings?.revision ?? '' });
  }));
  app.put(path, asyncHandler(async (req, res) => {
    const { channels, revision } = req.body ?? {};
    if (!Array.isArray(channels) || channels.length > maxChannels || typeof revision !== 'string') {
      res.status(400).json({ error: 'Ko‘pi bilan 10 ta kanal saqlash mumkin.' });
      return;
    }
    const parsed = channels.map(parseSubscriptionChannel).filter(channel => channel !== null);
    if (parsed.length !== channels.length) {
      res.status(400).json({ error: 'Telegram kanal havolasini kiriting. Yopiq kanal uchun taklif havolasi va kanal ID raqami kerak.' });
      return;
    }
    if (new Set(parsed.map(channel => channel.url)).size !== parsed.length) {
      res.status(400).json({ error: 'Har bir kanal havolasini bir marta kiriting.' });
      return;
    }
    const settings = await SubscriptionSettings.findById(settingsId).lean();
    const conflict = () => res.status(409).json({ error: 'Ro‘yxat boshqa oynada o‘zgargan. Modalni qayta oching.' });
    if ((settings?.revision ?? '') !== revision) { conflict(); return; }
    const configured = parsed.map(channel => ({
      ...channel,
      existing: settings?.channels.find(saved =>
        saved.url === channel.url && (typeof channel.target === 'string' || saved.chatId === String(channel.target))),
    }));
    const nextChannels = [];
    try {
      const bot = configured.some(channel => !channel.existing)
        ? /** @type {{id: number}} */ (await telegram('getMe', {}, telegramTimeout))
        : null;
      const verified = await Promise.all(configured.map(async channel => {
        if (channel.existing) return { channel: channel.existing };
        const chat = /** @type {{id: number, type: string, title: string}} */ (
          await telegram('getChat', { chat_id: channel.target }, telegramTimeout)
        );
        if (chat.type !== 'channel') {
          return { error: `${channel.url} Telegram kanali bo‘lishi kerak.` };
        }
        const member = /** @type {{status: string}} */ (
          await telegram('getChatMember', { chat_id: chat.id, user_id: bot?.id }, telegramTimeout)
        );
        if (!['creator', 'administrator'].includes(member.status)) {
          return { error: `Botni «${chat.title}» kanaliga administrator qilib qo‘shing.` };
        }
        return { channel: { url: channel.url, chatId: String(chat.id), title: chat.title } };
      }));
      for (const result of verified) {
        if (!result.channel) {
          res.status(400).json({ error: result.error });
          return;
        }
        nextChannels.push(result.channel);
      }
    } catch {
      res.status(422).json({ error: 'Kanalni tekshirib bo‘lmadi. Havola, kanal ID raqami va botning administrator huquqini tekshiring.' });
      return;
    }
    if (new Set(nextChannels.map(channel => channel.chatId)).size !== nextChannels.length) {
      res.status(400).json({ error: 'Har bir kanalni bir marta kiriting.' });
      return;
    }
    const nextRevision = randomUUID();
    try {
      const saved = await SubscriptionSettings.updateOne(
        settings ? { _id: settingsId, revision } : { _id: settingsId, revision: { $exists: false } },
        { $set: { channels: nextChannels, revision: nextRevision } },
        { upsert: !settings },
      );
      if (!saved.matchedCount && !saved.upsertedCount) { conflict(); return; }
    } catch (error) {
      if ((/** @type {{code?: number}} */ (error)).code !== 11000) throw error;
      conflict();
      return;
    }
    res.json({ channels: nextChannels, revision: nextRevision });
  }));
}
