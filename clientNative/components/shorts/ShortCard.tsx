import { memo, useState } from 'react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { MovieCardSkeleton } from '@/components/movie/MovieCard';
import { resolveMoviePoster } from '@/src/utils/moviePosters';
import { refreshShort, type ShortVideo } from '@/src/api/shorts';
import { useTheme } from '@/src/stores/useThemeStore';
export const ShortCard = memo(function ShortCard({ item, width, home = false }: { item: ShortVideo; width: number; home?: boolean }) {
  const { colors } = useTheme();
  const [cover, setCover] = useState(item.thumbnailUrl), [ready, setReady] = useState(false), [retried, setRetried] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={item.title} onPress={() => router.push({ pathname: '/shorts/[id]', params: { id: item.id, from: home ? 'home' : 'shorts' } })} style={{ width }}>
    <View style={{ width, height: width * 1.3, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.panelSoft }}>
      {!ready && <View pointerEvents="none" style={{ position: 'absolute' }}><MovieCardSkeleton width={width} /></View>}
      <Image source={cover ? { uri: cover } : resolveMoviePoster(item.movie?.homeImgPoster)} recyclingKey={item.id} contentFit="cover" style={{ width: '100%', height: '100%' }} onLoad={() => setReady(true)} onError={() => {
        if (retried) { setCover(''); setReady(true); return; }
        setRetried(true); void refreshShort(item.id).then(next => { if (next.thumbnailUrl === cover) { setCover(''); setReady(true); } else setCover(next.thumbnailUrl); }).catch(() => { setCover(''); setReady(true); });
      }} />
    </View>
    <Text numberOfLines={1} style={{ color: colors.text, fontSize: 15, fontWeight: '600', marginTop: 8, height: 22 }}>{item.title}</Text>
  </Pressable>;
});
