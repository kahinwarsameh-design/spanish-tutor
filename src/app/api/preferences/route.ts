import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { handleApiError } from "@/lib/api";
import { glueLevelSchema, strictnessSchema } from "@/lib/schemas";
import { getPreferences, updatePreferences } from "@/lib/services/preferencesService";

export async function GET() {
  try {
    const { supabase, user } = await requireUser();
    const prefs = await getPreferences(supabase, user.id);
    return NextResponse.json({ prefs });
  } catch (err) {
    return handleApiError(err);
  }
}

const patchSchema = z.object({
  glueLevel: glueLevelSchema.optional(),
  defaultStrictness: strictnessSchema.optional(),
  sessionCheckinEnabled: z.boolean().optional(),
  showTranslations: z.boolean().optional(),
  ttsVoice: z.string().max(40).optional(),
  ttsSpeed: z.number().min(0.5).max(1.5).optional(),
  handsFreeEnabled: z.boolean().optional(),
});

export async function PATCH(request: NextRequest) {
  try {
    const { supabase, user } = await requireUser();
    const patch = patchSchema.parse(await request.json());
    await updatePreferences(supabase, user.id, patch);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
