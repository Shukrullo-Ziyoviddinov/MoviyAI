import { createWriteStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import axios from 'axios';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getR2Client } from '../services/r2.service.js';
import { env } from '../config/env.js';
import { BotUpdate } from '../bot/models.js';
import { telegram } from '../bot/api.js';
import { createVideoWorkspace } from '../ai/video-import/services/video-workspace.service.js';
import { videoProcessor } from '../ai/video-import/services/video-processor.service.js';
import { videoDownloader } from '../ai/video-import/services/video-downloader.service.js';
import { runVideoProcess } from '../ai/video-import/services/video-process.service.js';
import { videoTools } from '../ai/video-import/config/video-tools.config.js';
import type { DownloadedVideo } from '../ai/video-import/types/video-download.types.js';
import type { ShortsSource } from './shorts-source.js';
import { frameHash, type FramePrint } from './shorts-fingerprint.js';

export async function withShortVideo<T>(source: ShortsSource, signal: AbortSignal, use: (video: Pick<DownloadedVideo, 'filePath' | 'sha256' | 'metadata'>, directory: string) => Promise<T>) {
  if (source.kind === 'youtube') return videoDownloader.withVideo(source.url, video => use(video, join(video.filePath, '..')), { signal });
  const workspace = await createVideoWorkspace();
  try {
    let body;
    if (source.kind === 'r2') {
      const object = await getR2Client().send(new GetObjectCommand({ Bucket: env.r2Bucket, Key: source.key }), { abortSignal: signal });
      body = object.Body;
    } else {
      const update = await BotUpdate.findById(source.updateId).lean();
      if (!update?.media?.fileId) throw Error('SHORTS_TELEGRAM_MISSING');
      const file = await telegram<{ file_path?: string }>('getFile', { file_id: update.media.fileId });
      if (!file.file_path || !/^[\w/.-]+$/.test(file.file_path) || file.file_path.includes('..')) throw Error('SHORTS_TELEGRAM_MISSING');
      const response = await axios.get(`https://api.telegram.org/file/bot${env.telegramBotToken}/${file.file_path}`, { responseType: 'stream', maxRedirects: 0, timeout: 120000, signal });
      body = response.data;
    }
    if (!body) throw Error('SHORTS_MEDIA_MISSING');
    let bytes = 0;
    const limit = new Transform({ transform(chunk, _encoding, callback) { bytes += chunk.length; callback(bytes > 80 * 1024 * 1024 ? Error('SHORTS_SIZE_LIMIT') : null, chunk); } });
    const path = join(workspace.directory, 'source.mp4');
    await pipeline(body as NodeJS.ReadableStream, limit, createWriteStream(path, { flags: 'wx' }), { signal });
    const video = await videoProcessor.prepare(path, workspace.directory, signal);
    return await use(video, workspace.directory);
  } finally { await workspace.cleanup(); }
}

export async function fingerprintVideo(file: string, directory: string, duration: number, signal: AbortSignal) {
  const rate = duration < 6 ? 3 / duration : 0.5;
  const path = join(directory, 'frames.gray'), poster = join(directory, 'poster.jpg');
  await runVideoProcess(videoTools().ffmpeg, ['-nostdin', '-hide_banner', '-loglevel', 'error', '-threads', '1', '-protocol_whitelist', 'file', '-i', file,
    '-an', '-vf', `fps=${rate},scale=9:8,format=gray`, '-filter_threads', '1', '-frames:v', '96', '-f', 'rawvideo', '-y', path], { cwd: directory, signal, timeoutMs: 60000 });
  const bytes = await readFile(path);
  if (bytes.length > 96 * 72 || bytes.length % 72) throw Error('SHORTS_FRAMES_INVALID');
  const frames: FramePrint[] = [];
  for (let i = 0; i < bytes.length / 72; i++) { const hash = frameHash(bytes.subarray(i * 72, (i + 1) * 72)); if (hash) frames.push({ time: i / rate, hash }); }
  await runVideoProcess(videoTools().ffmpeg, ['-nostdin', '-hide_banner', '-loglevel', 'error', '-threads', '1', '-protocol_whitelist', 'file', '-ss', String(Math.min(1, duration / 2)), '-i', file,
    '-frames:v', '1', '-vf', 'scale=360:640:force_original_aspect_ratio=decrease', '-filter_threads', '1', '-q:v', '3', '-y', poster], { cwd: directory, signal, timeoutMs: 20000 });
  return { frames, poster, posterSize: (await stat(poster)).size };
}
