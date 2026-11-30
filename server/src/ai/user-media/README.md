# User chat media cleanup

`DELETE /api/ai/conversations/media` is authenticated and owner scoped. It marks saved photo/video attachments on chat turns for removal. R2 cleanup waits for an active recognition lease to finish; expired processing turns are stopped before cleanup so a crashed request cannot retain files forever. It does not clear Conversation records, text, answers, movie data, generated posters/portraits, recommendations, Search history or internally imported URL videos.

`mediaDeletedAt` hides attachment URLs immediately. References remain private in MongoDB until the bounded worker validates each key and deletes it from R2; only then are `images`, `videos` and obsolete checkpoints cleared. Original PUT reservations remain until their existing expiry sweep repeats deletion to catch late uploads. Legacy inline image bytes disappear when the image array is cleared.

The worker acquires the existing conversation lease, releases it by token, backs off on errors, yields busy batch slots and recovers after a restart. Deleted attachment request IDs cannot be re-uploaded or retried; users can send a new attachment in a new message. Completed answers remain cached and reopen normally.
