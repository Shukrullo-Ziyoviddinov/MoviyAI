import {z} from 'zod';
import {dossierSchema} from './movie-dossier.js';

export function movieFactOutput(fields?:string[]){
 const allowed=Object.keys(dossierSchema.shape),selected=fields?allowed.filter(key=>fields.includes(key)):allowed;
 const mask=Object.fromEntries(selected.map(key=>[key,true])) as Partial<Record<keyof typeof dossierSchema.shape,true>>;
 const schema=dossierSchema.pick(mask);
 return {schema,fields:selected,expand(value:unknown):z.infer<typeof dossierSchema>{
  const parsed=schema.parse(value);
  const empty=Object.fromEntries(allowed.map(key=>[key,key==='cast'||key==='characters'?[]:{value:null,sourceIndexes:[]}]));
  // Server-side merge still preserves existing facts and their original sources.
  return dossierSchema.parse({...empty,...parsed});
 }};
}
