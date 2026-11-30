# Shorts

Independent module; existing chat recognition, chat/Telegram storage, stop/resume,
catalogue saving and user-media deletion keep their existing responsibilities.

## Flow

1. A successful video recognition with a supported source persists `shorts_jobs`.
   Unconfirmed results do not enqueue. This includes uploaded chat videos, Telegram
   videos, imported Instagram/TikTok files and YouTube video sources.
2. A background worker resolves the actual catalogue movie ID using the existing
   identity matcher. New films wait for catalogue saving; Shorts never invents IDs
   or creates an alternative film catalogue.
3. A single leased writer across server instances downloads/streams one clip into
   the existing bounded, owned video workspace. The existing 180-second / 80 MB
   validation and preparation code applies. YouTube requires an actual permitted
   download for Shorts, even when recognition used YouTube-native input.
4. Existing file hashes are checked first. FFmpeg then extracts at most 96 tiny
   luminance frames (normally one every two seconds; three samples for short clips).
   Versioned 64-bit dHashes and timestamps are compared only with that movie's
   stored fingerprints. Flat frames and static logos alone are not evidence.
   All sampled informative frames must match, in sequence, within conservative
   encoding/duration tolerance. Different sampled scenes are separate Shorts.
5. Only a new clip is uploaded under `shorts/<fileHash>/`. Its independent video
   and poster keys, `movieId`, title, description and fingerprints enter `shorts`.
   No Gemini calls are used for fingerprint extraction or comparison.

The job/lease records are bookkeeping, not duplicate public Shorts. The unique
file-hash index and distributed writer lease protect concurrent submissions.
Reserved object keys are persisted before uploading. Retry cleans incomplete
uploads; it preserves keys already referenced by a published Short. Restarted
work can reclaim expired processing jobs. Failed jobs retain a diagnostic code.

## Storage lifetime

Chat and Shorts never share an object key. Deleting chat/user uploads therefore
cannot delete a published Short. If the user deletes an R2 source while a Shorts
job still needs it, its physical deletion first transfers to the durable
`shorts_source_deletions` queue. Chat deletion succeeds normally and removes its
visible records; the independent queue retains the original key until copying
finishes, a duplicate is found, or the job terminally fails. A completed job holds
nothing, so ordinary deletion stays immediate. The Shorts worker drains that
exact source key immediately after completion/failure. A separate cleanup worker
checks due deletions every ten seconds, independently of long video processing
and its writer lease. Ordered, bounded batches prevent old held keys starving
ready deletions. Storage/DB failures retain the key and use bounded backoff;
repeating a successful S3 DELETE after a crash is safe.

If publication committed but its job-completion update did not, the matching
ready video/poster pair also releases source retention. On restart, that pair
recovers the job before any attempt to redownload the original. Partial uploads
without a ready Short do not count. Profile/settings attachment clearing, single
saved-conversation deletion and bulk conversation clearing all reach the same
guarded R2 deletion functions; their visible data can clear while the separate
source-deletion record keeps ownership of the later physical deletion.

Retention normally lasts at most 24 hours from enqueue (legacy jobs use their
creation timestamp). An already live copy lease is allowed to finish first;
expired abandoned work is failed before its source is released. Neither chat
images nor `shorts/` public assets enter this source-deletion namespace. Missing
external Telegram/YouTube/social media can still fail a job, but cannot publish
a Short with a missing independent video object.

Jobs contain stable source descriptors, not expired signed URLs or Telegram bot
tokens. Telegram files are read using their current file ID; its ordinary chat
media still stays in Telegram. No original chat media is exposed by the API.

Telegram Instagram/TikTok URLs are text links, not Telegram-stored attachments.
Their existing importer temporarily uses `videoimport/` in R2. Once a separate
Short is ready and recognition is durably completed with no live lease, the
Shorts worker releases this Telegram-owned temporary import copy. Cleanup has
its own pending flag and backoff. Source identity metadata and the cached answer
are retained, so existing result reopening/retries do not redownload the file.
User-owned UI chat uploads/imports are excluded and retain their old lifecycle.

## API and web

- `GET /api/shorts`: bounded public card feed, cursor pagination.
- `GET /api/shorts?around=<id>`: bounded context around the selected clip.
- `direction=previous&cursor=<id>`: earlier clips without offset paging.
- `GET /api/shorts/:id`: refreshed signed playback/thumbnail URLs.
- `/shorts`: web grid, lazy thumbnails; `/shorts/[id]`: vertical player.
- Wheel momentum/swipe/arrow input advances one clip per gesture. Only the active
  player plays; adjacent clips are paused and the view settles on a whole clip.

## Admin management

The admin app exposes `/shorts` through its sidebar. Protected
`GET /api/admin/shorts`, `PATCH /api/admin/shorts/:id` and
`DELETE /api/admin/shorts/:id` require an existing admin-gate Bearer session.
Listing is bounded/cursor-based and includes the linked movie card. Edit accepts
only title, description and an existing catalogue `movieId`; users cannot supply
storage keys, replace fingerprints or alter the original chat file.

Confirmed deletion tombstones the Short immediately, hiding it from public and
admin lists. A dedicated cleanup worker removes only the matching
`shorts/<fileHash>/video.*` and `poster.jpg`, retrying partial R2/DB failures.
Keep the private tombstone/fingerprint to prevent automatic recognition retries
from republishing an intentionally deleted clip. Publication recovery and source
cleanup also recognize this prior publication; deleting a Short does not leave
its original-source deletion stuck. Chat media and catalogue movies are untouched.

## Shorts likes

`shorts.likeCount` stores each clip's own count, independently of `movieId`.
`shorts_likes` has a unique `(shortId, userId)` index; authenticated users can
like/unlike once per clip. `GET /api/shorts/:id/like` returns the count and the
optional authenticated viewer's state. `PUT` to the same route accepts only
`{ liked: boolean }`, deriving user identity from the existing auth session.
An idempotent MongoDB transaction updates the user record and clip counter
together, using the same replica-set transaction support as the catalogue.
Deleted Shorts reject mutations. No counter or other user's ID is client-writable.
The active player refreshes counts on focus/every 30 seconds, keeps optimistic
changes separate from stale reads, and retries safely after network failures.

## Manual uploads and deployment

The player bookmark uses the existing movie wishlist, keyed by authenticated
`userId` and the clip's numeric `movieId`, never by `shortId`. An already saved
movie activates the bookmark on every clip linked to that film. Authenticated
`PUT /api/wishlist/:movieId` accepts `{ saved: boolean }`; repeat saves are
idempotent and keep one wishlist row. The Next proxy forwards only numeric
movie PUT paths. Successful changes notify mounted wishlist/count views.

Manual creation is available in admin Home → Amallar → Shorts qo‘shish.
Protected `POST /api/admin/shorts/uploads` reserves a random private staging key
for an existing catalogue movie, title and description (MP4/WebM/MOV, <=80 MB).
The browser PUTs directly to its final random `shorts/<reservation>/video.*`
R2 key with a five-minute signed URL. `POST /uploads/:id/complete` confirms the
PUT arrived and publishes immediately, without downloading, copying, decoding,
frame extraction, duplicate queries, AI or the background recognition queue.
The same video can be manually added multiple times; retrying the same upload
completion still creates only one Short. Manual fingerprints have version 0
and empty frames; the selected movie poster is used as its cover. Browser
metadata supplies duration without rejecting the video on its duration.
Only abandoned unpublished uploads are cleaned after the reservation expires,
with durable retry/backoff; published video objects remain until admin deletion.
Legacy staging jobs retain their existing recovery/cleanup compatibility.
AI-created Shorts retain their original analysis, duplicate checks and limits.
Chat/Telegram sources and public Shorts have independent lifetimes.
R2 CORS must allow the admin origin and PUT/Content-Type,
as for the existing direct chat uploads. No new environment key is needed.

Reuse existing MongoDB, R2 bucket/credentials, FFmpeg/ffprobe and video downloader
configuration. `VIDEO_FFMPEG_PATH` / `VIDEO_FFPROBE_PATH` must refer to executables
available in Render if they are not on PATH. No new npm dependency is needed.
The worker starts with the server. New indexes are awaited before publication.
Native UI is intentionally not implemented in this change.

Only new recognition events enqueue automatically. Existing chat results are not
retroactively published. Deployment verification still needs a real successful
recognition, catalogue resolution, independent R2 upload and playback. Platform
download restrictions remain possible. Fingerprints are conservative heuristics,
not proof of exact visual identity or detection of every crop/overlay/short edit.

Focused tests: `node --test tests/shorts.test.mjs` after TypeScript compilation.
Real local FFmpeg fixture: set `SHORTS_MEDIA_TEST=1` and run
`node --test tests/shorts-media.test.mjs`; this test does not touch MongoDB or R2.
