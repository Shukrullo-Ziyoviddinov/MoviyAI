import { useRef, useState } from 'react';
import { View } from 'react-native';
export function ShortProgress({ time, duration, seek }: { time: number; duration: number; seek: (time: number) => void }) {
  const [width, setWidth] = useState(0), dragging = useRef(false);
  const update = (x: number) => { if (width > 0 && duration > 0) seek(Math.max(0, Math.min(1, x / width)) * duration); };
  return <View accessibilityRole="adjustable" accessibilityLabel="Video" accessibilityValue={{ min: 0, max: duration, now: Math.min(time, duration) }} accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={event => seek(Math.max(0, Math.min(duration, time + (event.nativeEvent.actionName === 'increment' ? 5 : -5))))} onLayout={event => setWidth(event.nativeEvent.layout.width)} onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderGrant={event => { dragging.current = true; update(event.nativeEvent.locationX); }} onResponderMove={event => { if (dragging.current) update(event.nativeEvent.locationX); }} onResponderRelease={event => { update(event.nativeEvent.locationX); dragging.current = false; }} onResponderTerminate={() => { dragging.current = false; }} onResponderTerminationRequest={() => false} style={{ height: 30, justifyContent: 'center', marginTop: 6 }}>
    <View pointerEvents="none" style={{ height: 5, backgroundColor: '#666', borderRadius: 4, overflow: 'hidden' }}><View style={{ height: 5, width: `${duration > 0 ? Math.min(100, time / duration * 100) : 0}%`, backgroundColor: '#fff', borderRadius: 4 }} /></View>
  </View>;
}
