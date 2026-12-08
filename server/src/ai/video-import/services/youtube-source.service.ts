import { CHAT_VIDEO } from '../../config/chat-video.config.js';
import { validatePreparedVideoResult } from '../validators/video-job.validator.js';
import type { ClaimedVideoImportJob, YouTubeImportResult } from '../types/video-import-job.types.js';

/** Canonical YouTube source. OpenAI analysis downloads it through the existing
 * validated downloader before preparing frames; this step does not upload to R2. */
export function prepareYouTubeSource(job: ClaimedVideoImportJob): YouTubeImportResult {
  return validatePreparedVideoResult(job, {
    transport: 'youtube', canonicalUrl: job.canonicalUrl, videoId: job.videoId!, r2Key: null,
    analysisSeconds: CHAT_VIDEO.maxSeconds,
    metadata: { durationSeconds: null, sizeBytes: null, mimeType: null, width: null, height: null, hasAudio: null },
  }) as YouTubeImportResult;
}
