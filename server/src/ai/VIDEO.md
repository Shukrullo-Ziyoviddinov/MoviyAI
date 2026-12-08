# Chat video flow

- Web/native upload directly to the existing private R2 reservation (180 seconds,
  80 MiB maximum). MongoDB stores only media references and metadata.
- OpenAI takes images, not native video. The server streams only its trusted R2
  object, validated Telegram media, or validated YouTube download into an owned,
  bounded temporary workspace. No arbitrary user-provided URL reaches FFmpeg.
- Twelve chronological frames (up to 960 px) and an optional original-language
  speech transcript are passed to OpenAI. Frame/audio preparation is reused
  across generation attempts in the same operation. No timestamps are invented
  for transcript sentences. Aborted work is cancelled; temporary files are removed.
- The usual database lookup, Serper evidence/dub search, source verification and
  catalogue/Shorts outboxes continue to process the result.
- Telegram originals remain in Telegram, while Shorts publishes its independent
  copy to R2. Chat/Shorts ownership and deletion remain separate.
- Existing signed media URLs continue to restore visible UI media. OpenAI frame
  payloads and transcripts are not saved into chat checkpoints or MongoDB.
- Compared with the former remote-video fetch, decoding adds bounded local CPU
  and disk work. The existing upload gate limits concurrent preparations.
