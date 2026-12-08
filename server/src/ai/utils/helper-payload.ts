/** Existing facts are only a do-not-overwrite guide. Their citations remain in
 * server state; resending every nested source for every page adds no evidence.
 * Fresh source pages and their sourceIndexes are never changed by this helper. */
export function compactKnownFacts(value:unknown):unknown{
 if(Array.isArray(value))return value.map(compactKnownFacts);
 if(!value||typeof value!=='object')return value;
 return Object.fromEntries(Object.entries(value).filter(([key])=>key!=='sources').map(([key,item])=>[key,compactKnownFacts(item)]));
}
