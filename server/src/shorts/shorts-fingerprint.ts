export interface FramePrint { time: number; hash: string }
export interface VideoPrint { duration: number; frames: FramePrint[]; fingerprintVersion?: number }
/** 9x8 luminance -> 64-bit difference hash. Flat/black frames are not evidence. */
export function frameHash(pixels: Uint8Array): string | null {
  if (pixels.length !== 72) throw Error('SHORTS_FRAME_SIZE');
  if (Math.max(...pixels) - Math.min(...pixels) < 18) return null;
  let bits = 0n;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits = (bits << 1n) | BigInt(pixels[y * 9 + x] > pixels[y * 9 + x + 1] ? 1 : 0);
  return bits.toString(16).padStart(16, '0');
}
export function hashDistance(a: string, b: string) {
  if (!/^[a-f0-9]{16}$/.test(a) || !/^[a-f0-9]{16}$/.test(b)) return 64;
  let bits = BigInt(`0x${a}`) ^ BigInt(`0x${b}`), count = 0;
  while (bits) { bits &= bits - 1n; count++; } return count;
}
/** Conservative whole-clip comparison: a shared logo/one scene is insufficient. */
export function sameShort(a: VideoPrint, b: VideoPrint) {
  if (![a, b].every(video => Number.isFinite(video.duration) && video.duration > 0 && Array.isArray(video.frames) && video.frames.length <= 96
    && video.frames.every((frame, i) => frame && /^[a-f0-9]{16}$/.test(frame.hash) && Number.isFinite(frame.time) && frame.time >= 0
      && frame.time <= video.duration && (i === 0 || frame.time > video.frames[i - 1].time)))) return false;
  if ((a.fingerprintVersion ?? 1) !== (b.fingerprintVersion ?? 1) || Math.abs(a.duration - b.duration) > Math.max(0.6, Math.min(a.duration, b.duration) * 0.03)) return false;
  if (a.frames.length < 3 || b.frames.length < 3) return false;
  // A static logo/title card alone must not establish whole-video identity.
  if (![a, b].every(video => video.frames.some(frame => hashDistance(frame.hash, video.frames[0].hash) > 0))) return false;
  for (const offset of [0, -0.5, 0.5]) {
    let matched = 0, previous = -1;
    for (const frame of a.frames) {
      const index = b.frames.findIndex((other, i) => i > previous && Math.abs(other.time - frame.time - offset) <= 0.6 && hashDistance(frame.hash, other.hash) <= 6);
      if (index >= 0) { previous = index; matched++; }
    }
    if (matched === Math.max(a.frames.length, b.frames.length)) return true;
  }
  return false;
}
