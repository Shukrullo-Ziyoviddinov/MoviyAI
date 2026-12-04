import {z} from 'zod';
export const ADMIN_CONTENT_ZONE='Asia/Tashkent';
export function adminToday(now=new Date()){
 return new Intl.DateTimeFormat('en-CA',{timeZone:ADMIN_CONTENT_ZONE,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
function bad(){return Object.assign(Error('Sana yoki ro‘yxat filtri noto‘g‘ri.'),{status:400});}
export function adminDayRange(date:string){
 if(!/^20\d{2}-\d{2}-\d{2}$/.test(date))throw bad();
 const midnight=new Date(date+'T00:00:00.000Z');
 if(!Number.isFinite(midnight.getTime())||midnight.toISOString().slice(0,10)!==date)throw bad();
 const start=new Date(midnight.getTime()-5*3600000);
 return{start,end:new Date(start.getTime()+86400000)};
}
const schema=z.object({kind:z.enum(['movies','shorts']).default('movies'),date:z.string().default(()=>adminToday()),
 q:z.string().trim().max(120).regex(/^[^\u0000-\u001f\u007f]*$/u).default(''),limit:z.coerce.number().int().min(1).max(24).default(12),
 cursor:z.string().max(1400).regex(/^[A-Za-z0-9_-]+$/).optional()}).strict();
const cursorSchema=z.object({kind:z.enum(['movies','shorts']),date:z.string(),q:z.string(),at:z.string().datetime(),id:z.string().regex(/^[a-f0-9]{24}$/)}).strict();
export function parseDailyContent(raw:unknown){
 const parsed=schema.safeParse(raw);if(!parsed.success)throw bad();
 const query=parsed.data,range=adminDayRange(query.date);
 let after:{at:Date;id:string}|undefined;
 if(query.cursor)try{
  if(Buffer.from(query.cursor,'base64url').toString('base64url')!==query.cursor)throw bad();
  const cursor=cursorSchema.parse(JSON.parse(Buffer.from(query.cursor,'base64url').toString('utf8')));
  const at=new Date(cursor.at);
  if(cursor.kind!==query.kind||cursor.date!==query.date||cursor.q!==query.q||at<range.start||at>=range.end)throw bad();
  after={at,id:cursor.id};
 }catch{throw bad();}
 return {...query,...range,after};
}
export type DailyContentQuery=ReturnType<typeof parseDailyContent>;
export function dailyContentCursor(query:DailyContentQuery,row:{_id:unknown;createdAt:Date}){
 return Buffer.from(JSON.stringify({kind:query.kind,date:query.date,q:query.q,at:row.createdAt.toISOString(),id:String(row._id)})).toString('base64url');
}
