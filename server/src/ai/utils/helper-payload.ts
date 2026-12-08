/** Existing facts are only a do-not-overwrite guide. Their citations remain in
 * server state; resending every nested source for every page adds no evidence.
 * Fresh source pages and their sourceIndexes are never changed by this helper. */
export function compactKnownFacts(value:unknown):unknown{
 if(Array.isArray(value))return value.map(compactKnownFacts);
 if(!value||typeof value!=='object')return value;
 return Object.fromEntries(Object.entries(value).filter(([key])=>key!=='sources').map(([key,item])=>[key,compactKnownFacts(item)]));
}

/** A page extractor needs to know which fields are done, not reread the whole
 * already-translated plot on every rating/budget lookup. Keep cast/director
 * identity anchors; all complete fact values/citations stay in server state. */
export function movieFactContext(value:unknown,missingFields?:string[]):unknown{
 if(!missingFields)return compactKnownFacts(value);
 if(!value||typeof value!=='object')return {};
 const known=value as Record<string,unknown>;
 const completedFields=Object.entries(known).filter(([field,item])=>{
  if(missingFields.includes(field))return false;
  if(Array.isArray(item))return item.length>0;
  if(!item||typeof item!=='object'||!('value'in item))return false;
  const v=item.value;return v!==null&&v!==undefined&&(!Array.isArray(v)||v.length>0)&&(typeof v!=='string'||!!v.trim());
 }).map(([field])=>field);
 return {completedFields,...Object.fromEntries(['directors','productionYears','cast'].filter(field=>known[field]!==undefined)
  .map(field=>[field,compactKnownFacts(known[field])]))};
}
