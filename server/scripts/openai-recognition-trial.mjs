// Explicit paid trial; no DB, R2, catalogue or production chat writes.
import 'dotenv/config';
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {resolve,relative,sep} from 'node:path';
import {recognizeOpenAIFrames} from '../dist/ai/recognition/openai-recognition.js';
const root=resolve('.qa-lens');
const id=process.argv[2];
if(!id||!/^[A-Za-z0-9_-]{1,80}$/.test(id))throw Error('A safe local case ID is required');
const directory=resolve(root,id,'frames-12');
if(relative(root,directory).startsWith('..'+sep))throw Error('INVALID_CASE_DIRECTORY');
const web=process.argv.includes('--web');
const metadata=JSON.parse(await readFile(resolve(directory,'timestamps.json'),'utf8'));
const names=(await readdir(directory)).filter(name=>/^frame-\d{2}\.jpg$/.test(name)).sort();
if(names.length!==12)throw Error('EXACTLY_12_FRAMES_REQUIRED');
const frames=await Promise.all(names.map(async name=>({data:await readFile(resolve(directory,name)),mimeType:'image/jpeg',seconds:metadata.frames.find(frame=>frame.file===name)?.seconds})));
try{
 const report=await recognizeOpenAIFrames(frames,{web});
 await writeFile(resolve(root,id,`openai-${web?'web':'no-web'}.json`),JSON.stringify(report,null,2));
 console.log(JSON.stringify({caseId:id,...report}));
}catch(error){console.error(JSON.stringify({caseId:id,error:error.message,status:error.status??null,requestId:error.requestId??null}));process.exitCode=1;}
