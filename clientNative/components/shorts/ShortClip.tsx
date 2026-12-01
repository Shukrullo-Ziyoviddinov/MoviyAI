import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Animated, AppState, Pressable, ScrollView, Text, View } from 'react-native';
import WebView from 'react-native-webview';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { PlayIcon } from '@/components/icons';
import { refreshShort, type ShortVideo } from '@/src/api/shorts';
import { ShortsLoader } from './ShortsLoader';
import { ShortActions } from './ShortActions';
import { ShortMovieInfo } from './ShortMovieInfo';
import { ShortProgress } from './ShortProgress';
import { shortsVideoHtml } from './shorts-video-html';
import { ShortSoundButton } from './ShortSoundButton';
export type ClipPosition = { time: number; paused: boolean };
export function ShortClip({ item, active, height, muted, onMutedChange, memory, onExpandedChange }: { item: ShortVideo; active: boolean; height: number; muted: boolean; onMutedChange: (muted: boolean) => void; memory: Map<string, ClipPosition>; onExpandedChange?: (expanded: boolean) => void }) {
  const { t } = useTranslation(), inset = useSafeAreaInsets(), web = useRef<WebView>(null);
  const [source, setSource] = useState(item.videoUrl), [retry, setRetry] = useState(0), [failed, setFailed] = useState(false), [buffering, setBuffering] = useState(true);
  const [position, setPosition] = useState({ time: memory.get(item.id)?.time ?? 0, duration: item.duration, paused: memory.get(item.id)?.paused ?? false });
  const [expanded, setExpanded] = useState(false), [fullHeight, setFullHeight] = useState(40), [long, setLong] = useState(false), [collapsed, setCollapsed] = useState(''), descriptionHeight = useRef(new Animated.Value(40)).current;
  const attempts = useRef(0), recovering = useRef(false), alive = useRef(true);
  const screenFocused = useRef(false), activeRef = useRef(active); activeRef.current = active;
  const html = useMemo(() => {
    const saved = active ? memory.get(item.id) : undefined;
    return shortsVideoHtml(source, false, saved?.time ?? 0, saved?.paused ?? false);
  }, [source, item.id, memory, active]);
  const page = useMemo(() => ({ html, baseUrl: 'https://www.moviyai.uz' }), [html]);
  const command = (action: string, value?: number | boolean) => web.current?.injectJavaScript(`window.shortControl&&window.shortControl(${JSON.stringify(action)},${JSON.stringify(value ?? null)});true;`);
  useFocusEffect(useCallback(() => {
    screenFocused.current = true;
    if (activeRef.current) web.current?.injectJavaScript('window.shortControl&&window.shortControl("resume");true;');
    return () => { screenFocused.current = false; web.current?.injectJavaScript('window.shortControl&&window.shortControl("suspend");true;'); };
  }, []));
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { command('mute', muted); }, [muted]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', status => { command(status === 'active' && screenFocused.current && activeRef.current ? 'resume' : 'suspend'); });
    return () => subscription.remove();
  }, []);
  useEffect(() => { Animated.timing(descriptionHeight, { toValue: expanded ? Math.min(fullHeight, height * 0.4) : Math.min(fullHeight, 40), duration: 250, useNativeDriver: false }).start(); }, [expanded, fullHeight, height, descriptionHeight]);
  async function recover(manual = false) {
    if (recovering.current) return;
    if (!manual && attempts.current >= 1) { setFailed(true); setBuffering(false); return; }
    attempts.current++; recovering.current = true; setBuffering(true); setFailed(false);
    try {
      const next = await refreshShort(item.id);
      if (alive.current) { setSource(next.videoUrl); setRetry(value => value + 1); }
    } catch { if (alive.current) { setFailed(true); setBuffering(false); } }
    finally { recovering.current = false; }
  }
  return <View style={{ height, width: '100%', backgroundColor: '#000' }}>
    {active ? <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}><WebView ref={web} key={`${source}:${retry}`} source={page} style={{ flex: 1, backgroundColor: '#000' }} originWhitelist={['*']} injectedJavaScriptBeforeContentLoaded={`window.__shortMuted=${JSON.stringify(muted)};true;`} javaScriptEnabled allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false} allowsFullscreenVideo={false} scrollEnabled={false} bounces={false} setSupportMultipleWindows={false} onShouldStartLoadWithRequest={request => request.url === 'about:blank' || request.url === 'https://www.moviyai.uz/' || request.url === 'https://www.moviyai.uz'} onLoadStart={() => {setBuffering(true);setFailed(false);}} onLoadEnd={() => { command('mute', muted); if (!screenFocused.current || (AppState.currentState && AppState.currentState !== 'active')) command('suspend'); }} onError={() => void recover()} onContentProcessDidTerminate={() => void recover()} onRenderProcessGone={() => void recover()} onMessage={event => {
      try {
        const data = JSON.parse(event.nativeEvent.data);
        if (!Number.isFinite(data.time) || !Number.isFinite(data.duration) || typeof data.paused !== 'boolean') return;
        setPosition({ time: Math.max(0, data.time), duration: Math.max(0, data.duration), paused: data.paused });
        memory.set(item.id, { time: Math.max(0, data.time), paused: data.paused });
        if (data.type === 'waiting') setBuffering(true);
        if (data.type === 'playing' || data.type === 'paused') setBuffering(false);
        if (data.type === 'playing') setFailed(false);
        if (data.type === 'error') void recover();
      } catch { /* Ignore malformed bridge messages. */ }
    }} /></View> : <Image source={{ uri: item.thumbnailUrl }} contentFit="contain" style={{ position: 'absolute', inset: 0 }} />}
    <Pressable accessibilityRole="button" accessibilityLabel={t(position.paused ? 'shorts.play' : 'shorts.pause')} onPress={() => command('toggle')} style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
      {active && position.paused && !buffering && !failed && <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: '#0009', alignItems: 'center', justifyContent: 'center' }}><PlayIcon size={34} color="#fff" /></View>}
    </Pressable>
    {active && buffering && !failed && <ShortsLoader />}
    {active && <ShortActions key={item.id} item={item} />}
    {active && <ShortSoundButton muted={muted} onPress={() => onMutedChange(!muted)} />}
    {active && failed && <View style={{ position: 'absolute', top: '44%', left: 30, right: 30, backgroundColor: '#000d', padding: 16, borderRadius: 12 }}><Text style={{ color: '#fff', textAlign: 'center' }}>{t('shorts.playError')}</Text><Pressable onPress={() => void recover(true)} style={{ padding: 12 }}><Text style={{ color: '#fff', textAlign: 'center' }}>{t('listing.retry')}</Text></Pressable></View>}
    <LinearGradient colors={['transparent','#0008','#000e']} style={{ position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal:16, paddingTop:40, paddingBottom: Math.max(8, inset.bottom) }}>
      <ShortMovieInfo item={item} />
      {!!item.description && <View style={{ marginTop: 12 }}>
        <Text pointerEvents="none" onTextLayout={event => { const lines = event.nativeEvent.lines; setLong(lines.length > 2); if(lines.length>2){const prefix=lines.slice(0,2).map(line=>line.text).join('');const cut=prefix.slice(0,Math.max(0,prefix.length-t('shorts.more').length-3));const lastSpace=cut.lastIndexOf(' ');setCollapsed((lastSpace>cut.length*0.65?cut.slice(0,lastSpace):cut).trim());} setFullHeight(Math.max(20, lines.reduce((sum, line) => sum + line.height, 0))); }} style={{ position: 'absolute', opacity: 0, fontSize: 14, lineHeight: 20, color: '#fff', width: '100%' }}>{item.description}</Text>
        <Animated.View style={{ height: descriptionHeight, overflow: 'hidden' }}><ScrollView scrollEnabled={expanded} nestedScrollEnabled><Pressable onPress={() => { setExpanded(!expanded); onExpandedChange?.(!expanded); }}><Text numberOfLines={expanded ? undefined : 2} style={{ color: '#eee', fontSize: 14, lineHeight: 20 }}>{expanded || !long ? item.description : collapsed}{!expanded && long && <Text style={{ fontWeight: '700' }}> {t('shorts.more')}</Text>}</Text></Pressable></ScrollView></Animated.View>
      </View>}
      <ShortProgress time={position.time} duration={position.duration} seek={time => { setPosition(previous => ({ ...previous, time })); command('seek', time); }} />
    </LinearGradient>
  </View>;
}
