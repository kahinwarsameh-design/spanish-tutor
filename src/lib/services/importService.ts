// Import mapping + row coercion. Used by BOTH the client wizard (column
// auto-detection, preview) and the server import route (final validation).
// No server-only imports here.

import { z } from "zod";
import { vocabEntryInputSchema, type VocabEntryInput } from "@/lib/schemas";
import { parseExactForms } from "./normalization";

export const IMPORT_FIELDS = [
  "spanish",
  "english",
  "entryType",
  "lemma",
  "exactForms",
  "exampleSentence",
  "topicName",
  "grammarTag",
  "comprehensionScore",
  "speakingScore",
  "status",
  "allowedInTutorSpeech",
  "dateLearned",
  "notes",
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number];

export const FIELD_LABELS: Record<ImportField, string> = {
  spanish: "Spanish",
  english: "English",
  entryType: "Type",
  lemma: "Lemma",
  exactForms: "Exact Forms",
  exampleSentence: "Example",
  topicName: "Topic",
  grammarTag: "Grammar Tag",
  comprehensionScore: "Comprehension",
  speakingScore: "Speaking",
  status: "Status",
  allowedInTutorSpeech: "Allowed",
  dateLearned: "Date Learned",
  notes: "Notes",
};

/** Header-name synonyms for auto-detection (lowercased, trimmed). */
const HEADER_SYNONYMS: Record<ImportField, string[]> = {
  spanish: ["spanish", "español", "espanol", "es", "word", "palabra", "term"],
  english: ["english", "inglés", "ingles", "en", "translation", "meaning"],
  entryType: ["type", "entry type", "entrytype", "kind", "tipo"],
  lemma: ["lemma", "base", "base form", "infinitive", "infinitivo"],
  exactForms: ["exact forms", "forms", "exactforms", "conjugations", "known forms", "formas"],
  exampleSentence: ["example", "example sentence", "ejemplo", "sample"],
  topicName: ["topic", "category", "tema", "categoría", "categoria"],
  grammarTag: ["grammar tag", "grammar", "grammartag", "gramática", "gramatica", "tag"],
  comprehensionScore: ["comprehension", "comprehension score", "understanding", "comprensión", "comprension"],
  speakingScore: ["speaking", "speaking score", "production", "habla"],
  status: ["status", "state", "estado"],
  allowedInTutorSpeech: ["allowed", "allowed in tutor speech", "tutor may use", "permitido", "use"],
  dateLearned: ["date learned", "date", "learned", "fecha", "datelearned"],
  notes: ["notes", "note", "comments", "notas"],
};

/** Guess which import field each spreadsheet column corresponds to. */
export function detectColumnMapping(headers: string[]): Partial<Record<ImportField, number>> {
  const mapping: Partial<Record<ImportField, number>> = {};
  const used = new Set<number>();
  for (const field of IMPORT_FIELDS) {
    const synonyms = HEADER_SYNONYMS[field];
    for (let i = 0; i < headers.length; i++) {
      if (used.has(i)) continue;
      const h = headers[i].toLowerCase().trim();
      if (synonyms.includes(h)) {
        mapping[field] = i;
        used.add(i);
        break;
      }
    }
  }
  return mapping;
}

const TYPE_SYNONYMS: Record<string, VocabEntryInput["entryType"]> = {
  word: "word", palabra: "word", noun: "word", adjective: "word", adverb: "word",
  phrase: "phrase", frase: "phrase",
  sentence: "sentence", oración: "sentence", oracion: "sentence",
  verb: "verb", verbo: "verb",
  "verb form": "verb_form", verb_form: "verb_form", verbform: "verb_form", conjugation: "verb_form",
  grammar: "grammar", "grammar structure": "grammar", "grammar concept": "grammar", structure: "grammar",
  expression: "expression", expresión: "expression", expresion: "expression", idiom: "expression",
  filler: "filler", "filler word": "filler", muletilla: "filler",
};

const STATUS_SYNONYMS: Record<string, VocabEntryInput["status"]> = {
  active: "active", activo: "active",
  passive: "passive", pasivo: "passive",
  learning: "learning", aprendiendo: "learning", new: "learning",
  mastered: "mastered", dominado: "mastered", known: "mastered",
  paused: "paused", pausado: "paused",
};

function coerceBool(raw: string): boolean {
  return !["no", "false", "0", "n", "off"].includes(raw.toLowerCase().trim());
}

function coerceScore(raw: string): number | undefined {
  const n = Number(raw.replace(",", "."));
  if (Number.isNaN(n)) return undefined;
  // Values 0–10 are treated as a 0–10 scale and multiplied up; clamp to 0–100.
  const value = n > 0 && n <= 10 ? n * 10 : n;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function coerceDate(raw: string): string | undefined {
  const t = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toISOString().slice(0, 10);
}

export interface RowIssue {
  rowNumber: number;
  message: string;
}

export interface CoercedRow {
  rowNumber: number;
  input: VocabEntryInput | null;
  error: string | null;
  raw: string[];
}

/**
 * Convert one spreadsheet row into a validated VocabEntryInput using the
 * confirmed column mapping. Returns the row with either input or error.
 */
export function coerceRow(
  raw: string[],
  rowNumber: number,
  mapping: Partial<Record<ImportField, number>>
): CoercedRow {
  const get = (field: ImportField): string => {
    const idx = mapping[field];
    if (idx === undefined || idx < 0 || idx >= raw.length) return "";
    return String(raw[idx] ?? "").trim();
  };

  const spanish = get("spanish");
  if (!spanish) {
    return { rowNumber, input: null, error: "Missing Spanish text", raw };
  }

  const typeRaw = get("entryType").toLowerCase();
  const entryType = typeRaw ? TYPE_SYNONYMS[typeRaw] : undefined;
  if (typeRaw && !entryType) {
    return { rowNumber, input: null, error: `Unknown type "${get("entryType")}"`, raw };
  }

  const statusRaw = get("status").toLowerCase();
  const status = statusRaw ? STATUS_SYNONYMS[statusRaw] : undefined;
  if (statusRaw && !status) {
    return { rowNumber, input: null, error: `Unknown status "${get("status")}"`, raw };
  }

  const candidate = {
    spanish,
    english: get("english"),
    entryType: entryType ?? (spanish.includes(" ") ? ("phrase" as const) : ("word" as const)),
    lemma: get("lemma") || undefined,
    exactForms: parseExactForms(get("exactForms")),
    exampleSentence: get("exampleSentence") || undefined,
    topicName: get("topicName") || undefined,
    grammarTag: get("grammarTag") || undefined,
    comprehensionScore: get("comprehensionScore") ? coerceScore(get("comprehensionScore")) : undefined,
    speakingScore: get("speakingScore") ? coerceScore(get("speakingScore")) : undefined,
    status,
    allowedInTutorSpeech: get("allowedInTutorSpeech") ? coerceBool(get("allowedInTutorSpeech")) : undefined,
    dateLearned: get("dateLearned") ? coerceDate(get("dateLearned")) : undefined,
    notes: get("notes") || undefined,
  };

  // Drop undefined keys so schema defaults apply.
  const cleaned = Object.fromEntries(
    Object.entries(candidate).filter(([, v]) => v !== undefined)
  );

  const parsed = vocabEntryInputSchema.safeParse(cleaned);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { rowNumber, input: null, error: `${issue.path.join(".")}: ${issue.message}`, raw };
  }
  return { rowNumber, input: parsed.data, error: null, raw };
}

export const duplicateStrategySchema = z.enum(["skip", "merge", "overwrite"]);
export type DuplicateStrategy = z.infer<typeof duplicateStrategySchema>;

/** Server request body for the import commit. */
export const importCommitSchema = z.object({
  filename: z.string().max(200),
  fileType: z.enum(["csv", "xlsx"]),
  duplicateStrategy: duplicateStrategySchema,
  rows: z
    .array(
      z.object({
        rowNumber: z.number().int().min(1),
        input: vocabEntryInputSchema,
      })
    )
    .min(1)
    .max(5000),
});
