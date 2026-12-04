import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { SharedTelegramResult } from '@/components/telegram/SharedTelegramResult';
export const metadata:Metadata={title:'Moviy AI — ulashilgan natija',robots:{index:false,follow:false}};
export default function SharedResultPage({params}:{params:Promise<{token:string}>}){
 return <Suspense><Result params={params}/></Suspense>;
}
async function Result({params}:{params:Promise<{token:string}>}){
 const {token}=await params;
 if(!/^[a-f0-9]{64}$/.test(token))notFound();
 return <SharedTelegramResult key={token} token={token}/>;
}
