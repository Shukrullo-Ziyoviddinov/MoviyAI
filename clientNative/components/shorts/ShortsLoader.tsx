import { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { useTranslation } from 'react-i18next';
export function ShortsLoader() {
  const { t } = useTranslation();
  const values = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  useEffect(() => {
    const loops = values.map((value, i) => Animated.loop(Animated.sequence([Animated.delay(i * 140), Animated.timing(value, { toValue: -7, duration: 220, useNativeDriver: true }), Animated.timing(value, { toValue: 0, duration: 220, useNativeDriver: true }), Animated.delay(420 - i * 140)])));
    loops.forEach(loop => loop.start()); return () => loops.forEach(loop => loop.stop());
  }, [values]);
  return <View pointerEvents="none" accessibilityLabel={t('common.loading')} style={{ position: 'absolute', left: 0, right: 0, top: '48%', flexDirection: 'row', justifyContent: 'center', gap: 8 }}>{values.map((value, i) => <Animated.View key={i} style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#eee', transform: [{ translateY: value }] }} />)}</View>;
}
