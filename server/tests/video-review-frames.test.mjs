import 'dotenv/config';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewFrameTimes,videoReviewFrames} from '../dist/ai/services/video-review-frames.service.js';

test('frame sampling is bounded to four distributed instants within the accepted clip',()=>{
 for(const seconds of [0.001,1,48.19,180]){
  const times=reviewFrameTimes(seconds);assert.ok(times.length>0&&times.length<=4);
  assert.ok(times.every(time=>time>=0&&time<seconds));
  assert.equal(new Set(times).size,times.length);
 }
 for(const invalid of [0,-1,181,NaN,Infinity])assert.deepEqual(reviewFrameTimes(invalid),[]);
});

test('arbitrary source URLs cannot trigger downloading or FFmpeg review',async()=>{
 for(const uri of ['https://example.com/video.mp4','http://127.0.0.1/private','file:///etc/passwd'])
  assert.deepEqual(await videoReviewFrames(uri,'video/mp4',40,AbortSignal.timeout(1000)),[]);
});
