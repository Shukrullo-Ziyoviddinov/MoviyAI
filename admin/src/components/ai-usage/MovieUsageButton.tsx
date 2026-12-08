'use client';
import {useState} from 'react';
import {AIUsageModal} from './AIUsageModal';
import {DollarIcon} from './DollarIcon';
export function MovieUsageButton({movieId,title}:{movieId:number;title:string}){
 const [open,setOpen]=useState(false);
 return <><button type="button" title="API xarajati" aria-label={`${title}: API xarajati`} onClick={()=>setOpen(true)}
  className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-400/15 text-amber-300 transition-colors hover:bg-amber-400/25"><DollarIcon/></button>
  {open&&<AIUsageModal movieId={movieId} title={`${title} — API xarajati`} onClose={()=>setOpen(false)}/>}
 </>;
}
