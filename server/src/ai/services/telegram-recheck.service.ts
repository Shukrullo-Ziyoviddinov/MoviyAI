import { BotUpdate } from '../../bot/models.js';
import { telegramMedia } from '../../bot/media.js';
import type { TelegramUpdate } from '../../bot/types.js';

/** Owner-fenced recovery of a private bot prompt; never copy it into UI history. */
export function createTelegramRecheck(deps={find:async(id:string,profileId:string,conversationId:string)=>BotUpdate.findOne({_id:id,publishedProfileId:profileId,conversationId}).lean(),media:telegramMedia}) {
return async function loadTelegramRecheck(requestId:string,profileId:string,conversationId:string) {
  const match=/^telegram-(\d+)$/.exec(requestId);
  if(!match)return null;
  const job=await deps.find(match[1],profileId,conversationId);
  if(!job?.update)return null;
  const update=job.update as TelegramUpdate;
  const text=(update.message?.text??update.message?.caption??'').trim()||'Ushbu videodagi kinoni toping.';
  const media=await deps.media(job._id,update);
  return {text,images:media.filter(item=>item.mimeType.startsWith('image/')),videos:media.filter(item=>item.mimeType.startsWith('video/'))};
}
}
export const loadTelegramRecheck=createTelegramRecheck();
