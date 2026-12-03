import {createHash} from 'node:crypto';

export function restorableShortId(job:{_id:string;correctionRevision?:string;shortId?:string|null;correctionState?:string},row:{_id:string;status:string;recognitionRejected?:boolean;cleanupPending?:boolean;correctionToken?:string|null}|null){
 return row&&row._id===job.shortId&&job.correctionState==='settled'&&row.correctionToken===job._id+':'+job.correctionRevision&&row.status==='deleted'&&row.recognitionRejected===true&&!row.cleanupPending?row._id:null;
}
/** Restored assets must not reuse a prefix a delayed old DELETE can still target. */
export function shortAssetNamespace(fileHash:string,revision:string,restoring:boolean){
 return restoring?createHash('sha256').update(fileHash+revision).digest('hex'):fileHash;
}
