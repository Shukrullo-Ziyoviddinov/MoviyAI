/** Remove explicitly marked page furniture without guessing which film prose
 * is relevant. No sentence summarization, keyword scoring or fact truncation. */
export function stripPageChrome(input:string):string{
 const html=input.replace(/<!--[\s\S]*?-->/g,' ').replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
  .replace(/<(script|style|noscript)\b[^>]*>[\s\S]*$/gi,' ');
 const furniture=new Set(['nav','footer','header','form']);
 const markers=new Set(['comments','comment-list','comments-area','related-news','related-movies','related-posts','related-articles','advertisement','advertising','ads','social-buttons','share-buttons']);
 const voids=new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
 const stack:Array<{tag:string;hidden:boolean}>=[];let hidden=0,last=0,result='';
 for(const match of html.matchAll(/<\/?([a-z][\w:-]*)\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi)){
  const at=match.index!;if(!hidden)result+=html.slice(last,at);const tag=match[1].toLowerCase(),closing=match[0].startsWith('</');
  if(closing){
   let index=stack.length-1;while(index>=0&&stack[index].tag!==tag)index--;
   if(index>=0)for(const item of stack.splice(index))if(item.hidden)hidden--;
  }else{
   const attrs=[...match[0].matchAll(/\s([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)]
    .filter(item=>['class','id'].includes(item[1].toLowerCase())).flatMap(item=>(item[2]??item[3]??item[4]??'').toLowerCase().split(/\s+/));
   const remove=furniture.has(tag)||attrs.some(value=>markers.has(value));
   if(!voids.has(tag)&&!match[0].endsWith('/>')){stack.push({tag,hidden:remove});if(remove)hidden++;}
  }
  if(!hidden)result+=' ';last=at+match[0].length;
 }
 // A truncated/malformed block must not hide potentially useful trailing facts.
 if(hidden)return html;
 result+=html.slice(last);
 return result;
}
