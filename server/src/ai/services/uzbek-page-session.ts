import {createHash} from 'node:crypto';
export type UzbekPage={url:string;title:string;text:string;posterUrl?:string};
export type PageVerdict={index:number;title:string;sameFilm:boolean;yearConfirmed:boolean;identityEvidence:string};
/** One lookup including its alias recovery. Never shared across requests/users. */
export function createUzbekPageSession(readPage:(url:string)=>Promise<UzbekPage|null>){
 const reads=new Map<string,Promise<UzbekPage|null>>();
 const verdicts=new Map<string,Promise<Omit<PageVerdict,'index'>|undefined>>();
 return {
  read(url:string){
   let task=reads.get(url);
   if(!task){task=readPage(url).catch(()=>null);reads.set(url,task);task.then(page=>{if(!page)reads.delete(url);});}
   return task;
  },
  async verify(pages:UzbekPage[],context:unknown,work:(fresh:UzbekPage[])=>Promise<PageVerdict[]>){
   const unique=[...new Map(pages.map(page=>[page.url,page])).values()];
   const fresh:Array<{page:UzbekPage;key:string;resolve:(value:Omit<PageVerdict,'index'>|undefined)=>void}>=[];
   const pending=unique.map(page=>{
    const key=createHash('sha256').update(JSON.stringify([context,page])).digest('hex');
    let task=verdicts.get(key);
    if(!task){task=new Promise(resolve=>fresh.push({page,key,resolve}));verdicts.set(key,task);}
    return task.then(verdict=>({page,verdict}));
   });
   if(fresh.length){
    // Install promises before starting work so overlapping parallel batches share
    // decisions. Unreturned/conflicting indices and failures remain retryable.
    try{
     const result=await work(fresh.map(item=>item.page));
     fresh.forEach((item,index)=>{
      const matches=result.filter(row=>row.index===index);
      const decision=matches.length===1?matches[0]:undefined;
      if(!decision)verdicts.delete(item.key);
      item.resolve(decision);
     });
    }catch{
     for(const item of fresh){verdicts.delete(item.key);item.resolve(undefined);}
    }
   }
   return Promise.all(pending);
  },
 };
}
