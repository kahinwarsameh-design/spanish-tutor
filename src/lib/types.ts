// Shared domain types. Database rows use snake_case (matching Postgres);
// these camelCase types are the app-side shapes.

export type EntryType =
  | "word"
  | "phrase"
  | "sentence"
  | "verb"
  | "verb_form"
  | "grammar"
  | "expression"
  | "filler";

export type EntryStatus = "active" | "passive" | "learning" | "mastered" | "paused";

export type Strictness = "locked" | "comfortable" | "growth" | "challenge";

export type ConversationMode = "lesson" | "controlled" | "review" | "scenario";

export type GlueLevel = "absolute_beginner" | "a1" | "a2" | "b1";

export type FillerCategory =
  | "article"
  | "pronoun"
  | "conjunction"
  | "preposition"
  | "question_word"
  | "verb_form"
  | "adverb"
  | "filler"
  | "number"
  | "other";

export interface VocabEntry {
  id: string;
  userId: string;
  spanish: string;
  normalizedSpanish: string;
  english: string;
  entryType: EntryType;
  lemma: string | null;
  exampleSentence: string | null;
  topicId: string | null;
  topicName?: string | null;
  grammarTag: string | null;
  comprehensionScore: number;
  speakingScore: number;
  status: EntryStatus;
  allowedInTutorSpeech: boolean;
  allowRelatedForms: boolean;
  dateLearned: string | null;
  lastPracticedAt: string | null;
  timesHeard: number;
  timesUnderstood: number;
  timesUsedCorrectly: number;
  timesUsedIncorrectly: number;
  timesExplanationRequested: number;
  source: string | null;
  notes: string | null;
  forms?: VocabForm[];
}

export interface VocabForm {
  id: string;
  entryId: string;
  form: string;
  formNormalized: string;
  tense: string | null;
  confidence: number;
  isGenerated: boolean;
}

export interface FillerWord {
  id?: string;
  word: string;
  wordNormalized: string;
  category: FillerCategory;
  lemma?: string | null;
  enabled: boolean;
}

export interface SessionSummary {
  wordsPracticed: number;
  wordsHeard: string[];
  wordsUsedCorrectly: string[];
  wordsUsedIncorrectly: string[];
  wordsExplained: string[];
  unauthorizedAttempts: string[];
  corrections: { original: string; corrected: string; note?: string }[];
  recommendedNext: string[];
  durationSeconds: number;
}

export interface ValidationResult {
  passes: boolean;
  familiarityPercent: number;
  approvedTokens: string[];
  unknownTokens: string[];
  totalTokens: number;
  reason: string | null;
}

export type PracticeEventType =
  | "heard"
  | "understood"
  | "used_correctly"
  | "used_incorrectly"
  | "corrected"
  | "explanation_requested"
  | "introduced"
  | "unknown_attempted";
