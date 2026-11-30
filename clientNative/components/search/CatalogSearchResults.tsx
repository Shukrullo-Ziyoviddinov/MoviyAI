import { FlatList, Keyboard, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MovieCard, MovieCardSkeleton } from '@/components/movie/MovieCard';
import { useCatalogSearch } from '@/src/hooks/useCatalogSearch';
import { useLanguageStore } from '@/src/stores/useLanguageStore';
import { useTheme } from '@/src/stores/useThemeStore';
import { SearchIcon } from '@/components/icons';

export function CatalogSearchResults({ query }: { query: string }) {
  const { items, loading, loaded, error, hasMore, approximate, search } = useCatalogSearch(query);
  const { colors } = useTheme(), { t } = useTranslation(), { width } = useWindowDimensions(), insets = useSafeAreaInsets();
  const language = useLanguageStore(state => state.language), columns = width >= 768 ? 4 : 3;
  const cardWidth = Math.max(1, Math.floor((width - insets.left - insets.right - 32 - (columns - 1) * 12) / columns));
  return <View style={{ flex: 1 }}><FlatList key={columns} style={{ flex: 1 }} data={items} numColumns={columns} keyExtractor={item => String(item.id)}
    columnWrapperStyle={{ gap: 12 }} contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 24) }}
    keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" initialNumToRender={12} maxToRenderPerBatch={12} windowSize={5}
    onEndReached={() => { if (loaded && hasMore && !error) search.loadMore(); }} onEndReachedThreshold={0.5}
    ListHeaderComponent={<View><Text style={{ fontSize: 18, fontWeight: '700', color: colors.text, marginBottom: 12 }}>{t('catalogSearch.results')}</Text>{approximate && items.length > 0 && <Text style={{ fontSize: 14, color: colors.textMuted, marginBottom: 12 }}>{t('catalogSearch.suggestion')}</Text>}</View>}
    renderItem={({ item }) => <MovieCard movie={item} language={language} width={cardWidth} onPress={() => { Keyboard.dismiss(); router.push(`/movie/${item.id}`); }} />}
    ListFooterComponent={<>
      {loading && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>{Array.from({ length: 12 }, (_, index) => <MovieCardSkeleton key={index} width={cardWidth} />)}</View>}
      {error && <View style={{ alignItems: 'center', paddingVertical: 20 }}><Text style={{ color: colors.textMuted }}>{t('catalogSearch.error')}</Text><Pressable onPress={search.retry} style={{ marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: colors.panelSoft }}><Text style={{ color: colors.text }}>{t('listing.retry')}</Text></Pressable></View>}
      {loaded && hasMore && !loading && !error && <Pressable onPress={search.loadMore} style={{ alignSelf: 'center', padding: 12 }}><Text style={{ color: colors.text }}>{t('listing.more')}</Text></Pressable>}
    </>} />
    {loaded && !loading && !items.length && !error && <View pointerEvents="none" accessibilityRole="text" style={{ position: 'absolute', top: 40, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 20, paddingVertical: 32 }}><SearchIcon size={52} color={colors.textMuted} /><Text style={{ color: colors.textMuted, maxWidth: 280, textAlign: 'center', fontSize: 15, lineHeight: 24, fontWeight: '500' }}>{t('catalogSearch.empty')}</Text></View>}
    </View>;
}
