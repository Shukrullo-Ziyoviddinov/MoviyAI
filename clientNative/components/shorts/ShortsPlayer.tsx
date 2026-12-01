import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { CloseIcon } from '@/components/icons';
import { useShortsFeed } from '@/src/hooks/useShortsFeed';
import { useSideMenuStore } from '@/src/stores/useSideMenuStore';
import { ShortClip, type ClipPosition } from './ShortClip';
import { ShortsLoader } from './ShortsLoader';
import { ShortsPager } from './ShortsPager';
export function ShortsPlayer({ id, from }: { id: string; from?: string }) {
  const { items, loading, error, hasMore, hasPrevious, feed } = useShortsFeed(id), inset = useSafeAreaInsets(), { t } = useTranslation();
  const [height, setHeight] = useState(0), [activeId, setActiveId] = useState(id), [focused, setFocused] = useState(false), [muted, setMuted] = useState(false);
  const memory = useRef(new Map<string, ClipPosition>()).current;
  const [descriptions, setDescriptions] = useState<Record<string, boolean>>({});
  useFocusEffect(useCallback(() => {
    setFocused(true); useSideMenuStore.getState().suspendGestures();
    return () => { setFocused(false); useSideMenuStore.getState().resumeGestures(); };
  }, []));
  const index = Math.max(0, items.findIndex(item => item.id === activeId));
  useEffect(() => {
    if (!focused || loading || error || !items.length) return;
    if (index <= 1 && hasPrevious) void feed.load('previous');
    else if (index >= items.length - 3 && hasMore) void feed.load('next');
  }, [focused, loading, error, index, items.length, hasPrevious, hasMore, feed]);
  return <View style={{ flex: 1, backgroundColor: '#000' }} onLayout={event => setHeight(event.nativeEvent.layout.height)}>
    {!!height && !!items.length && <ShortsPager items={items} index={index} height={height} bottomInset={Math.max(8, inset.bottom)} expanded={!!descriptions[activeId]} onSelect={selected => { const item = items[selected]; if (item) setActiveId(item.id); }} renderItem={(item, slot) => <ShortClip item={item} height={height} active={focused && slot === index} memory={memory} muted={muted} onMutedChange={setMuted} onExpandedChange={expanded => setDescriptions(previous => ({ ...previous, [item.id]: expanded }))} />} />}
    {loading && !items.length && <ShortsLoader />}
    {error && <Pressable onPress={feed.retry} style={{ position: 'absolute', top: '50%', alignSelf: 'center', backgroundColor: '#222', borderRadius: 12, padding: 16 }}><Text style={{color:'#fff'}}>{t('listing.retry')}</Text></Pressable>}
    <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={() => { if (router.canGoBack()) router.back(); else router.replace(from === 'home' ? '/home' : '/shorts'); }} style={{ position: 'absolute', left: 12, top: inset.top + 12, backgroundColor: '#0009', borderRadius: 30, padding: 10 }}><CloseIcon size={24} color="#fff" /></Pressable>
  </View>;
}
