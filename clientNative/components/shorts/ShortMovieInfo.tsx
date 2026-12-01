import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useLanguageStore } from '@/src/stores/useLanguageStore';
import { displayMovieRating, displayMovieTitle } from '@/src/utils/movieDisplay';
import { resolveMoviePoster } from '@/src/utils/moviePosters';
import type { ShortVideo } from '@/src/api/shorts';
export function ShortMovieInfo({ item }: { item: ShortVideo }) {
  const language = useLanguageStore(s => s.language), { t } = useTranslation(), rating = displayMovieRating(item.movie ?? {});
  const open = () => router.push({ pathname: '/movie/[id]', params: { id: String(item.movieId) } });
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
    <Pressable onPress={open} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Image source={resolveMoviePoster(item.movie?.homeImgPoster) ?? { uri: item.thumbnailUrl }} contentFit="cover" style={{ width: 43, height: 62, borderRadius: 6 }} />
      <View style={{ flex: 1 }}><Text numberOfLines={2} style={{ color: '#fff', fontSize: 15, lineHeight: 20, fontWeight: '600' }}>{item.movie ? displayMovieTitle(item.movie, language) : item.title}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 4 }}><Text numberOfLines={1} style={{ flexShrink: 1, color: '#bbb', fontSize: 11 }}>{item.movie?.genre?.[language === 'ru' ? 'ru' : 'uz']?.join(' · ')}</Text>
          {rating.value != null && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Image source={rating.label === 'IMDb' ? require('../../assets/images/imdbnew.png') : require('../../assets/images/kinopoisk.jpg')} contentFit="contain" style={{ width: 24, height: 14 }} /><Text style={{ color: '#fff', fontSize: 11, fontWeight: '600' }}>{rating.value.toFixed(1)}</Text></View>}
        </View>
      </View>
    </Pressable>
    <Pressable onPress={open} style={{ backgroundColor: '#1e4fd6', paddingHorizontal: 14, paddingVertical: 12, borderRadius: 40 }}><Text style={{ color: '#fff', fontWeight: '600', fontSize: 12 }}>{t('movie.watch')}</Text></Pressable>
  </View>;
}
