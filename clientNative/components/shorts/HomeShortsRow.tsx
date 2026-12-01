import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ChevronRightIcon } from '@/components/icons';
import { MovieCardSkeleton } from '@/components/movie/MovieCard';
import { fetchShorts, type ShortVideo } from '@/src/api/shorts';
import { useTheme } from '@/src/stores/useThemeStore';
import { ShortCard } from './ShortCard';
export function HomeShortsRow() {
  const [items, setItems] = useState<ShortVideo[] | null>(null), [error, setError] = useState(false), [retry, setRetry] = useState(0), { width } = useWindowDimensions(), { colors } = useTheme(), { t } = useTranslation();
  const cardWidth = Math.round(width * 0.39);
  useFocusEffect(useCallback(() => {
    let alive = true, pending = false; const controller = new AbortController();
    async function refresh() {
      if (pending) return; pending = true;
      try { const page = await fetchShorts({ limit: '7' }, controller.signal); if (alive) { setItems(page.items); setError(false); } }
      catch { if (alive && !controller.signal.aborted) setError(true); }
      finally { pending = false; }
    }
    void refresh(); const timer = setInterval(() => void refresh(), 60000);
    return () => { alive = false; controller.abort(); clearInterval(timer); };
  }, [retry]));
  if (items?.length === 0) return null;
  return <View style={{ marginBottom: 18 }}>
    <Pressable onPress={() => router.push('/shorts')} style={{ paddingHorizontal: 16, marginBottom: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{t('shorts.title')}</Text><ChevronRightIcon size={22} color={colors.text} /></Pressable>
    {items ? <FlatList horizontal data={items} keyExtractor={item => item.id} renderItem={({ item }) => <ShortCard item={item} width={cardWidth} home />} contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }} showsHorizontalScrollIndicator={false} initialNumToRender={3} maxToRenderPerBatch={2} windowSize={3} /> : error ? <Pressable onPress={() => setRetry(value => value + 1)} style={{ padding: 16 }}><Text style={{ color: colors.text }}>{t('listing.retry')}</Text></Pressable> : <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 16 }}>{[0, 1, 2].map(i => <MovieCardSkeleton key={i} width={cardWidth} />)}</View>}
  </View>;
}
