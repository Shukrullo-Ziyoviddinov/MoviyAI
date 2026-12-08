# AI cost routing and usage records

Image/video identification, scene discovery and independent identity verification
keep `gpt-6.2-sol`, the same prompts and twelve-frame sampling. Text chat also
keeps Sol. Supporting translations, titles, catalogue/actor facts and watch-page
verification use `gpt-6-luna` with reasoning disabled. Structured schemas, sourced
fact checks and duplicate/movie/actor matching still apply. There is no automatic
fallback to the expensive model on helper failure.

Identical successful helper requests share an operation-local promise, including
parallel requests. Failed requests are evicted; nothing is shared across users,
operations or corrections. Existing recognition checkpoints are unchanged. Page
extractors receive completion markers for existing facts and compact cast/director
identity anchors instead of the whole translated plot and nested source lists;
original values/citations stay in server state and new evidence is unchanged.
Text-only dub-page verification no longer repeats the identical request as a
visual fallback when there were no visual inputs to begin with.

`[AI_USAGE]` logs and `ai_usage_records` MongoDB records contain per-call model,
stage, input/output/cached/reasoning tokens and estimated USD. They contain no
prompts, images, transcripts, API keys or signed URLs. Chat, catalogue attempts
and actor backfills have separate run IDs; their summaries share a movie key
(normalized original title + year). Different retries add real spending rather
than overwriting a previous attempt. Movie IDs are included when available.
Multi-movie recommendation calls stay shared rather than double-counting the
same tokens for every recommended movie. `scopeId` identifies the request/job.

Audio duration is estimated from the bounded analysed clip duration. Output
tokens already include reasoning tokens: reasoning is not added a second time.
Standard list rates are dated 2026-12-08. Responses requests explicitly use the
default service tier. Cached reads and long-context rates are distinguished;
cache-write pricing, taxes, credits, discounts and subscription benefits can
make the final invoice different. An interrupted request without returned usage
has `estimatedUsd: null`; its summary is `incomplete`, never an asserted zero
bill. Reconcile those records against OpenAI Usage. Historical spending before
this instrumentation cannot be reconstructed from these records.

Accounting failure does not discard a successful chat result. Logs remain the
fallback if MongoDB is unavailable. A server crash before a summary is flushed
can leave per-call records without a summary; those also require reconciliation.
Late optional tasks may finish after their parent summary: per-call records are
the primary audit trail, summaries are convenient views, not billing truth.

Read-only report after build:

```
node scripts/ai-usage-report.mjs --days=7
```

The report sums per-call records, joined to chat/background summaries for movie
identity, including retries and calls which finish after a summary is flushed.
The actual percentage saved depends on how much of a request is supporting work;
the film identification portion is intentionally unchanged.

Supporting evidence optimization:

- A local dub lookup and its alias recovery share page downloads. Verification
  decisions are cached per page content, film identity and reference media, not
  per search query. Overlapping concurrent batches share in-flight decisions.
  A new alias/year/evidence invalidates decisions; provider failures and omitted
  response indices remain retryable. Nothing is shared across user requests.
- Dub prompts include identity, cast/roles, directors and synopsis, rather than
  serializing the whole movie dossier, posters and nested source lists again.
- Explicit navigation, adverts, comments and related-content HTML blocks are
  removed before existing length limits. Film prose, factual sidebars and raw
  JSON-LD used for local parsing remain available; malformed containers fall
  back to retained evidence. This is not AI summarization or keyword filtering.
- Source extraction requests only currently missing dossier fields through a
  narrower response schema. The server expands missing output slots to null
  and retains existing verified values/citations when merging. Actor-role
  enrichment still runs opportunistically on an already-read source.
- Source URLs are deduplicated before extraction. Recognition prompts, models,
  twelve-frame sampling and independent scene checks are unchanged.
