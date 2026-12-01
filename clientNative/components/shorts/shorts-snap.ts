/** A drag can settle on at most one neighbor, regardless of fling velocity. */
export function shortsSnapDirection(distance: number, velocity: number, height: number, previous: boolean, next: boolean): -1 | 0 | 1 {
  'worklet';
  const direction = distance < 0 ? 1 : -1;
  const threshold = Math.max(56, Math.min(140, height * 0.2));
  const flick = Math.abs(distance) >= 24 && Math.abs(velocity) >= 550 && Math.sign(velocity) === Math.sign(distance);
  return (direction === 1 ? next : previous) && (Math.abs(distance) >= threshold || flick) ? direction : 0;
}
