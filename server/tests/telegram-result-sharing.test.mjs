import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resultShareToken} from '../dist/bot/result-share-token.js';
function load(name,deps,names){
 const source=readFileSync(new URL(`../dist/bot/${name}.js`,import.meta.url),'utf8').replace(/^import .*;$/gm,'').replace(/\bexport /g,'');
 return new Function(...Object.keys(deps),source+'\nreturn {'+names.join(',')+'};')(...Object.values(deps));
}
const token='a'.repeat(64),share=resultShareToken(token);
function harness(job){
 const calls=[],reads=[];
 const api=load('shared-results',{
  BotUpdate:{findOne:query=>{reads.push(query);return{select:fields=>{assert.equal(fields,'result resultAt');return{lean:async()=>job};}};}},
  telegram:async(method,payload)=>{calls.push({method,payload});},miniAppUsername:async()=>'MoviyTestBot',
 },['readSharedResult','handleResultInlineQuery']);
 return {...api,calls,reads};
}
const query=(value=`result_${share}`)=>({update_id:1,inline_query:{id:'query-id',from:{id:123},query:value,offset:''}});
test('a share capability cannot be reused as the private owner claim token',()=>{
 assert.match(share,/^[a-f0-9]{64}$/);assert.notEqual(share,token);
 assert.equal(resultShareToken(token),share);assert.notEqual(resultShareToken('b'.repeat(64)),share);
 assert.throws(()=>resultShareToken('bad'));
});
test('shared read returns only the selected AI response, performs no recipient history writes',async()=>{
 const h=harness({_id:'private-update',telegramId:'private-user',conversationId:'private-chat',publishedProfileId:'private-profile',
  resultToken:token,update:{message:{text:'PRIVATE PROMPT',video:{file_id:'PRIVATE FILE'}}},
  result:{text:'Film answer',model:'private-model',movie:{title:'Film'},characterImages:[]}});
 const result=await h.readSharedResult(share);
 assert.deepEqual(result,{text:'Film answer',movie:{title:'Film'},recommendations:[],characterImages:[]});
 assert.equal(JSON.stringify(result).includes('private'),false);assert.equal(JSON.stringify(result).includes('PRIVATE'),false);
 assert.equal(h.reads[0].shareToken,share);assert.deepEqual(h.reads[0].status,{$in:['ready','sent']});
 assert.ok(h.reads[0].expiresAt.$gt instanceof Date);assert.equal(h.calls.length,0);
});
test('invalid, expired or missing shared results cannot expose a private result',async()=>{
 const h=harness(null);
 assert.equal(await h.readSharedResult('bad'),null);assert.equal(h.reads.length,0);
 assert.equal(await h.readSharedResult(share),null);
 await h.handleResultInlineQuery(query());
 assert.deepEqual(h.calls[0].payload.results,[]);
});
test('inline sharing sends only a result card with a Mini App watch link',async()=>{
 const h=harness({result:{text:'FULL PRIVATE AI CONTEXT',movie:{title:'Original',titleUz:'Kino nomi'}}});
 assert.equal(await h.handleResultInlineQuery(query()),true);
 assert.equal(h.calls[0].method,'answerInlineQuery');
 const payload=h.calls[0].payload,article=payload.results[0];
 assert.equal(payload.is_personal,true);assert.equal(payload.cache_time,0);
 assert.equal(article.reply_markup.inline_keyboard[0][0].text,'Tomosha qilish');
 assert.equal(article.reply_markup.inline_keyboard[0][0].url,`https://t.me/MoviyTestBot?startapp=result_${share}`);
 assert.equal(article.input_message_content.message_text.includes('FULL PRIVATE AI CONTEXT'),false);
 assert.equal(JSON.stringify(article).includes(token),false);
});
test('unrelated messages stay on the existing bot queue and malformed inline queries do not run AI',async()=>{
 const h=harness(null);
 assert.equal(await h.handleResultInlineQuery({update_id:2,message:{text:'Salom'}}),false);
 await h.handleResultInlineQuery(query('arbitrary query'));
 assert.equal(h.reads.length,0);assert.deepEqual(h.calls[0].payload.results,[]);
 await h.handleResultInlineQuery({...query(),inline_query:{...query().inline_query,from:{id:-1}}});
 assert.equal(h.calls.length,1);
});
test('private notification shows sharing immediately below its owner-only view button',()=>{
 const {botPresentation}=load('presentation',{env:{telegramWebAppUrl:'https://example.com'},resultShareToken},['botPresentation']);
 const result=botPresentation({text:'AI answer',movie:{title:'Film'}},token);
 assert.equal(result.buttons.length,2);assert.ok(result.buttons[0][0].web_app);
 assert.equal(result.buttons[1][0].text,'Do‘stlarga yuborish');
 assert.equal(result.buttons[1][0].switch_inline_query,`result_${share}`);
});
test('bot startup enables inline mode and subscribes to inline query updates',async()=>{
 const calls=[];
 const {connectTelegramBot}=load('index',{
  env:{telegramBotToken:'test',publicUrl:'https://api.example.com'},startBotWorker:()=>{},webhookSecret:()=>'secret',
  telegram:async(method,body)=>{calls.push({method,body});},
 },['connectTelegramBot']);
 await connectTelegramBot();
 assert.equal(calls[0].method,'setWebhook');assert.deepEqual(calls[0].body.allowed_updates,['message','inline_query','callback_query']);
 assert.equal(calls[1].method,'setMySettings');assert.equal(calls[1].body.supports_inline_queries,true);
});
test('a sharing-settings outage cannot prevent registering the existing message webhook',async()=>{
 const calls=[];
 const {connectTelegramBot}=load('index',{
  env:{telegramBotToken:'test',publicUrl:'https://api.example.com'},startBotWorker:()=>{},webhookSecret:()=>'secret',
  telegram:async(method,body)=>{calls.push({method,body});if(method==='setMySettings')throw Error('Temporary Telegram outage');},
 },['connectTelegramBot']);
 await connectTelegramBot();
 assert.equal(calls[0].method,'setWebhook');assert.ok(calls[0].body.allowed_updates.includes('message'));
 assert.equal(calls[1].method,'setMySettings');
});
