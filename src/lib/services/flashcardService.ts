import "server-only";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getOpenAI, MODELS } from "@/lib/openai";
import { buildKnowledgeBase, validateResponse } from "./validator";
import { listEntries } from "./vocabService";
import { enabledGlueNormalized } from "./glueService";
import { getPreferences } from "./preferencesService";
import { normalizeText, tokenize } from "./normalization";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = SupabaseClient<any, "public", any>;

// ── Translation with ambiguity candidates ───────────────────

export const translationSchema = z.object({
  detectedLanguage: z.enum(["en", "es"]),
  candidates: z
    .array(
      z.object({
        spanish: z.string(),
        english: z.string(),
        partOfSpeech: z.string(),
        note: z.string(),
      })
    )
    .min(1)
    .max(3),
});

export type TranslationResult = z.infer<typeof translationSchema>;

const TRANSLATION_JSON_SCHEMA = {
  name: "translation",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      detectedLanguage: { type: "string", enum: ["en", "es"] },
      candidates: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            spanish: { type: "string" },
            english: { type: "string" },
            partOfSpeech: { type: "string" },
            note: { type: "string" },
          },
          required: ["spanish", "english", "partOfSpeech", "note"],
        },
      },
    },
    required: ["detectedLanguage", "candidates"],
  },
} as const;

const TRANSLATION_PROMPT = `You translate single words or short phrases for a beginner learning Castilian Spanish (Spain).

Rules:
- Detect whether the input is English or Spanish.
- Return 1-3 candidate translations. Return MORE THAN ONE only when the input is genuinely ambiguous (e.g. "sleep" → dormir (verb) and el sueño (noun)). Order by how likely a beginner wants it.
- spanish: the Spanish word with its article if a noun ("el sueño", "la cocina"). Use Castilian (Spain) vocabulary — e.g. prefer "el ordenador" over "la computadora".
- english: the precise English meaning of THIS candidate.
- partOfSpeech: short ("verb", "noun (m)", "adjective", "phrase"…).
- note: max 12 words of usage guidance ("also means dream", "informal", …). Empty string if nothing useful.
- If the input is misspelled, translate the intended word and mention the fix in note.`;

export async function translateWord(input: string): Promise<TranslationResult> {
  const openai = getOpenAI();
  const completion = await openai.chat.completions.create({
    model: MODELS.chat,
    messages: [
      { role: "system", content: TRANSLATION_PROMPT },
      { role: "user", content: input },
    ],
    response_format: { type: "json_schema", json_schema: TRANSLATION_JSON_SCHEMA as any },
    temperature: 0.2,
    max_tokens: 500,
  });
  const raw = completion.choices[0]?.message?.content ?? "{}";
  return translationSchema.parse(JSON.parse(raw));
}

// ── Example sentence constrained to known vocabulary ────────

const EXAMPLE_JSON_SCHEMA = {
  name: "example_sentence",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      sentence: { type: "string" },
      glosses: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            word: { type: "string" },
            english: { type: "string" },
          },
          required: ["word", "english"],
        },
      },
    },
    required: ["sentence", "glosses"],
  },
} as const;

const exampleSchema = z.object({
  sentence: z.string(),
  glosses: z.array(z.object({ word: z.string(), english: z.string() })).max(30),
});

export interface ExampleResult {
  sentence: string | null;
  glosses: Record<string, string>;
}

/**
 * Generate a short example sentence for the new word using ONLY the
 * learner's known vocabulary + glue + the new word itself — validated by
 * the same validator that polices the tutor. Falls back to no example
 * rather than an incomprehensible one.
 */
export async function generateExample(
  db: Db,
  userId: string,
  spanishWord: string
): Promise<ExampleResult> {
  try {
    const [entries, prefs] = await Promise.all([
      listEntries(db, userId),
      getPreferences(db, userId),
    ]);
    const glue = await enabledGlueNormalized(db, userId, prefs.glueLevel);
    const allowed = entries.filter((e) => e.allowedInTutorSpeech && e.status !== "paused");

    const kb = buildKnowledgeBase({
      entries: allowed.map((e) => ({
        normalized: e.normalizedSpanish,
        entryType: e.entryType,
        lemma: e.lemma,
        allowRelatedForms: e.allowRelatedForms,
      })),
      forms: allowed.flatMap((e) => (e.forms ?? []).map((f) => f.formNormalized)),
      glue,
    });
    // The new word itself is allowed in the example.
    for (const tok of tokenize(spanishWord)) kb.sessionEchoWords.add(tok.normalized);

    const vocabList = allowed.slice(0, 150).map((e) => e.spanish).join(", ");
    const openai = getOpenAI();

    for (let attempt = 0; attempt < 2; attempt++) {
      const completion = await openai.chat.completions.create({
        model: MODELS.chat,
        messages: [
          {
            role: "system",
            content: `Write ONE very short, natural Castilian Spanish sentence (max 8 words) using the word "${spanishWord}". Every OTHER word must come from this list (or basic articles/pronouns/prepositions): ${vocabList}. Also return a gloss for EVERY word in the sentence: the word exactly as it appears, and its English meaning.${attempt > 0 ? " Your previous sentence used words outside the list — use ONLY listed words this time." : ""}`,
          },
          { role: "user", content: spanishWord },
        ],
        response_format: { type: "json_schema", json_schema: EXAMPLE_JSON_SCHEMA as any },
        temperature: 0.6,
        max_tokens: 400,
      });
      const raw = completion.choices[0]?.message?.content ?? "{}";
      const parsed = exampleSchema.parse(JSON.parse(raw));
      const validation = validateResponse(parsed.sentence, kb, "comfortable");
      if (validation.passes) {
        const glosses: Record<string, string> = {};
        for (const g of parsed.glosses) glosses[normalizeText(g.word)] = g.english;
        return { sentence: parsed.sentence, glosses };
      }
    }
  } catch (err) {
    console.error("[flashcard example]", err instanceof Error ? err.message : err);
  }
  return { sentence: null, glosses: {} };
}

/** Which words of an example sentence are unknown to the learner (for tooltip "+ add"). */
export async function unknownWordsIn(
  db: Db,
  userId: string,
  sentence: string
): Promise<string[]> {
  const [entries, prefs] = await Promise.all([listEntries(db, userId), getPreferences(db, userId)]);
  const glue = await enabledGlueNormalized(db, userId, prefs.glueLevel);
  const allowed = entries.filter((e) => e.allowedInTutorSpeech);
  const kb = buildKnowledgeBase({
    entries: allowed.map((e) => ({
      normalized: e.normalizedSpanish,
      entryType: e.entryType,
      lemma: e.lemma,
      allowRelatedForms: e.allowRelatedForms,
    })),
    forms: allowed.flatMap((e) => (e.forms ?? []).map((f) => f.formNormalized)),
    glue,
  });
  const result = validateResponse(sentence, kb, "locked");
  return result.unknownTokens;
}
