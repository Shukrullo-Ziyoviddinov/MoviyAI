import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {ChatTurn} from '../dist/ai/models/conversation.model.js';
import {recheckOrigin,recheckShortJobId} from '../dist/ai/services/recheck-origin.service.js';

test('a third rejection traces the original video and remembers every rejected identity',async context=>{
 const rows=[{requestId:'first',userId:'alice',conversationId:'chat',status:'completed',text:'Find this video',movie:{title:'Wrong one',year:2020},videos:[{key:'original-video'}]},
  {requestId:'second',userId:'alice',conversationId:'chat',status:'completed',text:'Bu kino emas',recheckOf:'first',movie:{title:'Wrong two',year:2021}}];
 context.mock.method(ChatTurn,'findOne',filter=>({select(){return this;},lean:async()=>rows.find(row=>Object.entries(filter).every(([k,v])=>row[k]===v))??null}));
 const root=await recheckOrigin('alice','chat','second');assert.equal(root.requestId,'first');assert.equal(root.text,'Find this video');
 assert.deepEqual(root.rejectedIdentities.map(movie=>movie.title),['Wrong two','Wrong one']);
 assert.equal(await recheckOrigin('bob','chat','second'),null);
 const id=await recheckShortJobId(root,'alice','chat');assert.equal(id,createHash('sha256').update(JSON.stringify({kind:'r2',key:'original-video'})).digest('hex'));
});
