# Sharing bot results

Rich result notifications keep their owner-only **Natijani ko‘rish** button and
add **Do‘stlarga yuborish** beneath it. Inline mode lets the user choose a chat
and send the selected result card; its **Tomosha qilish** URL launches the existing
Main Mini App with `startapp=result_<shareToken>`.

`result-share-token.ts` derives a separate, one-way public capability from the
private claim token. The worker stores that capability with the durable rich
result before delivering its buttons. Never forward `resultToken` to recipients.

`shared-results.ts` answers inline queries and provides the read-only shared
response. It projects only the AI text/movie/recommendation/portrait fields.
It never publishes a conversation, copies Telegram input/media, binds an account,
or runs recognition/catalogue/Shorts jobs. Existing owner publication is unchanged.
Opening the shared result therefore does not add a recipient conversation.

`GET /api/telegram/shared-result/:token` accepts only a 64-character hex capability
and only live ready/sent rich results. Responses are `no-store`; unavailable or
expired results return 404. Shared links follow the existing bot result retention
period (30 days), independently of the owner's published conversation.

The web page `/telegram/shared/[token]` reuses chat result components, poster
viewers, trailer and watch-link blocks in a read-only view. It never calls the
owner claim endpoint or sends a chat message. Existing movie/Short deep links
continue to use their own launch prefixes.

On startup the bot enables inline mode with Telegram `setMySettings` and includes
`inline_query` in its webhook subscription. Existing `TELEGRAM_BOT_TOKEN` and Main
Mini App configuration are reused; no additional environment key is needed.
Deploy both server and web. Existing sent Telegram messages are not edited;
the new buttons appear on newly generated rich results.

Tests mock Telegram and storage: they do not send real messages. Verify the final
chat picker, sending the inline card, and Mini App opening in Telegram after deploy.
