# OpenAI provider migration

All live AI calls now use OpenAI Responses (`gpt-6.2-sol`), configured by
`OPENAI_API_KEY`. Google GenAI is removed. OAuth Google login is unrelated.
Existing chat, search, catalogue and Shorts contracts are retained.
For video, `transport/openai-media-source.ts` streams the trusted original into
a bounded temporary workspace, extracts 12 chronological JPEG frames and optionally
transcribes audio with `gpt-transcribe`. Temporary files are deleted after
preparation; video bytes are never stored in MongoDB. Telegram originals remain
in Telegram. R2 chat and Shorts object ownership/deletion rules are unchanged.
The server now performs bounded local decoding: the old no-local-decoding video
transport described in historical notes below no longer applies. Preparation is
reused across model calls within one operation.

Provider conversion and strict-schema/stream handling live in
`services/openai-provider.ts`; shared text retries live in `services/openai.service.ts`.
API refusals/incomplete responses are errors, never successful movie results.
Serper remains the production web search provider; OpenAI hosted web search is
used only when explicitly enabled in the separate diagnostic script.

## Historical feature notes

# AI chat API

## Automatic YouTube video

Once an uploaded image has a supported film match, `movie-trailer.service.ts`
searches Serper `/videos` for a YouTube trailer. Matching studio-channel trailers
are preferred; a second search can select another video about the same film if
no studio trailer was found. A non-trailer is labelled as a related video. Exact
YouTube hosts/IDs are validated; explicit wrong years, obvious sequels, fake/fan
trailers and unrelated titles are rejected. Channel-name ranking is a preference,
not a verified-channel guarantee, and the UI does not claim verified official status.
The optional `movie.trailer` metadata is saved with the turn, along with its source
link; no video bytes pass through Render/R2. This adds at most two Serper requests
and no model calls. Search failure leaves the rest of the movie answer usable.

Web/native `MovieTrailer` components appear below posters and above the table.
Only a preview image is loaded initially. User interaction mounts the YouTube player;
playback is inline with fullscreen controls and an always-available Watch on YouTube
link. Player errors switch to an external-watch fallback. Actual embed availability
depends on the uploader and YouTube restrictions, and cannot be guaranteed by search.
Old conversations without video metadata are not searched again when opened.

## Image-based movie search

Web/native upload directly to R2: authenticated `POST /conversations/:id/uploads`
accepts `{requestId,images:[{hash,size,mimeType}]}` (SHA-256 hex, at most 3 images,
4 MB each / 8 MB total). It reserves owned object keys and returns five-minute
PUT URLs plus the exact headers to send. Clients PUT the raw file to R2, then
send JSON `{requestId,text,directImages:true}` to the messages endpoint.
The server checks R2 HEAD metadata and only 12 signature bytes using a range GET;
OpenAI receives signed R2 GET URLs through `fileData`, and fetches the image itself.
Restored-message retries reuse saved object keys without uploading again.
Conversation responses contain one-hour signed R2 URLs, so chat image bodies also
bypass Render. Open chats renew expiring links in the background.

Deployment: Cloudflare R2 → bucket → Settings → CORS Policy → JSON.
Merge `config/r2-chat-cors.example.json` with existing rules, preserving other
applications' origins/methods; adjust origins to the actual web deployment.
The browser needs PUT plus Content-Type/Cache-Control allowed. CORS does not make
objects public. Existing object-only R2 keys may not have permission to manage CORS.
The Express `CLIENT_ORIGIN` must separately include the web frontend origin.

`ai_chat_uploads` tracks reservations and expires abandoned uploads through the
cleanup worker after one hour. Records remain until R2 cleanup succeeds (no TTL).
Deleting a chat also deletes its reserved objects immediately; reservations stay
until expiry so late writes with an already-issued URL are cleaned again.

Saved-message POST requests accept `multipart/form-data`: `requestId`, `text`
and up to three files named `images`. Supported formats: JPEG, PNG, WebP;
4 MB per file and 8 MB combined. File signatures are checked before AI calls.
The existing JSON text-chat contract is unchanged. Videos are not enabled here.

Images route to `gpt-6.2-sol` for visual clues, then bounded Serper
web/localized-name searches, OpenAI source matching, and a poster search.
An inconclusive match asks for another frame instead of inventing a movie.
One successful lookup can use 3 OpenAI calls and up to 11 Serper searches before
portraits: identification, localized-name search, eight parallel fact searches, and posters.
Optional portraits add at most 10 searches (five fictional characters and five actors).
After identification, a sourced dossier includes release/production years, countries,
genres, runtime, age rating, spoiler-free plot, directors, up to five main actors/roles,
budget, worldwide grosses and IMDb/Kinopoisk ratings. `movie.details` keeps each
fact's value and supporting source links plus a server-generated `checkedAt` date.
Ratings additionally require a matching explicit score from their own official film
page in the search snippets; unsupported fields stay null and are omitted from the table.
Web/native render a separate two-column facts table with its own film-title header,
different column backgrounds, single-line values and horizontal scrolling. Table
gestures are isolated from the sidebar. Verified screenplay writers and premiere
dates are also extracted; a premiere day is never inferred from a release year.
New image answers automatically include a main-character section as well as plot
and cast prose. Character descriptions are sourced separately from actor credits;
missing descriptions are not invented. Plot/descriptions are explicitly translated
to the request language. Inline numeric citations are omitted from the prose/table;
fact and portrait source links remain in the Sources area. Older numeric citations
are hidden when displaying saved movie answers in updated clients.
The image pipeline's structured character/cast data drives 56 × 56 thumbnails,
tagged as character or actor to prevent mixing a voice actor with their character.
Both kinds load external HTTPS thumbnails directly and persist with the turn.
The answer is formatted in Uzbek, Russian or English with citations and a confirmation
question. Detail-search or extraction failure preserves identification and posters.
This only applies to uploaded-image identification; ordinary text chat is unchanged.
Catalog movie/actor writes remain deferred.
Poster failure does not discard a sourced identification.

User image files are stored in the existing R2 bucket under `chatimg/`.
MongoDB chat turns store only the object key, MIME type, size and hash, alongside
the search result. Movie/actor catalog collections are not written.
Images are served through one-hour signed R2 links; reopening a chat renews links.
The compatibility signed API image route redirects to R2 instead of proxying bytes.
The chat prefix is excluded from the public image-folder routes.
The bucket must prevent public access to chat objects if it also has a public domain.
Legacy MongoDB image bytes migrate to R2 when an image is viewed or retried;
the bytes are removed only after a successful upload.
Deleting a conversation removes its R2 images before deleting the turns.
Failed deletions retain a hidden tombstone and object references; a cleanup worker
retries on startup and every minute while the server is running.
Media requests have a longer lock/timeout than text requests.
Saved turns include `images` (private image paths) and optional `movie`
(title, supported localized names/year, source links, and poster URLs).

## Topic scope

Main-character sections in new saved answers can include optional `characterImages`
metadata (`label`, `imageUrl`, `sourceUrl`). After text generation, only a recognized
Uzbek/Russian/English main-character heading, one explicit film-title/year heading,
and explicit original character names trigger at most six parallel Serper image searches. Searches include
the film version; ambiguous versions, mismatched labels/years, or provider errors
leave the original text intact. Small HTTPS thumbnails are preferred and loaded
directly by web/native (56 × 56 next to the matching character description).
Results persist in chat turns and do not write to the movie/actor catalog.
This enrichment adds no model calls and up to six search credits to such answers;
ordinary answers incur no character-image calls. Existing saved answers are not
searched automatically when reopened.

`config/ai-policy.ts` supplies shared system instructions to both OpenAI text chat
and OpenAI media analysis. The assistant covers cinema, series, cinema-related
people/topics, Moviy AI usage and natural social exchanges. Unrelated tasks are
redirected toward movie/series discovery in the user's language. Greetings
include a natural invitation to find or choose a film. Product explanations use
the verified facts in this policy; update them when additional features ship.
No classifier model or additional search call is introduced for this policy.

## Saved conversations (web and native)

Send `Accept: text/event-stream` on the saved-message POST endpoint to receive
SSE `data:` JSON packets: `{type:"delta", text}`, then `{type:"done", data:conversation}`
after the answer is persisted, or `{type:"error", status, message}` on failure.
The stream is not compressed/buffered and sends keepalive comments while waiting.
Without that Accept header the existing JSON response is retained.
OpenAI generation uses its real streaming API for SSE requests; user/model storage
and retry IDs are unchanged. A disconnected client can reopen the saved conversation.

All endpoints below require the existing Bearer session and scope every query to
its owner. MongoDB creates `ai_conversations` (titles/ownership) and
`ai_chat_turns` (user message, answer, model, status) on first use.

- `GET /api/ai/conversations`: sidebar summaries, newest activity first.
- `POST /api/ai/conversations` with `{ "id": "UUID" }`: idempotently create a chat.
- `GET /api/ai/conversations/:id`: restore saved turns, including failed messages.
- `PATCH /api/ai/conversations/:id/pin` with `{ "pinned": true }` or `false`:
  persist the owner's pin state. List/detail responses include `pinned`;
  clients show pinned conversations separately, without duplicating list items.
- `DELETE /api/ai/conversations/:id`: delete the owner's saved turns and hide the
  conversation. A metadata-only tombstone (without title or message text) prevents
  delayed create requests from resurrecting it. Repeating deletion is safe;
  active generation returns 409 until finished.
- `POST /api/ai/conversations/:id/messages` with `{ "requestId": "UUID", "text": "..." }`:
  persist the user message, generate a reply, and persist the answer. Returns
  the saved conversation. Repeat the same request ID/text to retry safely.

Failed AI requests retain the user message. Completed requests replay their
saved result. Per-conversation locks prevent simultaneous generation; stale
processing turns become retryable after 90 seconds. The latest 15 completed
turns provide model context; the full saved conversation remains available to view.
Clients store only the selected conversation ID, separately for each user;
messages are restored from the server. New chat stays blank until the first message.
Messages previously held only in browser/app memory cannot be recovered after refresh.

Tests: run `npm run build` then `node tests/conversation.test.mjs` in `server`,
and `node tests/chat-session.test.cjs` in `client`. These use isolated repositories
and API doubles; they never modify production MongoDB.

## Legacy stateless chat endpoint

`POST /api/ai/chat` requires the existing Bearer access token.

Text requests use `application/json`:

```json
{"text":"Salom", "history":[{"role":"user","text":"Oldingi xabar"},{"role":"model","text":"Oldingi javob"}]}
```

Image/video requests use `multipart/form-data`: `text` (optional), `history`
(optional JSON array), and up to 3 files under the repeated `media` field.
Each file and the combined files must not exceed 15 MB. Supported MIME types:
JPEG, PNG, WebP, MP4, MPEG, QuickTime, WebM. Current checks validate declared
MIME types; content verification should be added before public media rollout.

Text is limited to 20,000 characters; history to 30 messages of 20,000 characters.
The endpoint accepts 10 requests per authenticated user per minute per server process.
For this legacy endpoint only, history is supplied by the caller and not stored.

Text-only requests use `gemma-4-26b-a4b-it`. The server serializes history and
the current message into a single user text part, labeled with User/AI roles.
The client request and response formats stay the same.
Any media routes the request to OpenAI, keeping native multi-message history.
There is no automatic model fallback, Serper invocation, or catalog write yet.

Success: `{ "ok": true, "data": { "role": "model", "text": "...", "model": "...", "usage": {} } }`.
Errors use `{ "ok": false, "error": "..." }` with 400 (input), 401 (auth),
413 (size), 415 (format), 429 (rate limit), or 502 (AI provider failure).

Age classification: a dedicated Kinopoisk age search prioritizes explicit 0+/6+/12+/16+/18+ values from the identified film page. Verified numeric values retain country RU and system Kinopoisk (displayed as e.g. 12+ (RU)). Conflicting or unsupported values stay null. MPAA labels are never converted into numeric ages.
# Serper result reuse

## Grounding video recognition

Short clips of at most 60 seconds request 2 fps; longer clips retain 1 fps.
The video clue schema puts timestamped moments and literal observations before
title hypotheses. The observation instruction separates scene period, actor
resemblance and generic genre from distinctive visible objects/actions. Candidate
verification (including the catalogue shortcut) inspects the video independently
of search rank/title guesses. There is no fixed film-specific rule or extra
mandatory recognition/search call. Denser sampling can increase OpenAI media
tokens; Serper cache and grouped enrichment are unchanged.

Video web discovery now starts with a title-free scene/dialogue query even when
the model marks an old title as certain. Separately reported medium/high actor
hypotheses can assist this query, but never establish identity. A second search
uses the plot of a source-supported web candidate, or an independent actor-free
semantic scene query when no candidate is supported, only when first verification
lacks support. Generic dubbed questions are not preferred over meaningful scene
concepts; successful first-pass recognition still needs one recognition search.
Verification must connect an in-range observed moment to a selected source's
verbatim snippet and explain a distinctive scene/plot relationship. Missing,
invented, actor-only or out-of-range evidence cannot publish a movie/Short.
The catalogue shortcut applies the same evidence rule to its stored synopsis.
Rechecks and interrupted operations use a new video checkpoint namespace so an
old unsupported verification cannot bypass these checks. Image/text flows retain
their existing contract. Real external accuracy still requires live video tests;
mock tests validate routing, evidence fences and the bounded search count only.

Use `node scripts/recognition-case-trial.mjs HTTPS_VIDEO_URL` for an opt-in live
recognition-only check. It runs the real clue/search/verification/recovery code,
records the external responses in `.qa-lens/recognition-case-latest.json`, and
bypasses presentation enrichment and all DB/R2/Shorts writes. Its temporary
Google Files upload and local downloader workspace are cleaned afterwards.
`--observe-only` stops before Serper and does not establish a movie identity.

## Rechecking a rejected recognition

The conversation message API accepts `recheckOf` (an owned completed request in
the same conversation). The new request stores that reference durably and appends
a new chronological response; retries/resumes retain the source. Original UI
uploads are signed for analysis without copying their R2 ownership to the new
turn. Published Telegram results resolve their private original prompt/media only
after matching both the profile and conversation; private input is not displayed
in the UI. Expired/deleted sources are not silently replaced by another video.

Rechecks start without the old model checkpoints or movie context and bypass the
catalogue recognition shortcut. A nested URL import inherits this policy and uses
the new request identity. The rejected title/year cannot be republished as a
successful correction. Rejected answers remain in history for context of the
user action but are excluded from subsequent AI conversation context. Existing catalogue movies remain. A source-fenced Shorts correction hides the
associated Short during reanalysis. The new turn carries a durable correction
outbox. A verified new identity waits for its catalogue ID, then updates that
same Short's movieId/title/description while preserving its ID, files and likes.
No independent correction copy is enqueued. An unconfirmed result soft-deletes
the Short and schedules its independent R2 assets for the existing cleanup worker.
Transient provider errors leave it hidden for retry; an abandoned analysis expires
after 15 minutes rather than holding media indefinitely.

Correction revisions and publication transactions fence older workers/results.
Repeated rejections trace owner-fenced turn ancestry to the original media and
remember rejected identities without including those titles in OpenAI prompts.
A chat/file deletion remains separate from the independent Shorts assets.

Poster discovery uses `moviePosterQuery` in brief replies, full dossiers and
catalogue enrichment. Equivalent first searches now share the same query and
options so the bounded Serper result cache can reuse them. Existing poster
payloads are retained; absent/failed posters still use the existing bounded
fallback and image validation. This does not bypass poster probes or R2 storage
checks, and cache reuse lasts only for its configured process-local lifetime.

Usage summaries (`[SERPER_USAGE]`, `event: summary`) count outgoing requests,
responses, reused results and provider-reported credits per stage and operation.
`exactCredits` is null if a request has no valid credit response; `credits` then
means only the known subtotal. Chat and asynchronous catalogue jobs emit separate
summaries (catalogue scope ID is its job ID); sum the matching job attempts when
comparing a chat plus its later catalogue work. These are process logs, not a
durable billing ledger or a claim about charges for failed network requests.

Movie fact research reads already discovered supported pages before searching for
missing provider URLs. It extracts all supported missing fields together before
considering an exact-page rating search. A complete first page incurs no extra
rating search. Indexed fallback remains available for missing ratings or empty
page text; sourced facts already present in the dossier are retained.

The shared Serper service reuses successful, nonempty public search/image/video
responses for ten minutes across chat and catalogue calls within one server process.
Keys include the endpoint, exact trimmed query, all options and API key identity;
queries, identity checks and provider payloads are unchanged. Empty results and
errors are never cached. The cache is capped at 300 entries / 16 MB and resets on
restart. Callers receive independent response objects; cancellation is checked
before a cached result is returned. In-flight requests are not shared, so stopping
one chat cannot cancel another user's search.

`[SERPER_USAGE]` logs outgoing requests, cache hits and provider-reported response
credits without logging search text, API keys or result URLs. Missing credit counts
are logged as null, never estimated. This reduces repeated identical requests;
distinct actor/image/dub searches still run under the existing search rules.
