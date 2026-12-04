import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

function load(deps) {
  const source = readFileSync(new URL('../dist/bot/advertisements.js', import.meta.url), 'utf8')
    .replace(/^import .*;$/gm, '').replace(/^export /gm, '');
  const mocks = {
    Schema: class { index() {} },
    model: () => ({}),
    multer: Object.assign(() => ({ single() {} }), { memoryStorage() {} }),
    randomUUID,
    ...deps,
  };
  return new Function(...Object.keys(mocks), `${source}\nreturn { parseAdvertisementButtons, sendAdvertisement, deliverBatch };`)(...Object.values(mocks));
}

test('advertisement inline buttons preserve their labels and order and allow only web links', () => {
  const { parseAdvertisementButtons } = load({});
  assert.deepEqual(parseAdvertisementButtons([
    { text: '  Batafsil  ', url: 't.me/MoviyAI' },
    { text: 'Sayt', url: 'https://example.com/kino?a=1' },
  ]), [
    { text: 'Batafsil', url: 'https://t.me/MoviyAI' },
    { text: 'Sayt', url: 'https://example.com/kino?a=1' },
  ]);
  assert.deepEqual(parseAdvertisementButtons([]), []);
  for (const url of ['javascript:alert(1)', 'https://a.com@b.com', 'file:///etc/hosts', 'https://']) {
    assert.equal(parseAdvertisementButtons([{ text: 'Sayt', url }]), null);
  }
  assert.equal(parseAdvertisementButtons(Array.from({ length: 101 }, () => ({ text: 'Sayt', url: 'https://example.com' }))), null);
});

test('advertisements send text and media with captions and inline keyboards', async () => {
  const calls = [];
  const { sendAdvertisement } = load({
    telegram: async (method, body) => {
      calls.push({ method, body });
      return { video: { file_id: 'saved-file' } };
    },
  });
  const ad = { text: 'Yangi kino', buttons: [{ text: 'Ko‘rish', url: 'https://example.com/' }] };
  await sendAdvertisement(ad, '123');
  assert.equal(calls[0].method, 'sendMessage');
  assert.deepEqual(calls[0].body.reply_markup.inline_keyboard, [[ad.buttons[0]]]);
  assert.equal(calls[0].body.text, ad.text);

  const fileId = await sendAdvertisement({ ...ad, mediaType: 'video', mediaKey: 'telegram-ads/id/reklama.mp4' }, '123', new Blob(['mock-video']));
  assert.equal(fileId, 'saved-file');
  assert.equal(calls[1].method, 'sendVideo');
  assert.equal(calls[1].body.get('video').name, 'reklama.mp4');
  assert.equal(calls[1].body.get('caption'), ad.text);
  assert.deepEqual(JSON.parse(calls[1].body.get('reply_markup')).inline_keyboard, [[ad.buttons[0]]]);

  await sendAdvertisement({ ...ad, mediaType: 'photo', telegramFileId: 'saved-photo' }, '321');
  assert.equal(calls[2].method, 'sendPhoto');
  assert.equal(calls[2].body.photo, 'saved-photo');
  assert.equal(calls[2].body.chat_id, 321);
});

test('worker resumes from the last delivered user after rate limiting and skips blocked chats', async () => {
  class TelegramError extends Error {
    constructor(status, retryAfter) { super(); this.status = status; this.retryAfter = retryAfter; }
  }
  const job = { _id: 'job', text: 'Salom', buttons: [], attempts: 0, cursor: '', sent: 0, failed: 0, audienceCutoff: new Date() };
  const ids = ['100', '200', '300'];
  const reached = [];
  let rateLimited = false;
  const { deliverBatch } = load({
    model: () => ({
      findOneAndUpdate: () => ({ lean: async () => ({ ...job }) }),
      updateOne: async (_filter, update) => {
        for (const [key, value] of Object.entries(update.$inc ?? {})) job[key] += value;
        Object.assign(job, update.$set);
        return { matchedCount: 1 };
      },
    }),
    BotSession: {
      find: filter => ({
        sort: () => ({ limit: () => ({ select: () => ({
          lean: async () => ids.filter(id => id > filter._id.$gt).map(_id => ({ _id })),
        }) }) }),
      }),
    },
    delay: async () => {},
    TelegramError,
    telegram: async (_method, { chat_id }) => {
      reached.push(chat_id);
      if (chat_id === 200 && !rateLimited) {
        rateLimited = true;
        throw new TelegramError(429, 20);
      }
      if (chat_id === 300) throw new TelegramError(403);
    },
  });
  const now = new Date();
  await deliverBatch(job._id, now);
  assert.equal(job.cursor, '100');
  assert.ok(job.nextAttemptAt.getTime() >= now.getTime() + 20000);
  await deliverBatch(job._id, job.nextAttemptAt);
  assert.deepEqual(reached, [100, 200, 200, 300]);
  assert.equal(job.sent, 2);
  assert.equal(job.failed, 1);
  assert.equal(job.status, 'completed');
});

test('an empty audience is reported as unsent without reading media or contacting Telegram', async () => {
  const job = { _id: 'job', cursor: '', mediaKey: 'advertisement.mp4' };
  const { deliverBatch } = load({
    model: () => ({
      findOneAndUpdate: () => ({ lean: async () => ({ ...job }) }),
      updateOne: async (_filter, update) => { Object.assign(job, update.$set); },
    }),
    BotSession: {
      find: () => ({ sort: () => ({ limit: () => ({ select: () => ({ lean: async () => [] }) }) }) }),
    },
  });
  await deliverBatch(job._id, new Date());
  assert.equal(job.status, 'failed');
  assert.match(job.error, /foydalanuvchilar topilmadi/);
});
