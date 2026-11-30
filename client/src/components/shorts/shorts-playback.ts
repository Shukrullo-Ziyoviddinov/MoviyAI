export type ClipPosition = { time: number; paused: boolean };
export type TapStart = { x: number; y: number; time: number };
export function isShortTap(start: TapStart | null, x: number, y: number, now: number) {
  return !!start && now - start.time <= 400 && Math.hypot(x - start.x, y - start.y) <= 10;
}
export function seekShort(video: Pick<HTMLVideoElement, 'duration' | 'currentTime'>, time: number) {
  if (!Number.isFinite(video.duration) || video.duration <= 0 || !Number.isFinite(time)) return;
  video.currentTime = Math.max(0, Math.min(video.duration, time));
}
export function toggleShort(video: Pick<HTMLVideoElement, 'paused' | 'pause' | 'play'>) {
  if (video.paused) return video.play();
  video.pause();
  return Promise.resolve();
}
