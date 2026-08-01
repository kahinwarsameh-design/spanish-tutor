import "server-only";
import OpenAI from "openai";

// Single server-side OpenAI client. The API key never reaches the browser.
let client: OpenAI | null = null;

export function getOpenAI(): OpenAI {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY is not set. Copy .env.example to .env.local and fill it in.");
  }
  if (!client) client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  return client;
}

export const MODELS = {
  chat: process.env.OPENAI_CHAT_MODEL ?? "gpt-4o-mini",
  stt: process.env.OPENAI_STT_MODEL ?? "whisper-1",
  tts: process.env.OPENAI_TTS_MODEL ?? "gpt-4o-mini-tts",
  ttsVoice: process.env.OPENAI_TTS_VOICE ?? "nova",
} as const;
