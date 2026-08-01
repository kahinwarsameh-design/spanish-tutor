import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { handleApiError } from "@/lib/api";
import { entryTypeSchema, vocabEntryInputSchema } from "@/lib/schemas";
import { normalizeText } from "@/lib/services/normalization";
import { createEntry, findByNormalized, mergeIntoEntry } from "@/lib/services/vocabService";

const bodySchema = z.object({
  entries: z
    .array(
      z.object({
        spanish: z.string().trim().min(1).max(200),
        english: z.string().trim().max(300).default(""),
        entryType: entryTypeSchema.default("word"),
        lemma: z.string().trim().max(100).nullish(),
        exactForms: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
      })
    )
    .min(1)
    .max(30),
});

// Save entries the learner explicitly CONFIRMED from the check-in card.
export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await requireUser();
    const { entries } = bodySchema.parse(await request.json());

    let created = 0;
    let merged = 0;
    const today = new Date().toISOString().slice(0, 10);

    for (const entry of entries) {
      const input = vocabEntryInputSchema.parse({
        ...entry,
        dateLearned: today,
        source: "session check-in",
      });
      const existing = await findByNormalized(supabase, user.id, normalizeText(entry.spanish));
      if (existing) {
        await mergeIntoEntry(supabase, user.id, existing, input);
        merged++;
      } else {
        await createEntry(supabase, user.id, input);
        created++;
      }
    }

    return NextResponse.json({ created, merged });
  } catch (err) {
    return handleApiError(err);
  }
}
