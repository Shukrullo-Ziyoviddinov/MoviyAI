import {createHash} from 'node:crypto';
import {prepareOpenAIVideo} from '../transport/openai-media-source.js';
import type {Part,GenerateContentParameters,ProviderResponse} from '../types/provider.types.js';
import {recordAIUsage,memoAIHelper,type TokenUsage} from '../utils/ai-usage.js';

export class OpenAIProviderError extends Error{
 constructor(public readonly status?:number,public readonly code?:string){super('OPENAI_REQUEST_FAILED');this.name='ApiError';}
}
/** Make optional Zod properties nullable for OpenAI strict structured outputs. */
export function openAISchema(value:unknown):unknown{
 if(Array.isArray(value))return value.map(openAISchema);
 if(!value||typeof value!=='object')return value;
 const source=value as Record<string,unknown>,out:Record<string,unknown>={};
 for(const [key,item]of Object.entries(source))if(!['$schema','default'].includes(key))out[key]=openAISchema(item);
 if(source.type==='object'||source.properties){
  const properties=source.properties as Record<string,unknown>??{},required=source.required as string[]??[];
  out.properties=Object.fromEntries(Object.entries(properties).map(([key,item])=>[key,required.includes(key)?openAISchema(item):{anyOf:[openAISchema(item),{type:'null'}]}]));
  out.required=Object.keys(properties);out.additionalProperties=false;
 }
 return out;
}
function nullable(schema:Record<string,unknown>):boolean{
 return schema.type==='null'||Array.isArray(schema.type)&&schema.type.includes('null')||
  Array.isArray(schema.anyOf)&&schema.anyOf.some(item=>nullable(item as Record<string,unknown>));
}
export function restoreOptionalFields(value:unknown,schema:unknown,root=schema):unknown{
 if(!schema||typeof schema!=='object')return value;
 let shape=schema as Record<string,unknown>;
 if(typeof shape.$ref==='string'&&shape.$ref.startsWith('#/')){
  const referenced=shape.$ref.slice(2).split('/').reduce<unknown>((item,key)=>item&&typeof item==='object'?(item as Record<string,unknown>)[key]:undefined,root);
  if(referenced&&referenced!==schema)return restoreOptionalFields(value,referenced,root);
 }
 if(value&&typeof value==='object'&&Array.isArray(shape.anyOf)){
  const branch=shape.anyOf.find(item=>item&&typeof item==='object'&&((item as Record<string,unknown>).type===(Array.isArray(value)?'array':'object')||(item as Record<string,unknown>).$ref));
  if(branch)return restoreOptionalFields(value,branch,root);
 }
 if(Array.isArray(value))return value.map(item=>restoreOptionalFields(item,shape.items,root));
 if(!value||typeof value!=='object')return value;
 const properties=shape.properties as Record<string,Record<string,unknown>>??{},required=shape.required as string[]??[];
 return Object.fromEntries(Object.entries(value).filter(([key,item])=>!(item===null&&properties[key]&&!required.includes(key)&&!nullable(properties[key])))
  .map(([key,item])=>[key,restoreOptionalFields(item,properties[key],root)]));
}
type Options={apiKey?:string;httpOptions?:{timeout?:number;retryOptions?:{attempts:number}}};
type Dependencies={fetch:typeof fetch;prepareVideo:typeof prepareOpenAIVideo};
const defaults:Dependencies={fetch:globalThis.fetch,prepareVideo:prepareOpenAIVideo};
type OpenAIResponse={id?:string;status?:string;usage?:TokenUsage;output?:Array<{content?:Array<{type?:string;text?:string}>}>};
const usage=(body:OpenAIResponse)=>body.usage?{promptTokenCount:body.usage.input_tokens,candidatesTokenCount:body.usage.output_tokens,totalTokenCount:body.usage.total_tokens}:undefined;
export class OpenAIProvider{
 private readonly videos=new Map<string,Promise<Part[]>>();
 private readonly preparedSources=new Map<string,Promise<Part[]>>();
 constructor(private readonly options:Options={},private readonly deps:Dependencies=defaults){}
 /** Reuse prepared frames for independent verification without downloading again. */
 videoFrames(uri:string){return this.preparedSources.get(uri);}
 private async request(request:GenerateContentParameters,stream:boolean){
  const key=this.options.apiKey?.trim()??process.env.OPENAI_API_KEY?.trim();
  if(!key)throw new OpenAIProviderError(401,'missing_key');
  const signal=AbortSignal.any([AbortSignal.timeout(this.options.httpOptions?.timeout??60000),...(request.config?.abortSignal?[request.config.abortSignal]:[])]);
  const contents=typeof request.contents==='string'?[{role:'user',parts:[{text:request.contents}]}]:request.contents;
  const input=[];
  for(const message of contents){
   const content:Record<string,unknown>[]=[];
   for(const part of message.parts??[]){
    const mime=part.fileData?.mimeType??part.inlineData?.mimeType??'';
    let parts=[part];
    if(mime.startsWith('video/')){
     const id=createHash('sha256').update(part.fileData?.fileUri??part.inlineData?.data??'').update(JSON.stringify(part.videoMetadata??{})).digest('hex');
     let pending=this.videos.get(id);
     if(!pending){
      pending=this.deps.prepareVideo(part,signal);this.videos.set(id,pending);
      const uri=part.fileData?.fileUri;if(uri)this.preparedSources.set(uri,pending);
      pending.catch(()=>{this.videos.delete(id);if(uri)this.preparedSources.delete(uri);});
     }
     parts=await pending;
    }
    for(const prepared of parts){
     if(prepared.text)content.push({type:'input_text',text:prepared.text});
     if(prepared.inlineData){
      if(!prepared.inlineData.mimeType?.startsWith('image/')||!prepared.inlineData.data)throw new OpenAIProviderError(400,'invalid_media');
      content.push({type:'input_image',image_url:`data:${prepared.inlineData.mimeType};base64,${prepared.inlineData.data}`,detail:'high'});
     }
     if(prepared.fileData){
      const uri=prepared.fileData.fileUri;
      if(!prepared.fileData.mimeType?.startsWith('image/')||!uri||!uri.startsWith('https://'))throw new OpenAIProviderError(400,'invalid_media');
      content.push({type:'input_image',image_url:uri,detail:'high'});
     }
    }
   }
   if(content.length)input.push({role:message.role==='model'?'assistant':'user',content});
  }
  signal.throwIfAborted();
  const schema=request.config?.responseJsonSchema;
  const response=await this.deps.fetch('https://api.openai.com/v1/responses',{method:'POST',signal,
   headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},
   body:JSON.stringify({model:request.model,store:false,stream,instructions:request.config?.systemInstruction,
    input,service_tier:'default',reasoning:{effort:request.model==='gpt-6-luna'?'none':'low'},max_output_tokens:request.config?.maxOutputTokens??4096,
    ...(schema?{text:{format:{type:'json_schema',name:'ai_result',strict:true,schema:openAISchema(schema)}}}:
     request.config?.responseMimeType==='application/json'?{text:{format:{type:'json_object'}}}:{}),
   }),
  }).catch(async error=>{await recordAIUsage(request.model,undefined,{stage:request.config?.usageStage,status:'network_or_abort_unreported'});throw error;});
  if(!response.ok){
   let code:string|undefined;
   try{const body=await response.json() as {error?:{code?:unknown}};if(typeof body.error?.code==='string')code=body.error.code.slice(0,80);}catch{}
   await recordAIUsage(request.model,undefined,{stage:request.config?.usageStage,status:`http_${response.status}_unreported`});
   throw new OpenAIProviderError(response.status,code);
  }
  return {response,schema};
 }
 models={
  generateContent:async(request:GenerateContentParameters):Promise<ProviderResponse>=>{
   const work=async()=>{
   const {response,schema}=await this.request(request,false),body=await response.json().catch(async()=>{
    await recordAIUsage(request.model,undefined,{stage:request.config?.usageStage,status:'invalid_body_unreported'});
    throw new OpenAIProviderError(502,'invalid_json');
   }) as OpenAIResponse;
   await recordAIUsage(request.model,body.usage,{stage:request.config?.usageStage,responseId:body.id,status:body.status??'unknown'});
   if(body.status!=='completed')throw new OpenAIProviderError(502,'incomplete_response');
   let text=(body.output??[]).flatMap(item=>item.content??[]).filter(item=>item.type==='output_text').map(item=>item.text??'').join('');
   if(!text.trim())throw new OpenAIProviderError(422,'empty_or_refused');
   if(schema)try{text=JSON.stringify(restoreOptionalFields(JSON.parse(text),schema));}catch{throw new OpenAIProviderError(502,'invalid_json');}
   return {text,usageMetadata:usage(body)};
   };
   // Do not memoize recognition/visual decisions: their existing checkpoints
   // and correction flow remain unchanged. Only identical helper work is reused.
   return request.model==='gpt-6-luna'?memoAIHelper(createHash('sha256').update(JSON.stringify([request.model,request.contents,
    request.config?.systemInstruction,request.config?.responseJsonSchema,request.config?.responseMimeType,request.config?.maxOutputTokens])).digest('hex'),request.config?.abortSignal,work):work();
  },
  generateContentStream:async(request:GenerateContentParameters):Promise<AsyncIterable<ProviderResponse>>=>{
   const {response}=await this.request(request,true);
   if(!response.body){await recordAIUsage(request.model,undefined,{stage:request.config?.usageStage,status:'empty_stream_unreported'});throw new OpenAIProviderError(502,'empty_stream');}
   const reader=response.body.getReader();
   return (async function*(){
    const decoder=new TextDecoder();let buffer='',completed=false;
    try{for(;;){
     const chunk=await reader.read();buffer+=decoder.decode(chunk.value,{stream:!chunk.done});
     const lines=buffer.split('\n');buffer=lines.pop()??'';
     for(const line of lines){
      if(!line.startsWith('data:'))continue;
      const data=line.slice(5).trim();if(!data||data==='[DONE]')continue;
      let event;try{event=JSON.parse(data);}catch{throw new OpenAIProviderError(502,'invalid_stream');}
      if(event.type==='response.output_text.delta'&&typeof event.delta==='string')yield {text:event.delta};
      if(event.type==='response.completed'){completed=true;await recordAIUsage(request.model,event.response?.usage,{stage:request.config?.usageStage,responseId:event.response?.id});yield {usageMetadata:usage(event.response??{})};}
      if(['response.failed','response.incomplete','error'].includes(event.type)){completed=true;await recordAIUsage(request.model,event.response?.usage,{stage:request.config?.usageStage,responseId:event.response?.id,status:event.type});throw new OpenAIProviderError(502,'failed_stream');}
     }
     if(chunk.done)break;
    }if(!completed)throw new OpenAIProviderError(502,'incomplete_stream');}
    finally{if(!completed)await recordAIUsage(request.model,undefined,{stage:request.config?.usageStage,status:'stream_interrupted_unreported'});await reader.cancel().catch(()=>{});reader.releaseLock();}
   })();
  },
 };
}
