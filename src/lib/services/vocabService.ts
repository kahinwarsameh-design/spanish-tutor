import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { VocabEntry, VocabForm } from "@/lib/types";
import type { VocabEntryInput } from "@/lib/schemas";
import { expandRegularVariants, normalizeText, parseExactForms } from "./normalization";

// All vocab access goes through this service. RLS enforces per-user isolation
// at the database level; user_id is set explicitly as well.

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = SupabaseClient<any, "public", any>;

export function rowToEntry(row: any): VocabEntry {
  return {
    id: row.id,
    userId: row.user_id,
    spanish: row.spanish,
    normalizedSpanish: row.normalized_spanish,
    english: row.english,
    entryType: row.entry_type,
    lemma: row.lemma,
    exampleSentence: row.example_sentence,
    topicId: row.topic_id,
    topicName: row.topics?.name ?? null,
    grammarTag: row.grammar_tag,
    comprehensionScore: row.comprehension_score,
    speakingScore: row.speaking_score,
    status: row.status,
    allowedInTutorSpeech: row.allowed_in_tutor_speech,
    allowRelatedForms: row.allow_related_forms,
    dateLearned: row.date_learned,
    lastPracticedAt: row.last_practiced_at,
    timesHeard: row.times_heard,
    timesUnderstood: row.times_understood,
    timesUsedCorrectly: row.times_used_correctly,
    timesUsedIncorrectly: row.times_used_incorrectly,
    timesExplanationRequested: row.times_explanation_requested,
    source: row.source,
    notes: row.notes,
    forms: row.vocab_forms?.map(rowToForm),
  };
}

export function rowToForm(row: any): VocabForm {
  return {
    id: row.id,
    entryId: row.entry_id,
    form: row.form,
    formNormalized: row.form_normalized,
    tense: row.tense,
    confidence: row.confidence,
    isGenerated: row.is_generated,
  };
}

const ENTRY_SELECT = "*, topics(name), vocab_forms(*)";

export async function listEntries(db: Db, userId: string): Promise<VocabEntry[]> {
  const { data, error } = await db
    .from("vocab_entries")
    .select(ENTRY_SELECT)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`listEntries: ${error.message}`);
  return (data ?? []).map(rowToEntry);
}

export async function getOrCreateTopic(
  db: Db,
  userId: string,
  name: string | null | undefined
): Promise<string | null> {
  const trimmed = name?.trim();
  if (!trimmed) return null;
  const { data: existing } = await db
    .from("topics")
    .select("id")
    .eq("user_id", userId)
    .ilike("name", trimmed)
    .maybeSingle();
  if (existing) return existing.id;
  const { data, error } = await db
    .from("topics")
    .insert({ user_id: userId, name: trimmed })
    .select("id")
    .single();
  if (error) throw new Error(`getOrCreateTopic: ${error.message}`);
  return data.id;
}

export async function findByNormalized(
  db: Db,
  userId: string,
  normalized: string
): Promise<VocabEntry | null> {
  const { data, error } = await db
    .from("vocab_entries")
    .select(ENTRY_SELECT)
    .eq("user_id", userId)
    .eq("normalized_spanish", normalized)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`findByNormalized: ${error.message}`);
  return data ? rowToEntry(data) : null;
}

function entryInsertRow(userId: string, input: VocabEntryInput, topicId: string | null) {
  return {
    user_id: userId,
    spanish: input.spanish,
    normalized_spanish: normalizeText(input.spanish),
    english: input.english ?? "",
    entry_type: input.entryType,
    lemma: input.lemma ?? null,
    example_sentence: input.exampleSentence ?? null,
    topic_id: topicId,
    grammar_tag: input.grammarTag ?? null,
    comprehension_score: input.comprehensionScore,
    speaking_score: input.speakingScore,
    status: input.status,
    allowed_in_tutor_speech: input.allowedInTutorSpeech,
    allow_related_forms: input.allowRelatedForms,
    date_learned: input.dateLearned ?? null,
    source: input.source ?? null,
    notes: input.notes ?? null,
  };
}

/**
 * Insert the entry's known forms: the exact forms provided by the learner,
 * plus rule-generated regular variants (plural/gender) for single words.
 * Verbs are never auto-conjugated.
 */
async function insertForms(
  db: Db,
  userId: string,
  entryId: string,
  input: VocabEntryInput
): Promise<void> {
  const rows: any[] = [];
  const seen = new Set<string>();

  const add = (form: string, isGenerated: boolean) => {
    const normalized = normalizeText(form);
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    rows.push({
      user_id: userId,
      entry_id: entryId,
      form,
      form_normalized: normalized,
      is_generated: isGenerated,
      confidence: isGenerated ? 40 : 60,
    });
  };

  for (const f of input.exactForms ?? []) add(f, false);
  for (const v of expandRegularVariants(input.spanish, input.entryType)) add(v, true);

  if (rows.length > 0) {
    const { error } = await db.from("vocab_forms").insert(rows);
    if (error) throw new Error(`insertForms: ${error.message}`);
  }
}

export async function createEntry(
  db: Db,
  userId: string,
  input: VocabEntryInput
): Promise<VocabEntry> {
  const topicId = await getOrCreateTopic(db, userId, input.topicName);
  const { data, error } = await db
    .from("vocab_entries")
    .insert(entryInsertRow(userId, input, topicId))
    .select(ENTRY_SELECT)
    .single();
  if (error) {
    if (error.code === "23505") throw new Error("DUPLICATE");
    throw new Error(`createEntry: ${error.message}`);
  }
  await insertForms(db, userId, data.id, input);
  return rowToEntry(data);
}

/** Merge new data into an existing entry (used by import + check-in). Adds forms, fills blanks. */
export async function mergeIntoEntry(
  db: Db,
  userId: string,
  existing: VocabEntry,
  input: VocabEntryInput
): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (!existing.english && input.english) patch.english = input.english;
  if (!existing.lemma && input.lemma) patch.lemma = input.lemma;
  if (!existing.exampleSentence && input.exampleSentence) patch.example_sentence = input.exampleSentence;
  if (!existing.grammarTag && input.grammarTag) patch.grammar_tag = input.grammarTag;
  if (!existing.notes && input.notes) patch.notes = input.notes;
  if (Object.keys(patch).length > 0) {
    const { error } = await db.from("vocab_entries").update(patch).eq("id", existing.id);
    if (error) throw new Error(`mergeIntoEntry: ${error.message}`);
  }

  const existingForms = new Set((existing.forms ?? []).map((f) => f.formNormalized));
  const newForms = (input.exactForms ?? [])
    .map((f) => ({ form: f, normalized: normalizeText(f) }))
    .filter((f) => f.normalized && !existingForms.has(f.normalized));
  if (newForms.length > 0) {
    const { error } = await db.from("vocab_forms").insert(
      newForms.map((f) => ({
        user_id: userId,
        entry_id: existing.id,
        form: f.form,
        form_normalized: f.normalized,
        is_generated: false,
        confidence: 60,
      }))
    );
    if (error) throw new Error(`mergeIntoEntry forms: ${error.message}`);
  }
}

export async function updateEntry(
  db: Db,
  userId: string,
  entryId: string,
  input: Partial<VocabEntryInput>
): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (input.spanish !== undefined) {
    patch.spanish = input.spanish;
    patch.normalized_spanish = normalizeText(input.spanish);
  }
  if (input.english !== undefined) patch.english = input.english;
  if (input.entryType !== undefined) patch.entry_type = input.entryType;
  if (input.lemma !== undefined) patch.lemma = input.lemma;
  if (input.exampleSentence !== undefined) patch.example_sentence = input.exampleSentence;
  if (input.grammarTag !== undefined) patch.grammar_tag = input.grammarTag;
  if (input.comprehensionScore !== undefined) patch.comprehension_score = input.comprehensionScore;
  if (input.speakingScore !== undefined) patch.speaking_score = input.speakingScore;
  if (input.status !== undefined) patch.status = input.status;
  if (input.allowedInTutorSpeech !== undefined) patch.allowed_in_tutor_speech = input.allowedInTutorSpeech;
  if (input.allowRelatedForms !== undefined) patch.allow_related_forms = input.allowRelatedForms;
  if (input.dateLearned !== undefined) patch.date_learned = input.dateLearned;
  if (input.source !== undefined) patch.source = input.source;
  if (input.notes !== undefined) patch.notes = input.notes;
  if (input.topicName !== undefined) {
    patch.topic_id = await getOrCreateTopic(db, userId, input.topicName);
  }

  if (Object.keys(patch).length > 0) {
    const { error } = await db
      .from("vocab_entries")
      .update(patch)
      .eq("id", entryId)
      .eq("user_id", userId);
    if (error) throw new Error(`updateEntry: ${error.message}`);
  }

  // Replace forms when exactForms is explicitly provided.
  if (input.exactForms !== undefined) {
    await db.from("vocab_forms").delete().eq("entry_id", entryId).eq("is_generated", false);
    const rows = input.exactForms
      .map((f) => ({ form: f, normalized: normalizeText(f) }))
      .filter((f) => f.normalized)
      .map((f) => ({
        user_id: userId,
        entry_id: entryId,
        form: f.form,
        form_normalized: f.normalized,
        is_generated: false,
        confidence: 60,
      }));
    if (rows.length > 0) {
      const { error } = await db
        .from("vocab_forms")
        .upsert(rows, { onConflict: "entry_id,form_normalized", ignoreDuplicates: true });
      if (error) throw new Error(`updateEntry forms: ${error.message}`);
    }
  }
}

export async function deleteEntry(db: Db, userId: string, entryId: string): Promise<void> {
  const { error } = await db
    .from("vocab_entries")
    .delete()
    .eq("id", entryId)
    .eq("user_id", userId);
  if (error) throw new Error(`deleteEntry: ${error.message}`);
}

export { parseExactForms };
