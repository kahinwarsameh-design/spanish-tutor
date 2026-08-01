import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { checkRateLimit, handleApiError } from "@/lib/api";
import { getOpenAI, MODELS } from "@/lib/openai";
import { getPreferences } from "@/lib/services/preferencesService";

const VOICES = ["alloy", "ash", "ballad", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer", "verse"] as const;

const bodySchema = z.object({
  text: z.string().trim().min(1).max(1000),
  speed: z.number().min(0.5).max(1.5).default(1.0),
  /** Optional override, used by the settings voice preview. */
  voice: z.enum(VOICES).optional(),
});

// Convert APPROVED tutor text to speech. Only text that already passed the
// validator reaches this endpoint from the app.
export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await requireUser();
    checkRateLimit(user.id, "tts", 40);
    const { text, speed, voice } = bodySchema.parse(await request.json());
    const prefs = await getPreferences(supabase, user.id);

    const openai = getOpenAI();
    const audio = await openai.audio.speech.create({
      model: MODELS.tts,
      voice: voice ?? (VOICES.includes(prefs.ttsVoice as (typeof VOICES)[number]) ? prefs.ttsVoice : MODELS.ttsVoice),
      input: text,
      speed,
      instructions:
        "You are a native Spanish speaker from Madrid, Spain. Speak natural Castilian Spanish with a genuine peninsular accent: distinción (c/z as 'th'), crisp consonants, natural Spanish intonation and rhythm. Calm, warm, learner-friendly pace with clear articulation — like a patient tutor, never robotic. If the text contains English fragments, say them naturally in English, then return to the Spanish accent.",
      response_format: "mp3",
    });

    const buffer = Buffer.from(await audio.arrayBuffer());
    return new NextResponse(buffer, {
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
