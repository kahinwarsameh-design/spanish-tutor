import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { checkRateLimit, handleApiError } from "@/lib/api";
import { getOpenAI, MODELS } from "@/lib/openai";

const MAX_AUDIO_BYTES = 15 * 1024 * 1024;

// Transcribe learner speech. Audio is processed in memory and NOT stored.
export async function POST(request: NextRequest) {
  try {
    const { user } = await requireUser();
    checkRateLimit(user.id, "stt", 30);

    const formData = await request.formData();
    const file = formData.get("audio");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No audio file provided" }, { status: 400 });
    }
    if (file.size > MAX_AUDIO_BYTES) {
      return NextResponse.json({ error: "Audio too large" }, { status: 413 });
    }

    const openai = getOpenAI();
    const transcription = await openai.audio.transcriptions.create({
      file,
      model: MODELS.stt,
      // No language pin: learners mix Spanish and English (explanations).
      prompt:
        "A beginner Spanish learner practicing conversation, possibly mixing Spanish and English.",
    });

    return NextResponse.json({ text: transcription.text });
  } catch (err) {
    return handleApiError(err);
  }
}
