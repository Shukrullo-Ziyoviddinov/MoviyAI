# Admin daily content

`GET /api/admin/daily-content` requires the existing admin bearer session. It is
a read-only listing and never calls AI, catalogue enrichment or video workers.
Query: `kind=movies|shorts`, `date=YYYY-MM-DD`, optional `q`, `limit` (default 12,
maximum 24), and `cursor`.

The filter uses persisted `createdAt`, never film release year or `updatedAt`.
A day is midnight to the following midnight in Asia/Tashkent (UTC+05:00), using
an inclusive start and exclusive end. Admin UI defaults to today's Toshkent date
after hydration, avoiding a build-time frozen date. Legacy documents with no
creation timestamp are not assigned an invented date.

Each kind has its own Mongo query. Only ready Shorts are listed. Sorting is
`createdAt DESC, _id DESC`; cursor data is validated and bound to kind/date/search.
One lookahead row determines `hasMore`; only visible Shorts get signed video URLs.
Matching compound indexes are defined on the existing content models.

The admin Home panel resets and cancels old requests on tab/date/search changes,
provides skeletons, empty/error/retry states, and loads subsequent pages on demand.
`Bugun` returns to today's date; `Yangilash` reloads the selected day's records.
