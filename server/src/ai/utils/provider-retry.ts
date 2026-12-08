import {setTimeout as sleep} from 'node:timers/promises';

/** One initial request plus two bounded retries, sharing the caller's deadline. */
export const PROVIDER_RETRY_DELAYS = [2000, 5000] as const;

/** A daily quota cannot recover within the 2s/5s backoff window. Never log its payload. */
export function isDailyProviderQuota(error:unknown):boolean{
 const value=error as {status?:number;message?:unknown;code?:string}|null;
 if(value?.status===429&&['insufficient_quota','credit_balance_exhausted','billing_hard_limit_reached'].includes(value.code??''))return true;
 return value?.status===429&&typeof value.message==='string'&&
  /per\s*day|daily\s+(?:quota|limit)|requests\s*\/\s*day|\bRPD\b/i.test(value.message.slice(0,100000));
}

export async function waitForProviderRetry(delayMs: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  await sleep(delayMs, undefined, {signal});
  signal.throwIfAborted();
}
