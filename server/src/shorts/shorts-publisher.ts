import type { FramePrint } from './shorts-fingerprint.js';
import { sameShort } from './shorts-fingerprint.js';
export interface ShortCandidate { id: string; duration: number; frames: FramePrint[]; fingerprintVersion?: number }
/** The worker holds the database writer lease throughout this transaction.
 * Neither a catalogue document nor an R2 object is created for a duplicate.
 */
export async function publishUniqueShort(input: { hash: string; duration: number; movieId: number }, deps: {
  exact: (hash: string) => Promise<string | null>;
  fingerprint: () => Promise<FramePrint[]>;
  candidates: () => AsyncIterable<ShortCandidate>;
  write: (frames: FramePrint[]) => Promise<string>;
}) {
  const exact = await deps.exact(input.hash);
  if (exact) return { status: 'duplicate' as const, id: exact };
  const frames = await deps.fingerprint();
  for await (const other of deps.candidates()) {
    if (sameShort({ duration: input.duration, frames }, other)) return { status: 'duplicate' as const, id: other.id };
  }
  return { status: 'created' as const, id: await deps.write(frames) };
}
