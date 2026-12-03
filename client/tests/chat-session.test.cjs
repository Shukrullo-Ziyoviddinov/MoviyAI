const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/stores/chat-session.ts'), 'utf8');
const nativeSource = fs.readFileSync(path.join(__dirname, '../../clientNative/src/stores/chat-session.ts'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

test('a rejected result starts a new request and forwards its source without uploading media again',async()=>{
 const h=harness(),session=h.create();await session.actions.initialize('alice');
 session.actions.sendMessage({text:'Find movie'});await tick();await tick();
 const previous=[...h.db.values()][0].turns[0].requestId;let received;
 const original=h.api.sendChat;h.api.sendChat=async(...args)=>{received=args;return original(...args);};
 assert.equal(session.actions.sendMessage({text:'Bu kino emas. Qayta tekshir.',recheckOf:previous}),true);await tick();await tick();
 assert.notEqual(received[1],previous);assert.equal(received[6].recheckOf,previous);assert.equal(received[4].length,0);
 assert.equal([...h.db.values()][0].turns.length,2);
});

test('a result is acknowledged as opened only after a successful load and a failed load remains retryable', async () => {
 const h=harness(), session=h.create();await session.actions.initialize('alice');
 assert.equal(await session.actions.openChat('later-result'),false);
 h.db.set('later-result',{id:'later-result',title:'Film',pinned:false,updatedAt:new Date().toISOString(),turns:[]});
 assert.equal(await session.actions.openChat('later-result'),true);
 assert.equal(session.getState().activeId,'later-result');
});

test('opening a Telegram result adds the result to history without inventing a user prompt', async () => {
 const h=harness(),session=h.create();await session.actions.initialize('alice');
 h.db.set('telegram-result',{id:'telegram-result',title:'Film',pinned:false,updatedAt:new Date().toISOString(),turns:[{
   requestId:'telegram-42',text:'',answer:'Film answer',status:'completed',model:'test',createdAt:new Date().toISOString(),images:[],videos:[]
 }]});
 await session.actions.openChat('telegram-result');
 assert.equal(session.getState().conversations.some(item=>item.id==='telegram-result'),true);
 assert.equal(session.getState().messages.length,1);
 assert.equal(session.getState().messages[0].role,'model');
 assert.equal(session.getState().messages[0].text,'Film answer');
});

test('video stop, greeting and resume stay chronological after the answer and reopening',async()=>{
 const h=harness(),session=h.create();await session.actions.initialize('alice');
 let release;h.hold(new Promise(resolve=>{release=resolve;}));
 session.actions.sendMessage({text:'Find the video',media:[{id:'clip',type:'video',uri:'file://clip.mp4'}]});await tick();
 const original=session.getState().pending.requestId;
 await session.actions.stop();h.hold(null);
 session.actions.sendMessage({text:'salom'});await tick();await tick();
 release();await tick();
 assert.equal(session.actions.sendMessage({text:'Davom et'}),true);await tick();await tick();
 const chat=[...h.db.values()][0],greeting=chat.turns.find(turn=>turn.text==='salom');
 // Use deliberately separated server timestamps, independent of machine speed.
 chat.turns.find(turn=>turn.requestId===original).createdAt='2026-11-17T10:00:00.000Z';
 greeting.createdAt='2026-11-17T10:00:10.000Z';greeting.answerAt='2026-11-17T10:00:11.000Z';
 const resumed=chat.turns.find(turn=>turn.requestId===original);resumed.resumeEvents[0].createdAt='2026-11-17T10:00:20.000Z';resumed.answerAt='2026-11-17T10:00:25.000Z';
 await session.actions.openChat(chat.id);
 const expected=[original,greeting.requestId,greeting.requestId+'-ai','resume-'+resumed.resumeEvents[0].id,original+'-ai'];
 assert.deepEqual([...session.getState().messages.filter(message=>message.kind==='text').map(message=>message.id)],expected);
 const reopened=h.create();await reopened.actions.initialize('alice');
 assert.deepEqual([...reopened.getState().messages.filter(message=>message.kind==='text').map(message=>message.id)],expected);
 assert.equal(chat.turns.length,2);
});
function harness() {
  const db = new Map(), storage = new Map();
  let id = 0, fail = false, calls = 0, hold, deltas = [], failDelete = false, failPin = false;
  const copy = value => JSON.parse(JSON.stringify(value));
  const api = {
    chatMediaUrl: path => 'https://test.invalid'+path,
    pinChat: async (id,pinned) => {if(failPin)throw Error('pin failed');db.get(id).pinned=pinned;return {id,pinned};},
    deleteChat: async id => { if(failDelete)throw Error('delete failed');db.delete(id);return {id}; },
    deleteAllChats: async () => { if(failDelete)throw Error('delete failed'); db.clear(); return {conversations:[],cleanupPending:true}; },
    deleteUserMedia: async () => {
      if (failDelete) throw Error('delete failed');
      for (const chat of db.values()) for (const turn of chat.turns) if (turn.images?.length || turn.videos?.length) {
        turn.images = []; turn.videos = []; turn.uploadsDeleted = true;
        if (turn.status !== 'completed') turn.status = 'stopped';
      }
      return {clearedCount:1,remaining:0,pending:true};
    },
    listChats: async () => [...db.values()].map(({ turns, ...chat }) => copy(chat)),
    createChat: async id => {
      if (!db.has(id)) db.set(id, { id, pinned: false, title: 'Yangi chat', updatedAt: new Date().toISOString(), turns: [] });
      return copy(db.get(id));
    },
    getChat: async id => {
      if (!db.has(id)) throw Error('not found');
      return copy(db.get(id));
    },
    stopChat:async(id,requestId,text)=>{const chat=db.get(id);let turn=chat.turns.find(t=>t.requestId===requestId);if(turn?.status==='completed')return {stopped:false};if(!turn){turn={requestId,text,answer:'',createdAt:new Date().toISOString()};chat.turns.push(turn);}turn.status='stopped';return {stopped:true};},
    sendChat: async (id, requestId, text, onDelta, media = [],onProgress=()=>{},options={}) => {
      calls++;
      const chat = db.get(id);
      let turn = chat.turns.find(turn => turn.requestId === requestId);
      if (!turn) { turn = { requestId, text, images:media.filter(item=>item.type==='image').map((item,index)=>({id:item.id,type:'image',path:'/image-'+index+'.jpg'})),videos:media.filter(item=>item.type==='video').map(item=>({id:item.id,type:'video',path:'/video.mp4'})), answer: '', status: 'processing', createdAt: new Date().toISOString() }; chat.turns.push(turn); }
      if(options.resumeEvent){turn.resumeEvents??=[];if(!turn.resumeEvents.some(event=>event.id===options.resumeEvent.id))turn.resumeEvents.push({...options.resumeEvent,createdAt:new Date().toISOString()});}
      chat.title = text;
      onProgress('searching');
      for (const delta of deltas) onDelta(delta);
      if (hold) await hold;
      if(options.signal?.aborted)throw new DOMException('Stopped','AbortError');
      if (fail) { turn.status = 'failed';turn.failureCode=typeof fail==='string'?fail:null; throw Object.assign(Error('provider failed'),{failureCode:turn.failureCode}); }
      turn.status = 'completed';turn.answerAt=new Date().toISOString(); turn.answer = 'Answer'; return copy(chat);
    },
  };
  const exports = {};
  const revealExports = {};
  const revealSource = fs.readFileSync(path.join(__dirname, '../src/stores/text-reveal.ts'), 'utf8');
  vm.runInNewContext(ts.transpileModule(revealSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports: revealExports, setTimeout, clearTimeout });
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: name => name.includes('text-reveal') ? revealExports : api, Date, URL, AbortController, setTimeout, clearTimeout });
  const create = () => exports.createChatSession({ read: async key => storage.get(key) ?? null,
    write: async (key, value) => { storage.set(key, value); }, uuid: () => `id-${++id}` });
  return { create, db, storage, api, fail: value => { fail = value; }, failPin:value=>{failPin=value;}, failDelete: value => { failDelete=value; }, hold: value => { hold = value; }, deltas: value => { deltas = value; }, calls: () => calls };
}

test('stop unlocks composer, resume reuses the same request and late chunks are ignored',async()=>{
 const h=harness(),session=h.create();await session.actions.initialize('alice');
 let release;h.hold(new Promise(resolve=>{release=resolve;}));
 session.actions.sendMessage({text:'Old question'});await tick();
 const request=session.getState().pending.requestId;
 await session.actions.stop();
 assert.equal(session.getState().sending,false);assert.equal(session.getState().error,null);
 assert.equal(session.getState().pending,null);assert.equal(session.getState().paused.requestId,request);
 h.hold(null);session.actions.sendMessage({text:'Davom et'});await tick();await tick();
 assert.equal(h.db.values().next().value.turns.length,1);
 assert.equal(session.getState().messages.filter(x=>x.role==='user').length,2);
 release();await tick();assert.equal(session.getState().sending,false);
});

test('a stopped request does not block an unrelated new question',async()=>{
 const h=harness(),session=h.create();await session.actions.initialize('alice');
 let release;h.hold(new Promise(resolve=>{release=resolve;}));
 session.actions.sendMessage({text:'Old'});await tick();await session.actions.stop();
 h.hold(null);assert.equal(session.actions.sendMessage({text:'New'}),true);await tick();await tick();
 assert.equal(session.getState().messages.filter(x=>x.role==='user').length,2);
 release();await tick();assert.equal(session.getState().error,null);
});

test('a stopped conversation can be reopened and continued using the saved turn',async()=>{
 const h=harness(),session=h.create();await session.actions.initialize('alice');
 let release;h.hold(new Promise(resolve=>{release=resolve;}));
 session.actions.sendMessage({text:'Keep my request'});await tick();await session.actions.stop();
 const reopened=h.create();await reopened.actions.initialize('alice');
 assert.equal(reopened.getState().sending,false);assert.equal(reopened.getState().paused.text,'Keep my request');
 h.hold(null);assert.equal(reopened.actions.sendMessage({text:'continue'}),true);await tick();await tick();
 assert.equal(h.db.values().next().value.turns.length,1);
 release();await tick();
});

test('a completed-stop response arriving after logout cannot restore the old chat',async()=>{
 const h=harness(),session=h.create();await session.actions.initialize('alice');
 let release;h.hold(new Promise(resolve=>{release=resolve;}));session.actions.sendMessage({text:'Private'});await tick();
 const chat=[...h.db.values()][0];h.api.stopChat=async()=>({stopped:false});
 let finishRead;h.api.getChat=()=>new Promise(resolve=>{finishRead=()=>resolve(chat);});
 const stopping=session.actions.stop();await tick();await session.actions.initialize(null);
 finishRead();await stopping;release();await tick();
 assert.equal(session.getState().owner,null);assert.equal(session.getState().messages.length,0);
});

test('an interrupted upload asks for a file and can continue the same turn after reattachment',async()=>{
 const h=harness(),session=h.create();await h.api.createChat('chat');
 h.db.get('chat').turns.push({requestId:'old-request',text:'Find the image',answer:'',createdAt:new Date().toISOString(),status:'stopped',needsAttachment:true});
 h.storage.set('moviy.activeChat.alice','chat');await session.actions.initialize('alice');
 assert.equal(session.actions.sendMessage({text:'continue'}),false);assert.equal(session.getState().error,null);
 assert.equal(session.actions.sendMessage({text:'continue',media:[{id:'new-image',type:'image',uri:'file://image.jpg'}]}),true);
 await tick();await tick();assert.equal(h.db.get('chat').turns.length,1);assert.equal(h.db.get('chat').turns[0].requestId,'old-request');
});

test('web and native use identical session behavior', () => assert.equal(source, nativeSource));

test('real progress is observable while sending and clears when the saved reply arrives',async()=>{
 const h=harness(),session=h.create();await session.actions.initialize('alice');let release;h.hold(new Promise(resolve=>{release=resolve;}));
 session.actions.sendMessage({text:'Question'});await tick();assert.equal(session.getState().sending,true);assert.equal(session.getState().progressStage,'searching');
 release();await tick();assert.equal(session.getState().progressStage,null);
});
test('a persisted failure reason survives reopening a chat and resets on new chat',async()=>{
 const h=harness(),session=h.create();await session.actions.initialize('alice');h.fail('timeout');session.actions.sendMessage({text:'Question'});await tick();const id=session.getState().activeId;
 assert.equal(session.getState().failureCode,'timeout');await session.actions.openChat(id);assert.equal(session.getState().failureCode,'timeout');session.actions.newChat();assert.equal(session.getState().failureCode,null);
});

test('saved recommendations reopen as independent movie blocks in web and native session',async()=>{
 const h=harness(),session=h.create();await session.actions.initialize('alice');
 h.db.set('rec',{id:'rec',title:'Recommendations',updatedAt:new Date().toISOString(),turns:[{requestId:'r',text:'Recommend',answer:'Intro',status:'completed',createdAt:new Date().toISOString(),recommendations:[{text:'Dossier one',movie:{title:'One'}},{text:'Dossier two',movie:{title:'Two'}}]}]});
 await session.actions.openChat('rec');
 const models=session.getState().messages.filter(item=>item.role==='model');
 assert.equal(models.length,3);assert.equal(models[1].movie.title,'One');assert.equal(models[2].movie.title,'Two');
 assert.notEqual(models[1].id,models[2].id);
});
test('list loading stops when summaries arrive; opening a chat only loads its messages', async () => {
  const h=harness(),session=h.create();
  const list=h.api.listChats;let releaseList;
  h.api.listChats=async()=>{await new Promise(resolve=>{releaseList=resolve;});return list();};
  const initialize=session.actions.initialize('alice');
  assert.equal(session.getState().listLoading,true);
  releaseList();await initialize;assert.equal(session.getState().listLoading,false);
  h.api.listChats=list;
  session.actions.sendMessage({text:'Ready chat'});await tick();const id=session.getState().activeId;
  const get=h.api.getChat;let releaseChat;
  h.api.getChat=async id=>{await new Promise(resolve=>{releaseChat=resolve;});return get(id);};
  const open=session.actions.openChat(id);
  assert.equal(session.getState().loading,true);assert.equal(session.getState().listLoading,false);
  assert.equal(session.getState().conversations.length,1);
  releaseChat();await open;assert.equal(session.getState().loading,false);
});
test('image sending preserves the preview and restores saved images after refresh', async () => {
  const h=harness(),session=h.create();await session.actions.initialize('alice');
  assert.equal(session.actions.sendMessage({media:[{id:'img',type:'image',uri:'file://frame.jpg',mimeType:'image/jpeg',fileSize:100}]}),true);
  await tick();assert.equal(session.getState().messages[0].kind,'media');assert.equal(session.getState().messages.length,3);
  const restored=h.create();await restored.actions.initialize('alice');
  assert.equal(restored.getState().messages[0].items[0].stored,true);
  assert.equal(restored.getState().messages[0].items[0].uri,'https://test.invalid/image-0.jpg');
});
test('oversized videos and images are rejected before API submission', async () => {
  const h=harness(),session=h.create();await session.actions.initialize('alice');
  assert.equal(session.actions.sendMessage({media:[{id:'v',type:'video',uri:'file://video.mp4',durationSeconds:181}]}),false);
  assert.equal(h.calls(),0);session.actions.newChat();
  assert.equal(session.actions.sendMessage({media:[{id:'i',type:'image',uri:'file://big.jpg',fileSize:5*1024*1024}]}),false);
  assert.equal(h.calls(),0);
});

test('one valid video sends and reopens as a video while mixed media is rejected',async()=>{
 const h=harness(),session=h.create();await session.actions.initialize('alice');
 assert.equal(session.actions.sendMessage({media:[{id:'v',type:'video',uri:'blob:video',mimeType:'video/mp4',durationSeconds:120,fileSize:1000}]}),true);await tick();
 const id=session.getState().activeId;await session.actions.openChat(id);
 assert.equal(session.getState().messages[0].items[0].type,'video');assert.match(session.getState().messages[0].items[0].uri,/video.mp4/);
 session.actions.newChat();assert.equal(session.actions.sendMessage({media:[{id:'v',type:'video',uri:'v'},{id:'i',type:'image',uri:'i'}]}),false);
});
test('refreshing summaries has its own loading flag which clears on completion', async () => {
  const h=harness(),session=h.create();await session.actions.initialize('alice');
  const list=h.api.listChats;let release;
  h.api.listChats=async()=>{await new Promise(resolve=>{release=resolve;});return list();};
  session.actions.sendMessage({text:'Question'});await tick();
  assert.equal(session.getState().listLoading,true);
  release();await tick();assert.equal(session.getState().listLoading,false);
});
test('send, refresh, new chat, and reopening preserve messages', async () => {
  const h = harness(), session = h.create(); await session.actions.initialize('alice');
  session.actions.sendMessage({ text: 'First chat' }); await tick();
  const id = session.getState().activeId;
  assert.equal(session.getState().messages.length, 2);
  assert.equal(session.getState().conversations[0].title, 'First chat');
  const restored = h.create(); await restored.actions.initialize('alice');
  assert.equal(restored.getState().activeId, id); assert.equal(restored.getState().messages.length, 2);
  restored.actions.newChat(); assert.equal(restored.getState().messages.length, 0);
  const blank = h.create(); await blank.actions.initialize('alice');
  assert.equal(blank.getState().activeId, null);
  await blank.actions.openChat(id); assert.equal(blank.getState().messages.length, 2);
});
test('pin and unpin survive refresh without duplicating or changing the open conversation', async () => {
  const h=harness(),session=h.create();await session.actions.initialize('alice');
  session.actions.sendMessage({text:'Pin me'});await tick();const id=session.getState().activeId;
  assert.equal(await session.actions.setPinned(id,true),true);
  assert.equal(session.getState().conversations.length,1);assert.equal(session.getState().conversations[0].pinned,true);
  assert.equal(session.getState().activeId,id);assert.equal(session.getState().messages.length,2);
  const restored=h.create();await restored.actions.initialize('alice');assert.equal(restored.getState().conversations[0].pinned,true);
  assert.equal(await restored.actions.setPinned(id,false),true);assert.equal(restored.getState().conversations[0].pinned,false);
});
test('failed pin leaves the previous state intact and can be retried', async () => {
  const h=harness(),session=h.create();await session.actions.initialize('alice');
  session.actions.sendMessage({text:'Pin me'});await tick();const id=session.getState().activeId;
  h.failPin(true);assert.equal(await session.actions.setPinned(id,true),false);
  assert.equal(session.getState().pinError,id);assert.equal(session.getState().pinningId,null);
  assert.equal(session.getState().conversations[0].pinned,false);
  h.failPin(false);assert.equal(await session.actions.setPinned(id,true),true);assert.equal(session.getState().pinError,null);
});
test('deleting an older chat preserves the active chat; deleting the active chat resets it', async () => {
  const h=harness(),session=h.create();await session.actions.initialize('alice');
  session.actions.sendMessage({text:'First'});await tick();const first=session.getState().activeId;
  session.actions.newChat();session.actions.sendMessage({text:'Second'});await tick();const second=session.getState().activeId;
  assert.equal(await session.actions.deleteConversation(first),true);
  assert.equal(session.getState().activeId,second);assert.equal(session.getState().messages.length,2);
  assert.equal(await session.actions.deleteConversation(second),true);
  assert.equal(session.getState().activeId,null);assert.equal(session.getState().messages.length,0);
  const restored=h.create();await restored.actions.initialize('alice');assert.equal(restored.getState().activeId,null);
});
test('clearing all chats removes pinned and active history and resets the remembered chat', async () => {
  const h=harness(), session=h.create(); await session.actions.initialize('alice');
  session.actions.sendMessage({text:'First'}); await tick(); const first=session.getState().activeId;
  await session.actions.setPinned(first,true); session.actions.newChat();
  session.actions.sendMessage({text:'Second'}); await tick();
  assert.equal(await session.actions.deleteAllConversations(),true);
  assert.equal(session.getState().conversations.length,0); assert.equal(session.getState().messages.length,0);
  assert.equal(session.getState().activeId,null); assert.equal(session.getState().deletingId,null);
  const restored=h.create(); await restored.actions.initialize('alice'); assert.equal(restored.getState().activeId,null);
});
test('failed clear-all preserves chat data and can be retried', async () => {
  const h=harness(), session=h.create(); await session.actions.initialize('alice');
  session.actions.sendMessage({text:'Keep me'}); await tick();
  h.failDelete(true); assert.equal(await session.actions.deleteAllConversations(),false);
  assert.equal(session.getState().conversations.length,1); assert.equal(session.getState().messages.length,2);
  assert.equal(session.getState().deleteError,'*'); assert.equal(session.getState().deletingId,null);
  h.failDelete(false); assert.equal(await session.actions.deleteAllConversations(),true);
});
test('clearing user uploads removes media blocks but preserves conversations, text and AI movie images after reopening', async () => {
  const h = harness(), session = h.create(); await session.actions.initialize('alice');
  session.actions.sendMessage({ text: 'Find film', media: [{ id:'photo',type:'image',uri:'local.jpg' }] }); await tick();
  const id = session.getState().activeId, turn = h.db.get(id).turns[0];
  turn.movie = {title:'Film',posters:[{url:'https://ai.test/poster.jpg'}]};
  turn.characterImages = [{name:'Hero',url:'https://ai.test/hero.jpg'}];
  await session.actions.openChat(id);
  assert.equal(session.getState().messages.some(message=>message.kind==='media'),true);
  assert.equal(await session.actions.deleteUserUploads(),true);
  assert.equal(session.getState().activeId,id); assert.equal(session.getState().conversations.length,1);
  assert.equal(session.getState().messages.some(message=>message.kind==='media'),false);
  const answer=session.getState().messages.find(message=>message.role==='model');
  assert.equal(answer.text,'Answer'); assert.equal(answer.movie.posters[0].url,'https://ai.test/poster.jpg');
  assert.equal(answer.characterImages[0].url,'https://ai.test/hero.jpg');
  const reopened=h.create(); await reopened.actions.initialize('alice');
  assert.equal(reopened.getState().messages.some(message=>message.kind==='media'),false);
  assert.equal(reopened.getState().messages.filter(message=>message.kind==='text').length,2);
});
test('failed media deletion does not hide user uploads and remains retryable', async () => {
  const h=harness(),session=h.create(); await session.actions.initialize('alice');
  session.actions.sendMessage({text:'Find film',media:[{id:'clip',type:'video',uri:'local.mp4'}]}); await tick();
  h.failDelete(true); assert.equal(await session.actions.deleteUserUploads(),false);
  assert.equal(session.getState().messages.some(message=>message.kind==='media'),true);
  h.failDelete(false); assert.equal(await session.actions.deleteUserUploads(),true);
  assert.equal(session.getState().messages.some(message=>message.kind==='media'),false);
});
test('failed deletion leaves the conversation intact and can be retried', async () => {
  const h=harness(),session=h.create();await session.actions.initialize('alice');
  session.actions.sendMessage({text:'Keep me'});await tick();const id=session.getState().activeId;
  h.failDelete(true);assert.equal(await session.actions.deleteConversation(id),false);
  assert.equal(session.getState().deleteError,id);assert.equal(session.getState().messages.length,2);
  assert.equal(session.getState().deletingId,null);
  h.failDelete(false);assert.equal(await session.actions.deleteConversation(id),true);
  assert.equal(session.getState().conversations.length,0);
});
test('failed turn survives refresh and retry reuses the request ID', async () => {
  const h = harness(), session = h.create(); await session.actions.initialize('alice'); h.fail(true);
  session.actions.sendMessage({ text: 'Question' }); await tick();
  const pending = session.getState().pending; assert.ok(pending); assert.equal(session.getState().messages.length, 1);
  const restored = h.create(); await restored.actions.initialize('alice');
  assert.equal(restored.getState().pending.requestId, pending.requestId);
  h.fail(false); restored.actions.retry(); restored.actions.retry(); await tick();
  assert.equal(h.calls(), 2); assert.equal(h.db.get(pending.conversationId).turns.length, 1);
  assert.equal(restored.getState().messages.length, 2); assert.equal(restored.getState().pending, null);
});
test('logout clears memory and ignores a response from the old account', async () => {
  const h = harness(), session = h.create(); await session.actions.initialize('alice');
  let release; h.hold(new Promise(resolve => { release = resolve; }));
  session.actions.sendMessage({ text: 'Private' }); await tick();
  await session.actions.initialize(null); release(); await tick();
  assert.equal(session.getState().owner, null); assert.equal(session.getState().messages.length, 0);
  assert.equal(session.getState().conversations.length, 0);
});
test('latest selected conversation wins out-of-order responses', async () => {
  const h = harness(), session = h.create(); await session.actions.initialize('alice');
  await h.api.createChat('a'); await h.api.createChat('b');
  const get = h.api.getChat; let release;
  h.api.getChat = async id => { if (id === 'a') await new Promise(resolve => { release = resolve; }); return get(id); };
  const first = session.actions.openChat('a'); await tick(); await session.actions.openChat('b'); release(); await first;
  assert.equal(session.getState().activeId, 'b');
});
test('live text is visible while sending and is replaced once by the saved answer', async () => {
  const h = harness(), session = h.create(); await session.actions.initialize('alice');
  h.deltas(['Ans', 'wer']); let release; h.hold(new Promise(resolve => { release = resolve; }));
  session.actions.sendMessage({ text: 'Question' });
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(session.getState().streamingText, 'Answer'); assert.equal(session.getState().sending, true);
  assert.equal(session.getState().messages.length, 1);
  release(); await tick();
  assert.equal(session.getState().streamingText, ''); assert.equal(session.getState().messages.length, 2);
  assert.equal(session.getState().messages[1].text, 'Answer'); assert.equal(session.getState().sending, false);
});

test('expiring R2 links renew without clearing chat messages or showing a loading skeleton',async()=>{
 const h=harness(),session=h.create();await session.actions.initialize('alice');
 session.actions.sendMessage({text:'Find',media:[{id:'img',type:'image',uri:'blob:frame',mimeType:'image/jpeg',fileSize:100}]});await tick();
 const id=session.getState().activeId;h.api.chatMediaUrl=path=>path;
 h.db.get(id).turns[0].images[0].path='https://r2.example/image?X-Amz-Date=20200101T000000Z&X-Amz-Expires=3600';
 await session.actions.openChat(id);const count=session.getState().messages.length;
 h.db.get(id).turns[0].images[0].path='https://r2.example/renewed';
 await session.actions.refreshMedia();assert.equal(session.getState().loading,false);assert.equal(session.getState().messages.length,count);assert.equal(session.getState().messages[0].items[0].uri,'https://r2.example/renewed');
});

test('server-assigned conversation titles appear immediately even if list refresh fails',async()=>{
 const h=harness(),session=h.create();await session.actions.initialize('alice');
 const send=h.api.sendChat;
 h.api.sendChat=async(...args)=>{const chat=await send(...args);chat.title='Interstellar (2014)';h.db.get(chat.id).title=chat.title;return chat;};
 h.api.listChats=async()=>{throw Error('summary refresh unavailable');};
 session.actions.sendMessage({text:'Rasmdagi kinoni top'});await tick();await tick();
 assert.equal(session.getState().conversations[0].title,'Interstellar (2014)');
 assert.notEqual(session.getState().conversations[0].title,'Rasmdagi kinoni top');
});
