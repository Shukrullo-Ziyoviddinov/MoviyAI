import 'dotenv/config';

export const AI_CONFIG = {
  models: {
    image: "gpt-6.2-sol",
    video: "gpt-6.2-sol",

    text: "gpt-6.2-sol",
    chat: "gpt-6.2-sol",
    helper: "gpt-6-luna",
    transcription: "gpt-transcribe",
  },

  apiKey: process.env.OPENAI_API_KEY,
  serperApiKey: process.env.SERPER_API_KEY,
};
