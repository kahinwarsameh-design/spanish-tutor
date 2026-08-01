import { z } from "zod";

export const entryTypeSchema = z.enum([
  "word",
  "phrase",
  "sentence",
  "verb",
  "verb_form",
  "grammar",
  "expression",
  "filler",
]);

export const entryStatusSchema = z.enum(["active", "passive", "learning", "mastered", "paused"]);

export const strictnessSchema = z.enum(["locked", "comfortable", "growth", "challenge"]);

export const modeSchema = z.enum(["lesson", "controlled", "review", "scenario"]);

export const sessionLengthSchema = z.enum(["short", "normal", "long"]);

export const glueLevelSchema = z.enum(["absolute_beginner", "a1", "a2", "b1"]);

/** Input for creating/updating a vocabulary entry (API + import both use this). */
export const vocabEntryInputSchema = z.object({
  spanish: z.string().trim().min(1).max(300),
  english: z.string().trim().max(500).default(""),
  entryType: entryTypeSchema.default("word"),
  lemma: z.string().trim().max(100).nullish(),
  exactForms: z.array(z.string().trim().min(1).max(100)).max(60).default([]),
  exampleSentence: z.string().trim().max(500).nullish(),
  topicName: z.string().trim().max(80).nullish(),
  grammarTag: z.string().trim().max(80).nullish(),
  comprehensionScore: z.number().int().min(0).max(100).default(30),
  speakingScore: z.number().int().min(0).max(100).default(10),
  status: entryStatusSchema.default("learning"),
  allowedInTutorSpeech: z.boolean().default(true),
  allowRelatedForms: z.boolean().default(false),
  dateLearned: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  source: z.string().trim().max(200).nullish(),
  notes: z.string().trim().max(2000).nullish(),
});

export type VocabEntryInput = z.infer<typeof vocabEntryInputSchema>;

export const vocabEntryUpdateSchema = vocabEntryInputSchema.partial();

export const fillerWordInputSchema = z.object({
  word: z.string().trim().min(1).max(60),
  category: z.enum([
    "article",
    "pronoun",
    "conjunction",
    "preposition",
    "question_word",
    "verb_form",
    "adverb",
    "filler",
    "number",
    "other",
  ]),
  enabled: z.boolean().default(true),
});

/** One learner utterance sent to the conversation engine. */
export const turnRequestSchema = z.object({
  sessionId: z.string().uuid(),
  userText: z.string().trim().min(1).max(2000),
});

export const startSessionSchema = z.object({
  mode: modeSchema.default("lesson"),
  scenario: z.string().trim().max(60).nullish(),
  strictness: strictnessSchema.default("locked"),
  topic: z.string().trim().max(80).nullish(),
  length: sessionLengthSchema.default("normal"),
});

/** Structured output the extraction model must produce for session check-ins. */
export const extractedVocabSchema = z.object({
  entries: z
    .array(
      z.object({
        spanish: z.string().trim().min(1).max(200),
        english: z.string().trim().max(300).default(""),
        entryType: entryTypeSchema.default("word"),
        lemma: z.string().trim().max(100).nullish(),
        exactForms: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
        correctedFrom: z.string().trim().max(200).nullish(),
      })
    )
    .max(30),
});

export type ExtractedVocab = z.infer<typeof extractedVocabSchema>;
