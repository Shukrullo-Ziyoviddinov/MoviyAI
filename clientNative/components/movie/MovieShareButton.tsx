import { useRef } from 'react';
import { Alert, Platform, Pressable, Share, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ShareIcon } from '@/components/icons';
import { useTheme } from '@/src/stores/useThemeStore';
export function MovieShareButton({ id, title, style }: { id: number; title: string; style?: StyleProp<ViewStyle> }) {
  const { t } = useTranslation(), { colors } = useTheme(), busy = useRef(false);
  async function share() {
    if (busy.current) return;
    busy.current = true;
    try {
      if (!Number.isSafeInteger(id) || id <= 0) throw Error('Invalid movie ID');
      const url = `https://www.moviyai.uz/movie/${id}`;
      await Share.share(Platform.OS === 'ios' ? { title, message: title, url } : { title, message: `${title}\n${url}` });
    } catch { Alert.alert(t('common.error'), t('shorts.shareError')); }
    finally { busy.current = false; }
  }
  return <Pressable accessibilityRole="button" accessibilityLabel={t('shorts.shareLabel')} onPress={() => void share()} style={[style, { backgroundColor: colors.panelSoft, borderColor: colors.borderSoft }]}><ShareIcon size={18} color={colors.icon} /></Pressable>;
}
