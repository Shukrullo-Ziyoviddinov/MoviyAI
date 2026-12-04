import {signShort} from '../shorts/shorts-storage.js';
import {dailyContentRepository} from './admin-content.repository.js';
import {parseDailyContent,dailyContentCursor,ADMIN_CONTENT_ZONE} from './admin-content.validation.js';
const defaults={...dailyContentRepository,sign:signShort};
export function createDailyContentService(deps=defaults){
 return async(raw:unknown)=>{
  const query=parseDailyContent(raw);
  if(query.kind==='movies'){
   const rows=await deps.movies(query),visible=rows.slice(0,query.limit),hasMore=rows.length>query.limit;
   return{kind:query.kind,date:query.date,timeZone:ADMIN_CONTENT_ZONE,
    items:visible.map(movie=>({kind:'movies' as const,id:movie.id,createdAt:movie.createdAt,movie})),hasMore,
    nextCursor:hasMore?dailyContentCursor(query,visible.at(-1)!):null};
  }
  const rows=await deps.shorts(query),visible=rows.slice(0,query.limit),hasMore=rows.length>query.limit;
  const movies=visible.length?await deps.movieRefs([...new Set(visible.map(row=>row.movieId))]):[];
  const items=await Promise.all(visible.map(async row=>({kind:'shorts' as const,id:row._id,createdAt:row.createdAt,
   short:{id:row._id,movieId:row.movieId,title:row.title,description:row.description,duration:row.duration,
    movie:movies.find(movie=>movie.id===row.movieId)??null,videoUrl:await deps.sign(row.videoKey),
    thumbnailUrl:row.thumbnailKey?await deps.sign(row.thumbnailKey):row.manualPoster??''}})));
  return{kind:query.kind,date:query.date,timeZone:ADMIN_CONTENT_ZONE,items,hasMore,
   nextCursor:hasMore?dailyContentCursor(query,visible.at(-1)!):null};
 };
}
export const dailyContentService=createDailyContentService();
