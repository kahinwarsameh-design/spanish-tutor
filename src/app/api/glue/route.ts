import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { handleApiError } from "@/lib/api";
import { fillerWordInputSchema, glueLevelSchema } from "@/lib/schemas";
import { ensureFillerSet, listGlueWords } from "@/lib/services/glueService";
import { normalizeText } from "@/lib/services/normalization";
import { getPreferences } from "@/lib/services/preferencesService";

export async function GET() {
  try {
    const { supabase, user } = await requireUser();
    const prefs = await getPreferences(supabase, user.id);
    const words = await listGlueWords(supabase, user.id, prefs.glueLevel);
    return NextResponse.json({ level: prefs.glueLevel, words });
  } catch (err) {
    return handleApiError(err);
  }
}

const patchSchema = z.union([
  z.object({ action: z.literal("toggle"), id: z.string().uuid(), enabled: z.boolean() }),
  z.object({ action: z.literal("add"), level: glueLevelSchema, word: fillerWordInputSchema }),
  z.object({ action: z.literal("remove"), id: z.string().uuid() }),
]);

export async function PATCH(request: NextRequest) {
  try {
    const { supabase, user } = await requireUser();
    const body = patchSchema.parse(await request.json());

    if (body.action === "toggle") {
      const { error } = await supabase
        .from("filler_words")
        .update({ enabled: body.enabled })
        .eq("id", body.id)
        .eq("user_id", user.id);
      if (error) throw new Error(error.message);
    } else if (body.action === "add") {
      const setId = await ensureFillerSet(supabase, user.id, body.level);
      const { error } = await supabase.from("filler_words").insert({
        user_id: user.id,
        set_id: setId,
        word: body.word.word,
        word_normalized: normalizeText(body.word.word),
        category: body.word.category,
        enabled: body.word.enabled,
      });
      if (error) throw new Error(error.code === "23505" ? "DUPLICATE" : error.message);
    } else {
      const { error } = await supabase
        .from("filler_words")
        .delete()
        .eq("id", body.id)
        .eq("user_id", user.id);
      if (error) throw new Error(error.message);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
