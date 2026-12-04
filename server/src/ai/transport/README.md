# R2 video transport fallback

`google-video.transport.ts` wraps only the model request transport. The existing
model, system instruction, response schema, sampling metadata, search plan,
identity checks, checkpoints, catalogue and Shorts dispatch remain unchanged.

Requests initially use the original R2 URL. A provider HTTP 400 with a video
from our configured R2 bucket activates Files API once for that source. Images,
text-only requests, YouTube, Telegram relay and arbitrary external URLs are not
eligible. Other provider statuses use the existing retry policy.

`r2-video-source.ts` resolves generated `videoimport`/`chatvideo` keys and reads
them with the existing R2 SDK client. It never fetches arbitrary supplied URLs.
The file streams to an owned temporary workspace with the existing 80 MB limit,
declared/actual byte count and MIME checks. No original R2 object is altered.
`video-upload-gate.ts` limits copying/uploading/processing to two concurrent
fallbacks per process; stopped queue waiters are removed.

The Google file must become ACTIVE before inference. All remaining model calls
and automatic retries in this operation reuse its handle. Polling failures keep
the known handle, avoiding a second upload. The original overall/call deadlines
and stop signals cover preparation, polling and inference.

Local files are cleaned and the upload slot released after preparation, including
failures. Local deletion retries once; persistent errors log `local-cleanup-pending`
without hiding the original failure or invalidating successful inference.
On operation completion, failure or stop, known Google file handles are
deleted using an independent bounded cleanup signal. Deletion is tried twice;
a persistent provider cleanup failure is logged as `google-file-cleanup-pending`.
Files are not shared across separate chat requests or retained as durable cache.

Server diagnostics contain only bounded events, never signed source URLs or keys:
`files-fallback-started`, `files-fallback-ready`, `google-file-cleanup-pending`.
This fallback addresses video delivery errors; it does not bypass a failed movie
identity/evidence check or guarantee that Gemini identifies every film.
