import { Pressable } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
export function ShortSoundButton({ muted, onPress }: { muted: boolean; onPress: () => void }) {
  const inset = useSafeAreaInsets(), { t } = useTranslation();
  return <Pressable accessibilityRole="button" accessibilityLabel={t(muted ? 'shorts.unmute' : 'shorts.mute')} onPress={onPress} style={{ position: 'absolute', top: inset.top + 12, right: 16, padding: 10, borderRadius: 30, backgroundColor: '#0008' }}><Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><Path d="M11 5 6 9H3v6h3l5 4V5Z" />{muted ? <Path d="m16 9 5 6m0-6-5 6" /> : <><Path d="M15 8a6 6 0 0 1 0 8" /><Path d="M18 5a10 10 0 0 1 0 14" /></>}</Svg></Pressable>;
}
