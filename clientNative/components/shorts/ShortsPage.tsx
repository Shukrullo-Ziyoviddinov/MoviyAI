import { FlatList, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useShortsFeed } from '@/src/hooks/useShortsFeed';
import { useTheme } from '@/src/stores/useThemeStore';
import { useBottomNavOffset } from '@/components/nav/BottomNav';
import { MovieCardSkeleton } from '@/components/movie/MovieCard';
import { ShortCard } from './ShortCard';
export function ShortsPage() {
  const { items, loading, loaded, error, hasMore, feed } = useShortsFeed(), { width } = useWindowDimensions(), inset = useSafeAreaInsets(), bottom = useBottomNavOffset(), { colors } = useTheme(), { t } = useTranslation();
  const cardWidth = (width - 44) / 2;
  return <View style={{ flex: 1, backgroundColor: colors.bg }}><FlatList data={items} numColumns={2} keyExtractor={item => item.id} renderItem={({ item }) => <ShortCard item={item} width={cardWidth} />} columnWrapperStyle={{ gap: 12 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: inset.top + 12, paddingBottom: bottom + 12, gap: 12 }} initialNumToRender={6} maxToRenderPerBatch={4} windowSize={5} showsVerticalScrollIndicator={false} onEndReachedThreshold={0.4} onEndReached={() => { if (hasMore && !loading && !error) void feed.load('next'); }}
    ListFooterComponent={loading ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>{Array.from({ length: items.length ? 2 : 6 }, (_, i) => <MovieCardSkeleton key={i} width={cardWidth} />)}</View> : error ? <Pressable onPress={feed.retry} style={{ padding: 20 }}><Text style={{ color: colors.text, textAlign: 'center' }}>{t('listing.retry')}</Text></Pressable> : loaded && !items.length ? <Text style={{ color: colors.textMuted, padding: 32, textAlign: 'center' }}>{t('shorts.empty')}</Text> : null} /></View>;
}
