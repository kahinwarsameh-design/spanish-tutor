import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { checkRateLimit, handleApiError } from "@/lib/api";
import { translateWord } from "@/lib/services/flashcardService";

const bodySchema = z.object({ text: z.string().trim().min(1).max(100) });

// Translate a word/short phrase and return candidate translations.
// Nothing is saved — the client shows the flip + candidate picker first.
export async function POST(request: NextRequest) {
  try {
    const { user } = await requireUser();
    checkRateLimit(user.id, "translate", 30);
    const { text } = bodySchema.parse(await request.json());
    const result = await translateWord(text);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
