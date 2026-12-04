import {Movie,type MovieDocument} from '../models/Movie.js';
import type {Types} from 'mongoose';
import {Short} from '../shorts/shorts.model.js';
import {shortsAdminRepository,type AdminShortRow} from '../shorts/admin/shorts-admin.repository.js';
import type {DailyContentQuery} from './admin-content.validation.js';
export type DailyMovieRow=Pick<MovieDocument,'id'|'createdAt'|'title'|'homeImgPoster'|'genre'|'specs'|'ratingImdb'|'ratingKinopoisk'>&{_id:Types.ObjectId};
export type DailyShortRow=AdminShortRow&{createdAt:Date};
export function dailyContentFilter(query:DailyContentQuery){
 const conditions:Record<string,unknown>[]=[{createdAt:{$gte:query.start,$lt:query.end}}];
 if(query.after)conditions.push({$or:[{createdAt:{$lt:query.after.at}},{createdAt:query.after.at,_id:{$lt:query.after.id}}]});
 if(query.q){
  const regex={$regex:query.q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),$options:'i'};
  const numeric=/^[1-9]\d*$/.test(query.q)&&Number.isSafeInteger(Number(query.q));
  conditions.push({$or:query.kind==='movies'?[{'title.uz':regex},{'title.ru':regex},{'catalogIdentity.originalTitle':regex},...(numeric?[{id:Number(query.q)}]:[])]:
   [{title:regex},{description:regex},...(numeric?[{movieId:Number(query.q)}]:[])]});
 }
 return {...(query.kind==='shorts'?{status:'ready' as const}:{}),$and:conditions};
}
export const dailyContentRepository={
 movies:(query:DailyContentQuery)=>Movie.find(dailyContentFilter(query)).select('id title homeImgPoster genre specs ratingImdb ratingKinopoisk createdAt')
  .sort({createdAt:-1,_id:-1}).limit(query.limit+1).maxTimeMS(5000).lean<DailyMovieRow[]>().exec(),
 shorts:(query:DailyContentQuery)=>Short.find(dailyContentFilter(query)).select('_id movieId title description videoKey thumbnailKey manualPoster duration createdAt')
  .sort({createdAt:-1,_id:-1}).limit(query.limit+1).maxTimeMS(5000).lean<DailyShortRow[]>().exec(),
 movieRefs:shortsAdminRepository.movies,
};
