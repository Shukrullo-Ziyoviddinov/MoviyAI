/** Bound fallback transfer/disk work per server process; queued stops are cancellable. */
export function createVideoUploadGate(limit=2){
 let active=0;
 const queue:Array<()=>void>=[];
 return async function acquire(signal:AbortSignal):Promise<()=>void>{
  signal.throwIfAborted();
  if(active>=limit)await new Promise<void>((resolve,reject)=>{
   const ready=()=>{signal.removeEventListener('abort',abort);resolve();};
   const abort=()=>{const index=queue.indexOf(ready);if(index>=0)queue.splice(index,1);reject(signal.reason);};
   queue.push(ready);signal.addEventListener('abort',abort,{once:true});
  });
  else active++;
  if(signal.aborted){release();signal.throwIfAborted();}
  let done=false;
  function release(){const next=queue.shift();if(next)next();else active--;}
  return ()=>{if(!done){done=true;release();}};
 };
}
export const acquireVideoUploadSlot=createVideoUploadGate();
