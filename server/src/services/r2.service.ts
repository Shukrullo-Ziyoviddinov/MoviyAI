import {operationSignal} from '../ai/utils/chat-operation.js';
import { deferShortsSourceDeletion } from '../shorts/shorts-source-retention.js';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env.js';
import { videoRangeReader } from '../ai/utils/video-range-reader.js';

const SAFE_NAME = /^[a-zA-Z0-9._-]+$/;
export const IMAGE_FOLDERS = ['movieimg', 'actorimg', 'banner', 'adminimg'] as const;
export type ImageFolder = (typeof IMAGE_FOLDERS)[number];

function requireR2(name: string, value: string) {
  if (!value) throw new Error(`Missing env: ${name}`);
  return value;
}

let client: S3Client | null = null;

function r2() {
  if (!client) {
    client = new S3Client({
      region: 'auto',
      endpoint: requireR2('R2_ENDPOINT', env.r2Endpoint),
      credentials: {
        accessKeyId: requireR2('R2_ACCESS_KEY_ID', env.r2AccessKeyId),
        secretAccessKey: requireR2('R2_SECRET_ACCESS_KEY', env.r2SecretAccessKey),
      },
    });
  }
  return client;
}

// Shared lazy client; import workers use the same credentials and bucket setup.
export function getR2Client() { return r2(); }

export function isImageFolder(value: string): value is ImageFolder {
  return (IMAGE_FOLDERS as readonly string[]).includes(value);
}

export function imageObjectKey(folder: string, fileName: string) {
  if (!isImageFolder(folder)) return null;
  const file = fileName.split(/[/\\]/).pop() ?? '';
  if (!file || !SAFE_NAME.test(file)) return null;
  return `${folder}/${file}`;
}

export async function putImage(
  folder: string,
  fileName: string,
  body: Buffer,
  contentType: string,
  signal?: AbortSignal
) {
  const key = imageObjectKey(folder, fileName);
  if (!key || !isImageFolder(folder)) throw new Error('INVALID_FILENAME');
  await r2().send(
    new PutObjectCommand({
      Bucket: requireR2('R2_BUCKET', env.r2Bucket),
      Key: key,
      Body: body,
      ContentType: contentType,
    }), { abortSignal: signal ? AbortSignal.any([signal, operationSignal(20000)]) : operationSignal(20000) }
  );
  const name = key.slice(folder.length + 1);
  return { key, folder, fileName: name, path: `/img/${name}` };
}

export async function getImage(folder: string, fileName: string) {
  const key = imageObjectKey(folder, fileName);
  if (!key) return null;
  try {
    const obj = await r2().send(
      new GetObjectCommand({
        Bucket: requireR2('R2_BUCKET', env.r2Bucket),
        Key: key,
      })
    );
    if (!obj.Body) return null;
    const bytes = await obj.Body.transformToByteArray();
    return {
      body: Buffer.from(bytes),
      contentType: obj.ContentType || 'application/octet-stream',
    };
  } catch (err) {
    const named = err as { name?: string; $metadata?: { httpStatusCode?: number } };
    if (
      named.$metadata?.httpStatusCode === 404 ||
      named.name === 'NoSuchKey' ||
      named.name === 'NotFound'
    ) {
      return null;
    }
    throw err;
  }
}

export async function deleteImageKey(key: string) {
  await r2().send(
    new DeleteObjectCommand({
      Bucket: requireR2('R2_BUCKET', env.r2Bucket),
      Key: key,
    }), { abortSignal: operationSignal(20000) }
  );
}

// Chat objects are intentionally excluded from the public IMAGE_FOLDERS routes.
export function chatImageKey(conversationId: string, requestId: string, index: number, hash: string) {
  if (!/^[a-zA-Z0-9-]+$/.test(conversationId) || !/^[a-zA-Z0-9-]+$/.test(requestId) ||
      !Number.isInteger(index) || index < 0 || index > 2 || !/^[a-f0-9]{64}$/.test(hash)) throw new Error('INVALID_CHAT_IMAGE_KEY');
  return `chatimg/${conversationId}/${requestId}/${index}-${hash}`;
}
function validateChatKey(key: string) {
  if (!/^(chatimg|chatvideo)\/[a-zA-Z0-9-]+\/[a-zA-Z0-9-]+\/[0-2]-[a-f0-9]{64}$/.test(key)) throw new Error('INVALID_CHAT_IMAGE_KEY');
}
export async function putChatImage(key: string, body: Buffer, contentType: string) {
  validateChatKey(key);
  await r2().send(new PutObjectCommand({ Bucket: requireR2('R2_BUCKET', env.r2Bucket), Key: key,
    Body: body, ContentType: contentType, CacheControl: 'private, no-store' }), { abortSignal: operationSignal(20000) });
}
export async function getChatImage(key: string) {
  validateChatKey(key);
  try {
    const object = await r2().send(new GetObjectCommand({ Bucket: requireR2('R2_BUCKET', env.r2Bucket), Key: key }), { abortSignal: operationSignal(20000) });
    return object.Body ? Buffer.from(await object.Body.transformToByteArray()) : null;
  } catch (error) {
    const e = error as { name?: string; $metadata?: { httpStatusCode?: number } };
    if (e.$metadata?.httpStatusCode === 404 || e.name === 'NoSuchKey' || e.name === 'NotFound') return null;
    throw error;
  }
}
export async function deleteChatImage(key: string) {
  validateChatKey(key);
  // A protected video is logically deleted now; its durable source-deletion
  // record owns the later physical DELETE after independent Shorts publication.
  if (key.startsWith('chatvideo/') && await deferShortsSourceDeletion(key)) return;
  await r2().send(new DeleteObjectCommand({ Bucket: requireR2('R2_BUCKET', env.r2Bucket), Key: key }), { abortSignal: operationSignal(20000) });
}
export async function signChatImage(key: string, method: 'GET' | 'PUT', mimeType?: string, size?: number, expiresIn?: number) {
  validateChatKey(key);
  const input = { Bucket: requireR2('R2_BUCKET', env.r2Bucket), Key: key };
  const command = method === 'PUT'
    ? new PutObjectCommand({ ...input, ContentType: mimeType, ContentLength: size, CacheControl: 'private, no-store' })
    : new GetObjectCommand(input);
  return getSignedUrl(r2(), command, { expiresIn: expiresIn ?? (method === 'PUT' ? 300 : 3600) });
}
export async function inspectChatImage(key: string) {
  validateChatKey(key);
  const input = { Bucket: requireR2('R2_BUCKET', env.r2Bucket), Key: key };
  const meta = await r2().send(new HeadObjectCommand(input), { abortSignal: operationSignal(10000) });
  if (!meta.ContentLength || meta.ContentLength > 4 * 1024 * 1024) throw new Error('INVALID_CHAT_IMAGE_SIZE');
  // Inspect only the signature bytes; the image body never passes through Render.
  const sample = await r2().send(new GetObjectCommand({ ...input, Range: 'bytes=0-11' }), { abortSignal: operationSignal(10000) });
  if (!sample.Body || sample.ContentLength === undefined || sample.ContentLength > 12 || !sample.ContentRange?.startsWith('bytes 0-')) {
    (sample.Body as { destroy?: () => void } | undefined)?.destroy?.();
    throw new Error('INVALID_CHAT_IMAGE_RANGE');
  }
  return { size: meta.ContentLength, mimeType: meta.ContentType, bytes: Buffer.from(await sample.Body!.transformToByteArray()) };
}

export function chatVideoKey(conversationId:string,requestId:string,hash:string){return chatImageKey(conversationId,requestId,0,hash).replace(/^chatimg\//,'chatvideo/');}
export async function inspectChatVideo(key:string){
 validateChatKey(key);if(!key.startsWith('chatvideo/'))throw Error('INVALID_VIDEO_KEY');
 const deadline=operationSignal(30000);
 const input={Bucket:requireR2('R2_BUCKET',env.r2Bucket),Key:key};
 const headSignal=AbortSignal.any([deadline,operationSignal(10000)]);
 const meta=await r2().send(new HeadObjectCommand(input),{abortSignal:headSignal})
  .catch(error=>{headSignal.throwIfAborted();throw error;});
 const {CHAT_VIDEO}=await import('../ai/config/chat-video.config.js');const {videoDuration}=await import('../ai/utils/video-metadata.js');
 const size=meta.ContentLength??0,mimeType=meta.ContentType??'';
 if(size<16||size>CHAT_VIDEO.maxBytes||!CHAT_VIDEO.mimeTypes.includes(mimeType as typeof CHAT_VIDEO.mimeTypes[number]))throw Error('INVALID_VIDEO_SIZE_OR_TYPE');
 let total=0;
 const read=videoRangeReader(size,async(offset,length)=>{
  deadline.throwIfAborted();
  total+=length;if(total>131072||length>65536||offset<0||offset+length>size)throw Error('VIDEO_METADATA_LIMIT');
  const readSignal=AbortSignal.any([deadline,operationSignal(10000)]);
  const object=await r2().send(new GetObjectCommand({...input,Range:`bytes=${offset}-${offset+length-1}`}),{abortSignal:readSignal})
   .catch(error=>{readSignal.throwIfAborted();throw error;});
  if(!object.Body||object.ContentLength!==length||object.ContentRange!==`bytes ${offset}-${offset+length-1}/${size}`){(object.Body as {destroy?:()=>void}|undefined)?.destroy?.();throw Error('INVALID_VIDEO_RANGE');}
  try{return Buffer.from(await object.Body.transformToByteArray());}
  catch(error){readSignal.throwIfAborted();throw error;}
 });
 const duration=await videoDuration(size,mimeType,read);
 if(duration>CHAT_VIDEO.maxSeconds)throw Error('VIDEO_EXCEEDS_THREE_MINUTES');return {size,mimeType,duration};
}
