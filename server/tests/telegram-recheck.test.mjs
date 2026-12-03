import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTelegramRecheck} from '../dist/ai/services/telegram-recheck.service.js';

test('bot recheck is bound to published profile and conversation; original content stays private',async()=>{
 const reads=[];let mediaCalls=0;
 const load=createTelegramRecheck({find:async(id,owner,conversation)=>{reads.push({id,owner,conversation});return owner==='alice'&&conversation==='chat'?{_id:id,update:{message:{text:'https://www.instagram.com/reel/fixture/'}}}:null;},media:async()=>{mediaCalls++;return [];}});
 assert.equal(await load('telegram-42','bob','chat'),null);assert.equal(mediaCalls,0);
 assert.equal(await load('telegram-42','alice','other'),null);
 const source=await load('telegram-42','alice','chat');assert.equal(source.text,'https://www.instagram.com/reel/fixture/');assert.deepEqual(source.videos,[]);
 assert.equal(await load('arbitrary-id','alice','chat'),null);assert.equal(reads.length,3);
});
