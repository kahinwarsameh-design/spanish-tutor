import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { checkRateLimit, handleApiError } from "@/lib/api";
import { generateExample, unknownWordsIn } from "@/lib/services/flashcardService";

export async function GET() {
  try {
    const { supabase, user } = await requireUser();
    const { data, error } = await supabase
      .from("flashcards")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const now = new Date().toISOString();
    const dueCount = (data ?? []).filter((c) => c.status === "learning" && c.due_at <= now).length;
    return NextResponse.json({ cards: data ?? [], dueCount });
  } catch (err) {
    return handleApiError(err);
  }
}

const createSchema = z.object({
  english: z.string().trim().min(1).max(200),
  spanish: z.string().trim().min(1).max(200),
  partOfSpeech: z.string().trim().max(40).nullish(),
  note: z.string().trim().max(200).nullish(),
  /** Skip example generation (used for quick capture from conversation). */
  skipExample: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await requireUser();
    checkRateLimit(user.id, "flashcard-create", 30);
    const input = createSchema.parse(await request.json());

    const example = input.skipExample
      ? { sentence: null, glosses: {} }
      : await generateExample(supabase, user.id, input.spanish);

    // Which example words the learner doesn't know → tappable "+ add" targets.
    const unknown = example.sentence
      ? await unknownWordsIn(supabase, user.id, example.sentence)
      : [];

    const { data, error } = await supabase
      .from("flashcards")
      .insert({
        user_id: user.id,
        english: input.english,
        spanish: input.spanish,
        part_of_speech: input.partOfSpeech ?? null,
        usage_note: input.note ?? null,
        example_sentence: example.sentence,
        example_glosses: example.glosses,
        example_unknown: unknown,
      })
      .select("*")
      .single();
    if (error) {
      if (error.code === "23505") {
        return NextResponse.json({ error: "This card already exists in your deck." }, { status: 409 });
      }
      throw new Error(error.message);
    }
    return NextResponse.json({ card: data }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
