import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { GlueLevel } from "@/lib/types";
import { glueWordsForLevel } from "@/lib/config/glueSets";
import { normalizeText } from "./normalization";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = SupabaseClient<any, "public", any>;

/**
 * Ensure the user has a filler set for their level, seeding it from the
 * code-defined Castilian defaults on first use. Returns the set id.
 */
export async function ensureFillerSet(db: Db, userId: string, level: GlueLevel): Promise<string> {
  const { data: existing } = await db
    .from("filler_sets")
    .select("id")
    .eq("user_id", userId)
    .eq("level", level)
    .maybeSingle();
  if (existing) {
    await syncNewDefaults(db, userId, existing.id, level);
    return existing.id;
  }

  const { data: created, error } = await db
    .from("filler_sets")
    .insert({ user_id: userId, level, name: `Grammar glue (${level})` })
    .select("id")
    .single();
  if (error) throw new Error(`ensureFillerSet: ${error.message}`);

  const defs = glueWordsForLevel(level);
  const { error: wordsError } = await db.from("filler_words").insert(
    defs.map((d) => ({
      user_id: userId,
      set_id: created.id,
      word: d.word,
      word_normalized: normalizeText(d.word),
      category: d.category,
      lemma: d.lemma ?? null,
      enabled: true,
    }))
  );
  if (wordsError) throw new Error(`ensureFillerSet words: ${wordsError.message}`);
  return created.id;
}

/**
 * Add code-defined defaults that appeared after the user's set was seeded
 * (e.g. new survival phrases). Existing rows are untouched, so disabled
 * words stay disabled — but a default the user hard-deleted will reappear
 * (disable instead of delete to keep it away permanently).
 */
async function syncNewDefaults(db: Db, userId: string, setId: string, level: GlueLevel): Promise<void> {
  const defs = glueWordsForLevel(level);
  const { error } = await db.from("filler_words").upsert(
    defs.map((d) => ({
      user_id: userId,
      set_id: setId,
      word: d.word,
      word_normalized: normalizeText(d.word),
      category: d.category,
      lemma: d.lemma ?? null,
      enabled: true,
    })),
    { onConflict: "set_id,word_normalized", ignoreDuplicates: true }
  );
  if (error) throw new Error(`syncNewDefaults: ${error.message}`);
}

export interface GlueWordRow {
  id: string;
  word: string;
  wordNormalized: string;
  category: string;
  lemma: string | null;
  enabled: boolean;
}

export async function listGlueWords(
  db: Db,
  userId: string,
  level: GlueLevel
): Promise<GlueWordRow[]> {
  const setId = await ensureFillerSet(db, userId, level);
  const { data, error } = await db
    .from("filler_words")
    .select("*")
    .eq("set_id", setId)
    .order("category")
    .order("word");
  if (error) throw new Error(`listGlueWords: ${error.message}`);
  return (data ?? []).map((r: any) => ({
    id: r.id,
    word: r.word,
    wordNormalized: r.word_normalized,
    category: r.category,
    lemma: r.lemma,
    enabled: r.enabled,
  }));
}

/** Enabled glue words (normalized), ready for the validator. */
export async function enabledGlueNormalized(
  db: Db,
  userId: string,
  level: GlueLevel
): Promise<string[]> {
  const all = await listGlueWords(db, userId, level);
  return all.filter((w) => w.enabled).map((w) => w.wordNormalized);
}
