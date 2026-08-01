import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { handleApiError } from "@/lib/api";
import { applyReview } from "@/lib/services/leitner";
import { createEntry, findByNormalized, mergeIntoEntry } from "@/lib/services/vocabService";
import { normalizeText } from "@/lib/services/normalization";
import { vocabEntryInputSchema } from "@/lib/schemas";

const idSchema = z.string().uuid();

const actionSchema = z.union([
  z.object({ action: z.literal("review"), correct: z.boolean() }),
  z.object({ action: z.literal("promote") }),
]);

async function getCard(supabase: Awaited<ReturnType<typeof requireUser>>["supabase"], userId: string, id: string) {
  const { data, error } = await supabase
    .from("flashcards")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .single();
  if (error || !data) throw new Error("Card not found");
  return data;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await requireUser();
    const { id } = await params;
    const cardId = idSchema.parse(id);
    const body = actionSchema.parse(await request.json());
    const card = await getCard(supabase, user.id, cardId);

    if (body.action === "review") {
      const { box, dueAt } = applyReview(card.box, body.correct);
      const { error } = await supabase
        .from("flashcards")
        .update({
          box,
          due_at: dueAt.toISOString(),
          times_reviewed: card.times_reviewed + 1,
          times_correct: card.times_correct + (body.correct ? 1 : 0),
          last_reviewed_at: new Date().toISOString(),
        })
        .eq("id", cardId);
      if (error) throw new Error(error.message);
      return NextResponse.json({ box, dueAt });
    }

    // Promote: the learner explicitly marked this word as known.
    // Create (or merge into) a vocabulary entry so the tutor can use it.
    const input = vocabEntryInputSchema.parse({
      spanish: card.spanish,
      english: card.english,
      entryType: card.spanish.trim().includes(" ") ? "phrase" : "word",
      exampleSentence: card.example_sentence ?? undefined,
      notes: card.usage_note ?? undefined,
      status: "learning",
      comprehensionScore: 50,
      speakingScore: 25,
      dateLearned: new Date().toISOString().slice(0, 10),
      source: "flashcards",
    });
    const existing = await findByNormalized(supabase, user.id, normalizeText(card.spanish));
    if (existing) {
      await mergeIntoEntry(supabase, user.id, existing, input);
    } else {
      await createEntry(supabase, user.id, input);
    }
    const { error } = await supabase
      .from("flashcards")
      .update({ status: "promoted" })
      .eq("id", cardId);
    if (error) throw new Error(error.message);
    return NextResponse.json({ promoted: true });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await requireUser();
    const { id } = await params;
    const { error } = await supabase
      .from("flashcards")
      .delete()
      .eq("id", idSchema.parse(id))
      .eq("user_id", user.id);
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
