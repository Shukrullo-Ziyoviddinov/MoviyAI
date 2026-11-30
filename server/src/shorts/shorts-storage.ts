import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getR2Client } from '../services/r2.service.js';
import { env } from '../config/env.js';
export async function signShort(key: string) {
  if (!/^shorts\/[a-f0-9]{64}\/(video\.(mp4|webm|mov)|poster\.jpg)$/.test(key)) throw Error('SHORTS_KEY');
  return getSignedUrl(getR2Client(), new GetObjectCommand({ Bucket: env.r2Bucket, Key: key }), { expiresIn: 3600 });
}
export async function uploadShort(key: string, path: string, size: number, type: string, signal: AbortSignal) {
  await signShort(key); // Enforce the independent Shorts prefix.
  const checksum = createHash('sha256');
  for await (const chunk of createReadStream(path, { signal })) checksum.update(chunk);
  const body = createReadStream(path, { signal });
  body.on('error', () => {});
  try { await getR2Client().send(new PutObjectCommand({ Bucket: env.r2Bucket, Key: key, Body: body, ContentLength: size, ContentType: type, ChecksumSHA256: checksum.digest('base64'), CacheControl: 'private, max-age=3600' }), { abortSignal: signal }); }
  finally { body.destroy(); }
}
export async function removeShort(key: string, signal: AbortSignal) {
  await signShort(key);
  await getR2Client().send(new DeleteObjectCommand({ Bucket: env.r2Bucket, Key: key }), { abortSignal: signal });
}
