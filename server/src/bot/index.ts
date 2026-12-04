import type { Express } from 'express';
import { env } from '../config/env.js';
import { requireAuth, type AuthRequest } from '../middleware/requireAuth.js';
import { telegram } from './api.js';
import { validWebhook, webhookSecret, validAvatarSignature } from './security.js';
import { acceptUpdate, startBotWorker } from './worker.js';
import { relayMedia } from './media.js';
import { claimResult } from './results.js';
import { telegramAvatar } from './avatar.js';
import { miniAppUsername } from './mini-app.js';
import { handleResultInlineQuery, readSharedResult } from './shared-results.js';

const webhookPath = '/api/telegram/webhook';
let connecting = false;
let reconnect: ReturnType<typeof setTimeout> | undefined;
export function attachTelegramBot(app: Express) {
  app.get('/api/telegram/shared-result/:token', async (req,res) => {
    res.set('Cache-Control','no-store').set('X-Robots-Tag','noindex, nofollow');
    try {
      const result=await readSharedResult(String(req.params.token));
      if(!result){res.status(404).json({ok:false,error:'Ulashilgan natija topilmadi yoki muddati tugagan.'});return;}
      res.json({ok:true,result});
    }catch{res.status(503).json({ok:false,error:'Natijani yuklab bo‘lmadi. Qayta urinib ko‘ring.'});}
  });
  app.get('/api/telegram/mini-app', async (_req, res) => {
    try { res.set('Cache-Control', 'public, max-age=300').json({ username: await miniAppUsername() }); }
    catch { res.status(503).json({ error: 'Bot metadata unavailable' }); }
  });
  app.get('/api/telegram/avatar/:id', async (req, res) => {
    if (!validAvatarSignature(String(req.params.id), String(req.query.v ?? ''), String(req.query.signature ?? ''))) { res.sendStatus(403); return; }
    try {
      const avatar = await telegramAvatar.read(String(req.params.id));
      if (!avatar) { res.sendStatus(404); return; }
      res.set('Content-Type', avatar.mimeType).set('Cross-Origin-Resource-Policy', 'cross-origin')
        .set('Cache-Control', 'private, max-age=300').send(avatar.bytes);
    } catch { res.sendStatus(502); }
  });
  app.post(webhookPath, async (req, res) => {
    if (!validWebhook(req.header('X-Telegram-Bot-Api-Secret-Token') ?? '')) { res.sendStatus(403); return; }
    try { if(!await handleResultInlineQuery(req.body))await acceptUpdate(req.body); res.sendStatus(200); }
    catch { res.sendStatus(503); }
  });
  app.get('/api/telegram/media/:id', (req, res) => { void relayMedia(req, res).catch(() => { if (!res.headersSent) res.sendStatus(502); else res.destroy(); }); });
  app.post('/api/telegram/result', requireAuth, async (req, res) => {
    try {
      if (typeof req.body?.token !== 'string' || typeof req.body?.initData !== 'string') { res.sendStatus(400); return; }
      const conversationId = await claimResult((req as AuthRequest).userId, req.body.token, req.body.initData);
      res.json({ ok: true, conversationId });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      res.status(message === 'RESULT_FORBIDDEN' ? 403 : message === 'RESULT_NOT_FOUND' ? 404 : 503).json({ ok: false, error: 'Natijani ochib bo‘lmadi. Telegram botdagi tugma orqali qayta oching.' });
    }
  });
}
export async function connectTelegramBot() {
  if (!env.telegramBotToken) { console.log('Telegram bot skipped: TELEGRAM_BOT_TOKEN is not set'); return; }
  if (connecting) return;
  connecting = true;
  if (reconnect) clearTimeout(reconnect);
  startBotWorker();
  try {
    await telegram('setWebhook', { url: `${env.publicUrl}${webhookPath}`, secret_token: webhookSecret(), allowed_updates: ['message','inline_query','callback_query'] });
    console.log('Telegram bot connected');
    try {
      await telegram('setMySettings',{supports_inline_queries:true,inline_query_placeholder:'Moviy AI natijasini do‘stlarga yuborish'});
    } catch {
      // Optional sharing configuration must never block ordinary bot messages/AI.
      console.warn('[TELEGRAM_SHARE]',{event:'inline-settings-pending'});
      reconnect=setTimeout(()=>{void connectTelegramBot();},60000);
      reconnect.unref();
    }
  } catch {
    console.error('Telegram webhook registration failed; retry scheduled');
    reconnect = setTimeout(() => { void connectTelegramBot(); }, 60000);
    reconnect.unref();
  } finally { connecting = false; }
}
