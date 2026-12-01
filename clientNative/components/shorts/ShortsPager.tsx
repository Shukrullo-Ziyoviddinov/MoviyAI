import { useCallback, useLayoutEffect, type ReactNode } from 'react';
import { useFocusEffect } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { ShortVideo } from '@/src/api/shorts';
import { shortsSnapDirection } from './shorts-snap';

function Slot({ index, height, position, children }: { index: number; height: number; position: SharedValue<number>; children: ReactNode }) {
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: index * height - position.value }] }));
  return <Animated.View style={[StyleSheet.absoluteFill, { height }, style]}>{children}</Animated.View>;
}

export function ShortsPager({ items, index, height, bottomInset, expanded, onSelect, renderItem }: {
  items: ShortVideo[]; index: number; height: number; bottomInset: number; expanded: boolean;
  onSelect: (index: number) => void; renderItem: (item: ShortVideo, index: number) => ReactNode;
}) {
  const position = useSharedValue(index * height), locked = useSharedValue(false);
  useLayoutEffect(() => {
    cancelAnimation(position); position.value = index * height; locked.value = false;
    return () => cancelAnimation(position);
  }, [index, height, position, locked]);
  useFocusEffect(useCallback(() => {
    position.value = index * height; locked.value = false;
    return () => cancelAnimation(position);
  }, [index, height, position, locked]));
  const previous = index > 0, next = index < items.length - 1;
  const pan = Gesture.Pan().maxPointers(1).activeOffsetY([-8, 8]).failOffsetX([-24, 24])
    .onTouchesDown((event, manager) => {
      const touch = event.allTouches[0];
      // Seeking and expanded text scrolling own their gestures, not the pager.
      if (locked.value || !touch || touch.y >= height - bottomInset - 36 || expanded && touch.y > height * 0.5) manager.fail();
    })
    .onUpdate(event => {
      const delta = Math.max(-height, Math.min(height, event.translationY));
      const available = delta < 0 ? next : previous;
      position.value = index * height - (available ? delta : delta * 0.18);
    })
    .onEnd(event => {
      const direction = shortsSnapDirection(event.translationY, event.velocityY, height, previous, next);
      const target = index + direction;
      locked.value = true;
      position.value = withTiming(target * height, { duration: 350, easing: Easing.out(Easing.cubic) }, finished => {
        if (!finished) { locked.value = false; return; }
        if (direction) scheduleOnRN(onSelect, target);
        else locked.value = false;
      });
    })
    .onFinalize((_event, success) => {
      if (!success && !locked.value) position.value = withTiming(index * height, { duration: 250 });
    });
  return <GestureDetector gesture={pan}><View collapsable={false} style={{ flex: 1, overflow: 'hidden' }}>{items.map((item, slot) => Math.abs(slot - index) <= 1 && <Slot key={item.id} index={slot} height={height} position={position}>{renderItem(item, slot)}</Slot>)}</View></GestureDetector>;
}
