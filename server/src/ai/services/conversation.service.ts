import {recheckOrigin,recheckShortJobId} from './recheck-origin.service.js';
import {beginShortCorrection,finishShortCorrection,type ShortsCorrectionRef} from '../../shorts/shorts-correction.js';
import {loadTelegramRecheck} from './telegram-recheck.service.js';
import { isCountableMovieSearch } from '../../movie-popularity/policy.js';
import { randomUUID, createHash } from 'node:crypto';
import { Conversation, ChatTurn } from '../models/conversation.model.js';
import { chatWithGemma } from './gemma.service.js';
import { conversationTitle } from './conversation-title.service.js';
import { saveCatalogWatchLinks } from '../catalog/services/catalog-watch-links.service.js';
import type { AiHistoryMessage, AiResult } from '../types/ai.types.js';
import type { ChatImageInput, MovieSearchResult } from '../types/movie-search.types.js';
import {findUzbekMovieLinks,isUzbekMovieRequest,uzbekLookupReply,uzbekReleaseTitle} from './uzbek-movie.service.js';
import { findMovieFromImages } from './image-movie.service.js';
import { findMovieFromText, isNamedMovieSearch } from './text-movie.service.js';
import { recommendMovies,isMovieRecommendation,type MovieRecommendation } from './movie-recommendation.service.js';
import {resolveDirectVideo,chatVideoUrls} from './direct-video.service.js';
import {findMovieFromVideo} from './video-movie.service.js';
import { imageReferences, uploadChatImages, chatImageUrls, cleanupConversationImages } from './chat-image-storage.service.js';
import { resolveDirectImages } from './direct-image.service.js';
import { findCharacterImages } from './character-image.service.js';
import { isCatalogEligible } from '../catalog/utils/catalog-chat-input.js';
import { wakeCatalogWorker } from '../catalog/services/catalog-worker.service.js';
import {movieFollowup,isContextMovieFollowup} from './movie-followup.service.js';
import {ChatFailure,chatFailureCode,type ChatProgress,type ChatStage} from '../types/chat-progress.types.js';
import {runChatOperation,withoutChatOperation,chatCheckpoint,checkpointKey,isContinueRequest} from '../utils/chat-operation.js';
import { findMovieFromVideoUrl, hasVideoPlatformLink } from '../video-import/services/video-import-chat.service.js';
import { pauseVideoImport } from '../video-import/services/video-import-stop.service.js';
const operations=new Map<string,AbortController>();
const operationId=(user:string,id:string,request:string)=>`${user}:${id}:${request}`;

export async function stopConversationMessage(userId:string,id:string,requestId:string,text:string,attachmentKind?:'image'|'video'){
 if(!await Conversation.exists({_id:id,userId,deletedAt:null}))throw new ConversationError('Conversation not found',404);
 const existing=await ChatTurn.findOne({userId,conversationId:id,requestId}).select('+videoImportId').lean();
 if(existing?.status==='completed')return {stopped:false};
 try{
  await ChatTurn.updateOne({userId,conversationId:id,requestId,status:{$ne:'completed'}},{$set:{status:'stopped',failureCode:null,progressStage:null,attachmentKind:existing?.attachmentKind??((existing?.videos?.length??0)>0?'video':(existing?.images?.length??0)>0?'image':attachmentKind??null)},$setOnInsert:{text,images:[],videos:[]}},{upsert:true});
 }catch(error){if((error as {code?:number}).code!==11000)throw error;}
 if(!await ChatTurn.exists({userId,conversationId:id,requestId,status:'stopped'}))return {stopped:false};
 operations.get(operationId(userId,id,requestId))?.abort(new ChatFailure('stopped'));
 if(existing?.videoImportId)try{await pauseVideoImport({kind:'user',id:userId},existing.videoImportId);}catch{console.warn('[VIDEO_IMPORT]',{event:'pause-deferred'});}
 await Conversation.updateOne({_id:id,userId,activeRequestId:requestId},{$set:{lockToken:'',activeRequestId:'',lockUntil:new Date(0)}});
 return {stopped:true};
}
function notifyCatalogWorker() {
    try { withoutChatOperation(()=>wakeCatalogWorker()); } catch { console.warn('[AI_CATALOG] Chat saved; background dispatch will retry'); }
}
export class ConversationError extends Error {
    constructor(message: string, public readonly status: number) { super(message); }
}
export async function listConversations(userId: string) {
    const rows = await Conversation.find({ userId, deletedAt: null }).sort({ updatedAt: -1 }).select('_id title pinned updatedAt').lean();
    return rows.map(row => ({ id: row._id, title: row.title, pinned: Boolean(row.pinned), updatedAt: row.updatedAt }));
}
export async function createConversation(userId: string, id: string) {
    const existing = await Conversation.findById(id).lean();
    if (existing && (existing.userId !== userId || existing.deletedAt))
        throw new ConversationError('Conversation not found', 404);
    try {
        await Conversation.updateOne({ _id: id, userId }, { $setOnInsert: { title: 'Yangi chat' } }, { upsert: true });
    }
    catch (error) {
        if ((error as {
            code?: number;
        }).code !== 11000)
            throw error;
        if (!await Conversation.exists({ _id: id, userId, deletedAt: null }))
            throw new ConversationError('Conversation not found', 404);
    }
    return getConversation(userId, id);
}
export async function getConversation(userId: string, id: string) {
    const row = await Conversation.findOne({ _id: id, userId, deletedAt: null }).lean();
    if (!row)
        throw new ConversationError('Conversation not found', 404);
    const turns = await ChatTurn.find({ conversationId: id, userId }).select('-images.data').sort({ createdAt: 1, _id: 1 }).lean();
    // Upgrade old first-message titles when the conversation is reopened.
    if (!row.titleGenerated && row.lockUntil <= new Date() && turns.some(turn => turn.status === 'completed')
        && (row.title === 'Yangi chat' || row.title === turns[0]?.text.slice(0, 100))) {
        const title = await conversationTitle(turns.filter(turn => turn.status === 'completed').slice(0, 1));
        const updated = await Conversation.findOneAndUpdate({ _id: id, userId, deletedAt: null,
            title: row.title, lockUntil: { $lte: new Date() } }, { $set: { title, titleGenerated: true } }, { returnDocument: 'after' });
        if (updated) row.title = updated.title;
    }
    return {
        id: row._id, title: row.title, pinned: Boolean(row.pinned), updatedAt: row.updatedAt,
        turns: await Promise.all(turns.map(async turn => ({
            requestId: turn.requestId, recheckOf:turn.recheckOf||undefined, text: turn.text, answer: turn.answer,
            answerAt:turn.answerAt??null,resumeEvents:turn.resumeEvents??[],
            uploadsDeleted: Boolean(turn.mediaDeletedAt),
            needsAttachment:!turn.mediaDeletedAt&&turn.status==='stopped'&&!!turn.attachmentKind&&!turn.images?.length&&!turn.videos?.length,
            images: (turn.mediaDeletedAt ? [] : await chatImageUrls(userId, id, turn.requestId, turn.images)).map((image, index) => ({ id: `${turn.requestId}-${index}`, type: 'image' as const, path: image.fileUri })),
            videos:(turn.mediaDeletedAt ? [] : await chatVideoUrls(userId,id,turn.requestId,turn.videos??[])).map((video,index)=>({id:`${turn.requestId}-video-${index}`,type:'video' as const,path:video.fileUri,duration:video.durationSeconds})),
            movie: turn.movie ?? null,
            characterImages: turn.characterImages ?? [],
            recommendations: turn.recommendations??[],
            status: turn.status === 'processing' && row.lockUntil <= new Date() ? 'failed' : turn.status,
            progressStage:turn.status==='processing'?turn.progressStage??null:null,
            failureCode:turn.failureCode??null,
            createdAt: turn.createdAt, model: turn.model,
        }))),
    };
}
export async function sendConversationMessage(userId: string, id: string, requestId: string, text: string, onDelta?: (text: string) => void, uploadedImages: ChatImageInput[] = [], directImages = false,directVideo=false,onProgress?:ChatProgress,resume=false,resumeEvent?:{id:string;text:string},recheckOf?:string) {
    if(!uploadedImages.length&&!directImages&&!directVideo&&isContinueRequest(text)){
        const paused=await ChatTurn.findOne({userId,conversationId:id,status:'stopped',mediaDeletedAt:null}).sort({createdAt:-1}).lean();
        if(paused){resumeEvent??={id:requestId,text};requestId=paused.requestId;text=paused.text;resume=true;}
    }
    if(directVideo&&(directImages||uploadedImages.length))throw new ConversationError('Send one video or images separately',400);
    const existing = await ChatTurn.findOne({ userId, conversationId: id, requestId }).select('+checkpoints').lean();
    recheckOf ??= existing?.recheckOf || undefined;
    if(existing&&(existing.recheckOf||undefined)!==recheckOf)throw new ConversationError('Request ID already used for another recheck source',409);
    // A delivered correction remains idempotently readable even if its original
    // attachment was deleted afterwards. Do not fetch Telegram media on replay.
    if(existing?.status==='completed'&&recheckOf&&existing.text===text&&!uploadedImages.length&&!directImages&&!directVideo)return getConversation(userId,id);
    if(recheckOf===requestId)throw new ConversationError('Invalid recheck source',400);
    const recheckSource=recheckOf?await ChatTurn.findOne({userId,conversationId:id,requestId:recheckOf,status:'completed'}).lean():null;
    if(recheckOf&&(!recheckSource?.movie||!recheckSource.text?.trim()&&recheckSource.origin!=='telegram'||recheckSource.mediaDeletedAt||directImages||directVideo||uploadedImages.length))throw new ConversationError('Original result or attachment is unavailable',409);
    const origin=recheckSource?await recheckOrigin(userId,id,recheckSource.requestId):null;
    if(recheckSource&&!origin)throw new ConversationError('Original source is unavailable',409);
    const telegramRecheck=origin?.origin==='telegram'?await loadTelegramRecheck(origin.requestId,userId,id):null;
    if(origin?.origin==='telegram'&&!telegramRecheck)throw new ConversationError('Original bot result is unavailable',409);
    if (existing?.mediaDeletedAt && existing.status !== 'completed') throw new ConversationError('Uploaded files were deleted. Send a new message with a new attachment.', 409);
    if(existing?.status==='stopped'&&!resume)throw new ChatFailure('stopped');
    if(resume&&existing?.status==='stopped')resumeEvent??={id:randomUUID(),text:'Davom et'};
    if(resume&&existing?.attachmentKind&&!existing.images?.length&&!existing.videos?.length&&!directImages&&!directVideo&&!uploadedImages.length)throw new ConversationError('Attach the stopped upload again before resuming',409);
    if (existing && existing.text !== text)
        throw new ConversationError('Request ID already used for another message', 409);
    const images = uploadedImages.map(image => ({ ...image, hash: createHash('sha256').update(image.data).digest('hex') }));
    if (existing && images.length && (!resume||(existing.images??[]).length) && JSON.stringify((existing.images ?? []).map(image => image.hash)) !== JSON.stringify(images.map(image => image.hash))) {
        throw new ConversationError('Request ID already used for different images', 409);
    }
    if (existing?.status === 'completed') { notifyCatalogWorker(); return getConversation(userId, id); }
    const lockToken = randomUUID();
    let shortsCorrection:ShortsCorrectionRef|null=null;
    let progressWrites=Promise.resolve();
    const progress=(stage:ChatStage)=>{onProgress?.(stage);progressWrites=progressWrites.then(async()=>{await ChatTurn.updateOne({conversationId:id,userId,requestId,attemptToken:lockToken,status:'processing'},{$set:{progressStage:stage}});}).catch(()=>{});};
    const locked = await Conversation.findOneAndUpdate({
        _id: id, userId, deletedAt: null, lockUntil: { $lte: new Date() },
    }, { $set: { lockToken,activeRequestId:requestId, lockUntil: new Date(Date.now() + (hasVideoPlatformLink(telegramRecheck?.text??origin?.text??text) ? 600000 : 240000)) } }, { returnDocument: 'after' });
    if (!locked) {
        if (!await Conversation.exists({ _id: id, userId, deletedAt: null }))
            throw new ConversationError('Conversation not found', 404);
        throw new ConversationError('Conversation is processing another message', 409);
    }
    const controller=new AbortController(),key=operationId(userId,id,requestId);
    operations.set(key,controller);
    let watching=false;
    const watcher=setInterval(()=>{if(watching)return;watching=true;void Conversation.findOne({_id:id,userId}).select('lockToken').lean().then(row=>{
      if(!row||row.lockToken!==lockToken)controller.abort(new ChatFailure('stopped'));
    }).catch(()=>controller.abort(new ChatFailure('unknown'))).finally(()=>{watching=false;});},1000);
    watcher.unref();
    try {
        // Recheck after acquiring the lock to avoid replaying a just-completed request.
        const replay = await ChatTurn.findOne({ userId, conversationId: id, requestId }).lean();
        if (replay?.mediaDeletedAt && replay.status !== 'completed') throw new ConversationError('Uploaded files were deleted. Send a new message with a new attachment.', 409);
        if (replay && replay.text !== text)
            throw new ConversationError('Request ID already used for another message', 409);
        if (replay?.status === 'completed') {
            notifyCatalogWorker();
            return getConversation(userId, id);
        }
        // A later message must not bypass an unanswered earlier message.
        if (await ChatTurn.exists({ userId, conversationId: id, requestId: { $ne: requestId }, mediaDeletedAt: null, status: { $in: ['processing','failed'] } })) {
            throw new ConversationError('Retry the unanswered message before sending another', 409);
        }
        const metadataContext={signal:controller.signal,checkpoints:{},save:async()=>{}};
        const references = directImages ? await runChatOperation(metadataContext,()=>resolveDirectImages(userId, id, requestId)) : imageReferences(id, requestId, images);
        let videoReferences:Awaited<ReturnType<typeof resolveDirectVideo>>=[];
        if(directVideo)try{progress('checking_video');videoReferences=await runChatOperation(metadataContext,()=>resolveDirectVideo(userId,id,requestId));}catch(error){const code=(error as {message?:string;name?:string}).message??'';if(/^(?:VIDEO_CHANGED|UPLOAD_EXPIRED|INVALID_VIDEO|UNSUPPORTED_VIDEO|VIDEO_DURATION)/.test(code)||(error as {name?:string}).name==='NoSuchKey')throw new ChatFailure('video_unreadable');throw error;}
        if(directVideo&&replay&&(!resume||(replay.videos??[]).length)&&JSON.stringify((replay.videos??[]).map(video=>video.hash))!==JSON.stringify(videoReferences.map(video=>video.hash)))throw new ConversationError('Attachments already selected',409);
        if (replay && directImages && (!resume||(replay.images??[]).length) && JSON.stringify((replay.images??[]).map(image => image.hash)) !== JSON.stringify(references.map(image => image.hash))) throw new ConversationError('Attachments already selected', 409);
        controller.signal.throwIfAborted();
        await ChatTurn.updateOne({ conversationId: id, userId, requestId,mediaDeletedAt:null,...(!resume?{status:{$ne:'stopped'}}:{}) }, {
            $set: { status: 'processing', attemptToken: lockToken,progressStage:null,failureCode:null,recheckOf:recheckOf??'',attachmentKind:directVideo?'video':directImages||images.length?'image':existing?.attachmentKind??null,...((directImages||images.length)?{images:references}:{}),...(directVideo?{videos:videoReferences}:{}) }, $setOnInsert: { text,...(!directImages&&!images.length?{images:references}:{}),...(!directVideo?{videos:videoReferences}:{}) },
        }, { upsert: true });
        if(origin){const jobId=await recheckShortJobId(origin,userId,id);if(jobId)shortsCorrection=await beginShortCorrection(jobId,requestId+':'+lockToken);}
        if(shortsCorrection)await ChatTurn.updateOne({conversationId:id,userId,requestId,attemptToken:lockToken},{$set:{shortsCorrection,shortsCorrectionPending:true}});
        if(resume&&resumeEvent)await ChatTurn.updateOne({conversationId:id,userId,requestId,attemptToken:lockToken,status:'processing','resumeEvents.id':{$ne:resumeEvent.id}},{$push:{resumeEvents:{...resumeEvent,createdAt:new Date()}}});
        if(recheckSource)await ChatTurn.updateOne({userId,conversationId:id,requestId:recheckSource.requestId},{$set:{rejectedAt:new Date(),catalogDispatch:'none',popularityPending:false}});
        await runChatOperation({rejectedMovies:origin?.rejectedIdentities,shortsCorrection:shortsCorrection??undefined,freshRecognition:!!recheckSource,rejectedMovie:recheckSource?.movie?{title:recheckSource.movie.title,year:recheckSource.movie.year}:undefined,usageId:id+':'+requestId,signal:controller.signal,checkpoints:existing?.checkpoints??{},save:async(key,value)=>{
          const saved=await ChatTurn.updateOne({conversationId:id,userId,requestId,attemptToken:lockToken,status:'processing'},{$set:{[`checkpoints.${key}`]:value}});
          if(saved.matchedCount===0)throw new ChatFailure('stopped');
        }},async()=>{
        const previous = await ChatTurn.find({ userId, conversationId: id, status: 'completed', rejectedAt:null })
            .sort({ answerAt:-1,createdAt: -1, _id: -1 }).limit(15).lean();
        let history: AiHistoryMessage[] = previous.reverse().flatMap(turn => [
            { role: 'user' as const, text: turn.text }, { role: 'model' as const, text: turn.movie?.title
                ? `${turn.answer}\nIdentified film: ${turn.movie.title} (${turn.movie.year ?? ''})` : `${turn.answer}${turn.recommendations?.length?'\nRecommended films: '+turn.recommendations.map((item:MovieRecommendation)=>`${item.movie.title} (${item.movie.year??''})`).join('; '):''}` },
        ]).filter(message => message.text.trim());
        if (images.length) await uploadChatImages(id, requestId, images);
        const searchImages = telegramRecheck?.images??await chatImageUrls(userId, id, origin?.requestId??requestId);
        const searchVideos=telegramRecheck?.videos??await chatVideoUrls(userId,id,origin?.requestId??requestId);
        if(searchVideos.length&&searchImages.length)throw new ConversationError('Send one video or images separately',400);
        const contextTurn=[...previous].reverse().find(turn=>turn.movie?.title||turn.recommendations?.length);
        let previousMovie=(contextTurn?.movie??(contextTurn?.recommendations?.length===1?contextTurn.recommendations[0].movie:undefined)) as MovieSearchResult|undefined;
        const savedContext=await chatCheckpoint(checkpointKey('conversation-context-v1',requestId),async()=>({history,previousMovie}));
        history=recheckSource?[]:savedContext.history;previousMovie=recheckSource?undefined:savedContext.previousMovie;
        let result:AiResult&{movie?:MovieSearchResult;recommendations?:MovieRecommendation[]};
        const generateResult=async()=>{
        const analysisText=telegramRecheck?.text??origin?.text??text;
        const imported=await findMovieFromVideoUrl({kind:'user',id:userId},id,requestId,analysisText,{
          signal:controller.signal,onDelta,onProgress:progress,hasMedia:!!(searchVideos.length||searchImages.length),
          onImport:async videoImportId=>{
            const saved=await ChatTurn.updateOne({conversationId:id,userId,requestId,attemptToken:lockToken,status:'processing'},{$set:{videoImportId}});
            if(saved.matchedCount===0)throw new ChatFailure('stopped');
          },
        });
        if(imported){result=imported;}
        else if(searchVideos.length){
            result=await findMovieFromVideo(analysisText,searchVideos,onDelta,progress);
        } else if(recheckSource&&!searchImages.length){
            result=await findMovieFromText(analysisText,onDelta);
        } else if(!searchImages.length&&previousMovie&&isContextMovieFollowup(text,previousMovie)){
            result=await movieFollowup(text,previousMovie,onDelta);
        } else if(!searchImages.length&&isMovieRecommendation(text)) {
            result=await recommendMovies(text,history,onDelta);
        } else if(!searchImages.length&&isNamedMovieSearch(text,history)) {
            result=await findMovieFromText(text,onDelta,undefined,history);
        } else if(!searchImages.length&&previousMovie&&isUzbekMovieRequest(text)) {
            const uzbekLinks=await findUzbekMovieLinks(previousMovie);
            result={text:uzbekLookupReply(text,uzbekLinks.length>0),model:'uzbek-movie-search',movie:{...previousMovie,titleUz:uzbekReleaseTitle(uzbekLinks)??previousMovie.titleUz,uzbekLinks,linksOnly:true}};
            onDelta?.(result.text);
        } else result = searchImages.length
            ? await findMovieFromImages(analysisText, searchImages, onDelta,undefined,undefined,progress)
            : await chatWithGemma({ text, history }, onDelta);
        return result;
        };
        result=await chatCheckpoint(checkpointKey('conversation-result-v1',requestId),generateResult);
        controller.signal.throwIfAborted();
        if(recheckSource?.movie&&result.movie){
          const name=(value:string)=>value.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]/gu,'');
          if(name(recheckSource.movie.title)===name(result.movie.title)&&recheckSource.movie.year===result.movie.year)throw new ChatFailure('identity_unconfirmed');
        }
        if(result.recommendations)await Promise.all(result.recommendations.map(async item=>{
            item.characterImages=await findCharacterImages(item.text,item.movie).catch(()=>[]);
        }));
        const characterImages = result.movie?.linksOnly||result.movie?.presentation==='brief'||result.movie?.presentation==='trailer'||result.movie?.presentation==='details'||result.recommendations?[]:await findCharacterImages(result.text, result.movie).catch(()=>[]);
        if ('movie' in result && result.movie) for (const portrait of characterImages) {
            if (portrait.sourceUrl && !result.movie.sources.some(source=>source.url===portrait.sourceUrl))
                result.movie.sources.push({title:portrait.label,url:portrait.sourceUrl});
        }
        progress('preparing');await progressWrites;
        // Name once from the first completed exchange, then preserve that name.
        const legacyTitle = locked.title === 'Yangi chat' || !previous.length
            || locked.title === previous[0]?.text.slice(0, 100);
        const title = !locked.titleGenerated && legacyTitle
            ? await conversationTitle(previous.length ? previous.slice(0, 1)
                : [{ text, answer: result.text, movie: result.movie, recommendations: result.recommendations }])
            : locked.title;
        controller.signal.throwIfAborted();
        const identificationPerformed = Boolean(searchVideos.length || searchImages.length || hasVideoPlatformLink(text)
          || (!(previousMovie && isContextMovieFollowup(text, previousMovie)) && !isMovieRecommendation(text) && isNamedMovieSearch(text, history)));
        const completed=await ChatTurn.updateOne({ conversationId: id, userId, requestId, attemptToken: lockToken,status:'processing' }, {
            $set: { status: 'completed',answerAt:new Date(), answer: result.text, model: result.model, movie: 'movie' in result ? result.movie ?? null : null, characterImages,recommendations:result.recommendations??[],
                progressStage:null,failureCode:null,popularityPending:isCountableMovieSearch(result.movie, identificationPerformed),catalogDispatch: !hasVideoPlatformLink(telegramRecheck?.text??origin?.text??text)&&(isCatalogEligible(result.movie)||result.recommendations?.some(item=>isCatalogEligible(item.movie))) ? 'pending' : 'none' },$unset:{checkpoints:''},
        });
        if(completed.matchedCount===0)throw new ChatFailure('stopped');
        if(shortsCorrection&&result.movie)try{await finishShortCorrection(shortsCorrection,result.movie);await ChatTurn.updateOne({conversationId:id,userId,requestId},{$set:{shortsCorrectionPending:false}});}catch{console.warn('[SHORTS]',{event:'correction-outbox-pending'});}
        await Conversation.updateOne({ _id: id, userId, deletedAt: null, lockToken }, { $set: { title, titleGenerated: true } })
            .catch(() => { console.warn('[CHAT_TITLE] Title update deferred; chat answer saved'); });
        if (result.movie?.linksOnly) await saveCatalogWatchLinks(result.movie)
            .catch(() => { console.warn('[MOVIE_WATCH_OPTIONS] Follow-up links could not be saved'); });
        // The outbox flag is committed with the answer. Worker/R2/AI failures
        // cannot change a completed chat turn into a failed generation.
        if (isCatalogEligible(result.movie)||result.recommendations?.some(item=>isCatalogEligible(item.movie))) notifyCatalogWorker();
        });
    }
    catch (error) {
        await progressWrites;
        const stopped=await ChatTurn.exists({userId,conversationId:id,requestId,status:'stopped'});
        const failureCode=stopped?'stopped':controller.signal.aborted?chatFailureCode(controller.signal.reason):chatFailureCode(error);
        console.warn('[CHAT_FAILURE]',{failureCode});
        if(shortsCorrection&&['identity_unconfirmed','insufficient_evidence'].includes(failureCode))try{await finishShortCorrection(shortsCorrection);}catch{console.warn('[SHORTS]',{event:'correction-removal-pending'});}
        await ChatTurn.updateOne({ conversationId: id, userId, requestId, attemptToken: lockToken, status: 'processing' }, { $set: { status:failureCode==='stopped'?'stopped':'failed',failureCode:failureCode==='stopped'?null:failureCode,progressStage:null } });
        if(failureCode==='stopped')return getConversation(userId,id);
        throw error;
    }
    finally {
        clearInterval(watcher);if(operations.get(key)===controller)operations.delete(key);
        await Conversation.updateOne({ _id: id, userId, lockToken }, { $set: { lockToken: '',activeRequestId:'', lockUntil: new Date(0) } });
    }
    return getConversation(userId, id);
}

export async function deleteConversation(userId: string, id: string) {
 const row=await Conversation.findOne({_id:id,userId}).lean();
 if(!row)throw new ConversationError('Conversation not found',404);
 if(!row.deletedAt){
  const removed=await Conversation.findOneAndUpdate({_id:id,userId,deletedAt:null,lockUntil:{$lte:new Date()}},
   {$set:{deletedAt:new Date(),cleanupPending:true,title:'',lockToken:'',lockUntil:new Date(0)}},{returnDocument:'after'});
  if(!removed)throw new ConversationError('Conversation is busy. Try again later.',409);
 }
 // Keep only an empty tombstone so a delayed create retry cannot resurrect a deleted chat.
 await cleanupConversationImages(userId,id);
 return {id};
}

export async function pinConversation(userId: string, id: string, pinned: boolean) {
    const row = await Conversation.findOneAndUpdate({ _id: id, userId, deletedAt: null },
        { $set: { pinned } }, { returnDocument: 'after' });
    if (!row) throw new ConversationError('Conversation not found', 404);
    return { id: row._id, pinned: Boolean(row.pinned) };
}
