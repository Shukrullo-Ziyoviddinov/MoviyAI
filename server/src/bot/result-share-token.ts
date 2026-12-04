import { createHash } from 'node:crypto';
/** Public result capability is separate from the owner's authenticated claim token. */
export function resultShareToken(ownerToken:string){
 if(!/^[a-f0-9]{64}$/.test(ownerToken))throw Error('INVALID_RESULT_TOKEN');
 return createHash('sha256').update('telegram-shared-result-v1:'+ownerToken).digest('hex');
}
