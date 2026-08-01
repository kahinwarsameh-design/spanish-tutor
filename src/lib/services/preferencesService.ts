import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { GlueLevel, Strictness } from "@/lib/types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = SupabaseClient<any, "public", any>;

export interface Preferences {
  glueLevel: GlueLevel;
  defaultStrictness: Strictness;
  spanishVariety: "castilian" | "latin_american";
  sessionCheckinEnabled: boolean;
  showTranslations: boolean;
  ttsVoice: string;
  ttsSpeed: number;
  handsFreeEnabled: boolean;
}

const DEFAULTS: Preferences = {
  glueLevel: "absolute_beginner",
  defaultStrictness: "locked",
  spanishVariety: "castilian",
  sessionCheckinEnabled: true,
  showTranslations: true,
  ttsVoice: "nova",
  ttsSpeed: 1.0,
  handsFreeEnabled: false,
};

export async function getPreferences(db: Db, userId: string): Promise<Preferences> {
  const { data } = await db
    .from("user_preferences")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) {
    // The signup trigger normally creates this row; insert defensively if missing.
    await db.from("user_preferences").insert({ user_id: userId });
    return DEFAULTS;
  }
  return {
    glueLevel: data.glue_level,
    defaultStrictness: data.default_strictness,
    spanishVariety: data.spanish_variety,
    sessionCheckinEnabled: data.session_checkin_enabled,
    showTranslations: data.show_translations,
    ttsVoice: data.tts_voice,
    ttsSpeed: data.tts_speed,
    handsFreeEnabled: data.hands_free_enabled,
  };
}

export async function updatePreferences(
  db: Db,
  userId: string,
  patch: Partial<Preferences>
): Promise<void> {
  const row: Record<string, unknown> = {};
  if (patch.glueLevel !== undefined) row.glue_level = patch.glueLevel;
  if (patch.defaultStrictness !== undefined) row.default_strictness = patch.defaultStrictness;
  if (patch.spanishVariety !== undefined) row.spanish_variety = patch.spanishVariety;
  if (patch.sessionCheckinEnabled !== undefined) row.session_checkin_enabled = patch.sessionCheckinEnabled;
  if (patch.showTranslations !== undefined) row.show_translations = patch.showTranslations;
  if (patch.ttsVoice !== undefined) row.tts_voice = patch.ttsVoice;
  if (patch.ttsSpeed !== undefined) row.tts_speed = patch.ttsSpeed;
  if (patch.handsFreeEnabled !== undefined) row.hands_free_enabled = patch.handsFreeEnabled;
  if (Object.keys(row).length === 0) return;
  const { error } = await db.from("user_preferences").update(row).eq("user_id", userId);
  if (error) throw new Error(`updatePreferences: ${error.message}`);
}
