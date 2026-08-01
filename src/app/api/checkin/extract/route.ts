import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { checkRateLimit, handleApiError } from "@/lib/api";
import { getOpenAI, MODELS } from "@/lib/openai";
import { extractedVocabSchema } from "@/lib/schemas";
import {
  buildCheckinExtractionPrompt,
  CHECKIN_EXTRACTION_JSON_SCHEMA,
} from "@/lib/services/tutorPromptService";
import { normalizeText } from "@/lib/services/normalization";
import { findByNormalized } from "@/lib/services/vocabService";

const bodySchema = z.object({ text: z.string().trim().min(1).max(4000) });

// Turn a spoken/typed "here's what I learned" answer into structured entries.
// NOTHING is saved here — the client shows a confirmation card first.
export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await requireUser();
    checkRateLimit(user.id, "checkin", 10);
    const { text } = bodySchema.parse(await request.json());

    const openai = getOpenAI();
    const completion = await openai.chat.completions.create({
      model: MODELS.chat,
      messages: [
        { role: "system", content: buildCheckinExtractionPrompt() },
        { role: "user", content: text },
      ],
      /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
      response_format: { type: "json_schema", json_schema: CHECKIN_EXTRACTION_JSON_SCHEMA as any },
      temperature: 0.2,
      max_tokens: 1500,
    });

    const raw = completion.choices[0]?.message?.content ?? "{}";
    const extracted = extractedVocabSchema.parse(JSON.parse(raw));

    // Annotate each candidate with whether it already exists (→ merge).
    const annotated = await Promise.all(
      extracted.entries.map(async (entry) => {
        const existing = await findByNormalized(supabase, user.id, normalizeText(entry.spanish));
        return {
          ...entry,
          existingId: existing?.id ?? null,
          existingSpanish: existing?.spanish ?? null,
          willMerge: !!existing,
        };
      })
    );

    return NextResponse.json({ entries: annotated });
  } catch (err) {
    return handleApiError(err);
  }
}
