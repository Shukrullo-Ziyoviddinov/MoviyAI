import { BotUpdate } from './models.js';
import { telegram } from './api.js';
import { miniAppUsername } from './mini-app.js';
import type { BotResult } from './ai.js';
import type { TelegramUpdate } from './types.js';

/** Only the AI response is public; reading it must never call publishResult. */
export async function readSharedResult(token:string){
 if(!/^[a-f0-9]{64}$/.test(token))return null;
 const job=await BotUpdate.findOne({shareToken:token,'notification.rich':true,status:{$in:['ready','sent']},expiresAt:{$gt:new Date()}})
  .select('result resultAt').lean();
 if(!job?.result)return null;
 const result=job.result as BotResult;
 return {text:result.text,movie:result.movie??null,recommendations:result.recommendations??[],characterImages:result.characterImages??[]};
}

export async function handleResultInlineQuery(update:TelegramUpdate){
 const query=update.inline_query;
 if(!query)return false;
 if(!Number.isSafeInteger(update.update_id)||update.update_id<0||typeof query.id!=='string'||!query.id||query.id.length>256||
  !Number.isSafeInteger(query.from?.id)||query.from.id<=0||query.from.is_bot)return true;
 const match=typeof query.query==='string'?/^result_([a-f0-9]{64})$/.exec(query.query.trim()):null;
 const result=match&&!query.offset?await readSharedResult(match[1]):null;
 const results=[];
 if(result&&match){
  const username=await miniAppUsername();
  const title=(result.movie?.titleUz||result.movie?.title||'Moviy AI natijasi').slice(0,100);
  const url=`https://t.me/${username}?startapp=result_${match[1]}`;
  results.push({type:'article',id:match[1],title,description:'Natijani Telegram ilovasida ko‘rish',
   input_message_content:{message_text:`🎬 ${title}\n\nMoviy AI orqali topildi. Natijani ko‘rish uchun quyidagi tugmani bosing.`,link_preview_options:{is_disabled:true}},
   reply_markup:{inline_keyboard:[[{text:'Tomosha qilish',url}]]}});
 }
 await telegram('answerInlineQuery',{inline_query_id:query.id,results,cache_time:0,is_personal:true});
 return true;
}
