function scriptValue(value: unknown) { return JSON.stringify(value).replace(/</g, '\\u003c'); }
export function shortsVideoHtml(url: string, muted: boolean, time = 0, paused = false) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw Error('SHORT_VIDEO_URL');
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><style>html,body{margin:0;width:100%;height:100%;background:#000;overflow:hidden}video{width:100%;height:100%;object-fit:contain}</style></head><body><video id="v" playsinline webkit-playsinline loop preload="auto"></video><script>
var v=document.getElementById('v'),manual=${scriptValue(paused)},suspended=false,last=Date.now(),reported=false;
function send(type){window.ReactNativeWebView.postMessage(JSON.stringify({type:type,time:v.currentTime||0,duration:Number.isFinite(v.duration)?v.duration:0,paused:manual||(!suspended&&v.paused)}));}
v.muted=typeof window.__shortMuted==='boolean'?window.__shortMuted:${scriptValue(muted)};v.src=${scriptValue(url)};
function play(){v.play().catch(function(){send('paused');});}
v.addEventListener('loadedmetadata',function(){if(${scriptValue(time)}>0&&${scriptValue(time)}<v.duration)v.currentTime=${scriptValue(time)};if(!manual&&!suspended)play();else send('paused');});
v.addEventListener('canplay',function(){last=Date.now();if(!manual&&!suspended)play();});
v.addEventListener('playing',function(){reported=false;last=Date.now();send('playing');});
v.addEventListener('waiting',function(){send('waiting');});
v.addEventListener('pause',function(){send('paused');});
v.addEventListener('error',function(){if(!reported){reported=true;send('error');}});
v.addEventListener('timeupdate',function(){last=Date.now();});
setInterval(function(){send('time');if(!manual&&!suspended&&v.readyState<3&&Date.now()-last>15000&&!reported){reported=true;send('error');}},500);
window.shortControl=function(action,value){if(action==='toggle'){manual=!v.paused;if(manual)v.pause();else play();}if(action==='mute')v.muted=!!value;if(action==='pause'){manual=true;v.pause();}if(action==='suspend'){suspended=true;v.pause();}if(action==='resume'){suspended=false;last=Date.now();if(!manual)play();}if(action==='seek'&&Number.isFinite(value)&&Number.isFinite(v.duration)){v.currentTime=Math.max(0,Math.min(v.duration,value));send('time');}};
</script></body></html>`;
}
