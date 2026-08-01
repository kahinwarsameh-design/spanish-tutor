import "server-only";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getOpenAI, MODELS } from "@/lib/openai";
import type { ConversationMode, PracticeEventType, Strictness, VocabEntry } from "@/lib/types";
import { normalizeText, tokenize } from "./normalization";
import { buildKnowledgeBase, validateResponse, type KnowledgeBase } from "./validator";
import { buildFallback } from "./fallback";
import { describeStep, WRAPUP_INSTRUCTION, type LessonPlan } from "./lessonPlanService";
import { listEntries } from "./vocabService";
import { enabledGlueNormalized } from "./glueService";
import { getPreferences, type Preferences } from "./preferencesService";
import { selectPromptVocab, type PromptVocab } from "./retrievalService";
import {
  buildSystemPrompt,
  rewriteInstruction,
  TUTOR_RESPONSE_JSON_SCHEMA,
} from "./tutorPromptService";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = SupabaseClient<any, "public", any>;

const MAX_GENERATION_ATTEMPTS = 3; // 1 initial + 2 rewrites
const HISTORY_TURNS = 16;

export const tutorResponseSchema = z.object({
  type: z.enum(["chat", "explain"]),
  spanish: z.string(),
  translation: z.string(),
  english: z.string().nullable(),
  correction: z.object({ original: z.string(), corrected: z.string() }).nullable(),
  explainedWord: z.string().nullable(),
});

export type TutorResponse = z.infer<typeof tutorResponseSchema>;

export interface SessionRow {
  id: string;
  user_id: string;
  mode: ConversationMode;
  scenario: string | null;
  strictness: Strictness;
  topic: string | null;
  status: string;
  started_at: string;
  plan: LessonPlan | null;
  plan_step: number;
}

export interface ConversationContext {
  session: SessionRow;
  prefs: Preferences;
  entries: VocabEntry[];
  glue: string[];
  turns: { role: "user" | "tutor"; spanish_text: string; english_text: string | null; turn_index: number }[];
  kb: KnowledgeBase;
  /** normalized form → entry id, for practice-event logging. */
  formToEntry: Map<string, string>;
  promptVocab: PromptVocab;
  sessionWords: Set<string>;
}

export async function loadContext(db: Db, userId: string, sessionId: string): Promise<ConversationContext> {
  const { data: session, error } = await db
    .from("sessions")
    .select("*")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .single();
  if (error || !session) throw new Error("Session not found");

  const [prefs, entries, turnsRes] = await Promise.all([
    getPreferences(db, userId),
    listEntries(db, userId),
    db
      .from("turns")
      .select("role, spanish_text, english_text, turn_index")
      .eq("session_id", sessionId)
      .order("turn_index", { ascending: true }),
  ]);
  const glue = await enabledGlueNormalized(db, userId, prefs.glueLevel);
  const turns = (turnsRes.data ?? []) as ConversationContext["turns"];

  // Words the learner has produced this session — the tutor may echo them.
  const sessionWords = new Set<string>();
  for (const t of turns) {
    for (const tok of tokenize(t.spanish_text)) sessionWords.add(tok.normalized);
  }

  const allowedEntries = entries.filter((e) => e.allowedInTutorSpeech && e.status !== "paused");
  const kb = buildKnowledgeBase({
    entries: allowedEntries.map((e) => ({
      normalized: e.normalizedSpanish,
      entryType: e.entryType,
      lemma: e.lemma,
      allowRelatedForms: e.allowRelatedForms,
    })),
    forms: allowedEntries.flatMap((e) => (e.forms ?? []).map((f) => f.formNormalized)),
    glue,
  });
  for (const t of turns.filter((t) => t.role === "user")) {
    for (const tok of tokenize(t.spanish_text)) kb.sessionEchoWords.add(tok.normalized);
  }

  // For event logging: map every normalized surface back to its entry.
  const formToEntry = new Map<string, string>();
  for (const e of entries) {
    formToEntry.set(e.normalizedSpanish, e.id);
    for (const f of e.forms ?? []) formToEntry.set(f.formNormalized, e.id);
  }

  const promptVocab = selectPromptVocab(entries, {
    mode: session.mode,
    scenario: session.scenario,
    topic: session.topic,
    sessionWords,
  });

  return { session, prefs, entries, glue, turns, kb, formToEntry, promptVocab, sessionWords };
}

export interface GenerationOutcome {
  response: TutorResponse;
  validation: ReturnType<typeof validateResponse>;
  attempts: number;
  usedFallback: boolean;
}

/**
 * For lesson sessions: the instruction block for the current plan step,
 * or the wrap-up instruction when the plan is exhausted.
 * Returns null for non-plan sessions.
 */
export function stepInstruction(ctx: ConversationContext): { text: string; isWrapup: boolean } | null {
  const plan = ctx.session.plan;
  if (!plan || plan.steps.length === 0) return null;
  if (ctx.session.plan_step >= plan.steps.length) {
    return { text: WRAPUP_INSTRUCTION, isWrapup: true };
  }
  return { text: describeStep(plan, ctx.session.plan_step), isWrapup: false };
}

/**
 * The core loop: generate → validate → rewrite (max 2) → deterministic fallback.
 * Nothing leaves this function unless its Spanish passed the validator (or is
 * the guaranteed-safe fallback).
 */
export async function generateValidatedResponse(
  db: Db,
  ctx: ConversationContext,
  userMessage: string,
  extraInstruction?: string
): Promise<GenerationOutcome> {
  const openai = getOpenAI();
  const availableTopics = [
    ...new Set(ctx.entries.map((e) => e.topicName).filter((t): t is string => !!t)),
  ];
  const systemPrompt = buildSystemPrompt({
    mode: ctx.session.mode,
    scenario: ctx.session.scenario,
    strictness: ctx.session.strictness,
    vocab: ctx.promptVocab,
    glueWords: ctx.glue,
    sessionWords: [...ctx.sessionWords],
    availableTopics,
  });

  const history = ctx.turns.slice(-HISTORY_TURNS).map((t) => ({
    role: t.role === "tutor" ? ("assistant" as const) : ("user" as const),
    content: t.role === "tutor" ? t.spanish_text : t.spanish_text,
  }));

  const messages: { role: "system" | "user" | "assistant"; content: string }[] = [
    { role: "system", content: systemPrompt },
    ...history,
    { role: "user", content: extraInstruction ? `${extraInstruction}\n\n${userMessage}` : userMessage },
  ];

  let lastResponse: TutorResponse | null = null;

  for (let attempt = 1; attempt <= MAX_GENERATION_ATTEMPTS; attempt++) {
    const completion = await openai.chat.completions.create({
      model: MODELS.chat,
      messages,
      response_format: { type: "json_schema", json_schema: TUTOR_RESPONSE_JSON_SCHEMA as any },
      temperature: 0.7,
      max_tokens: 400,
    });

    const raw = completion.choices[0]?.message?.content ?? "";
    let parsed: TutorResponse;
    try {
      parsed = tutorResponseSchema.parse(JSON.parse(raw));
    } catch {
      // Malformed output — try again as if validation failed.
      messages.push({ role: "assistant", content: raw });
      messages.push({ role: "user", content: "Your output was not valid JSON matching the schema. Respond again in the exact JSON format." });
      continue;
    }

    const validation = validateResponse(parsed.spanish, ctx.kb, ctx.session.strictness);
    lastResponse = parsed;

    if (validation.passes) {
      return { response: parsed, validation, attempts: attempt, usedFallback: false };
    }

    // Log the rejected generation for debugging, then ask for a rewrite.
    await db.from("generation_failures").insert({
      user_id: ctx.session.user_id,
      session_id: ctx.session.id,
      proposed_text: parsed.spanish,
      unknown_tokens: validation.unknownTokens,
      reason: validation.reason ?? "failed validation",
      attempt,
    });

    messages.push({ role: "assistant", content: JSON.stringify(parsed) });
    messages.push({ role: "user", content: rewriteInstruction(validation.unknownTokens) });
  }

  // All attempts failed — use a deterministic fallback that is safe by construction.
  const fallback = buildFallback(ctx.kb, lastResponse !== null, lastResponse?.correction ?? null);
  const fallbackValidation = validateResponse(fallback.spanish, ctx.kb, ctx.session.strictness);
  return {
    response: fallback,
    validation: fallbackValidation,
    attempts: MAX_GENERATION_ATTEMPTS,
    usedFallback: true,
  };
}


export async function nextTurnIndex(db: Db, sessionId: string): Promise<number> {
  const { data } = await db
    .from("turns")
    .select("turn_index")
    .eq("session_id", sessionId)
    .order("turn_index", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data?.turn_index ?? -1) + 1;
}

export async function saveTurn(
  db: Db,
  ctx: { userId: string; sessionId: string },
  turn: {
    index: number;
    role: "user" | "tutor";
    spanish: string;
    english: string | null;
    isExplanation?: boolean;
    validation?: unknown;
  }
): Promise<void> {
  const { error } = await db.from("turns").insert({
    user_id: ctx.userId,
    session_id: ctx.sessionId,
    turn_index: turn.index,
    role: turn.role,
    spanish_text: turn.spanish,
    english_text: turn.english,
    is_explanation: turn.isExplanation ?? false,
    validation: turn.validation ?? null,
  });
  if (error) throw new Error(`saveTurn: ${error.message}`);
}

/** Log word-level practice events for a piece of Spanish text. */
export async function logPracticeEvents(
  db: Db,
  ctx: ConversationContext,
  text: string,
  eventType: PracticeEventType,
  extra?: { explainedWord?: string | null }
): Promise<void> {
  const events: { user_id: string; session_id: string; entry_id: string; form: string; event_type: string }[] = [];
  const seen = new Set<string>();

  const addEvent = (normalized: string, type: PracticeEventType) => {
    const entryId = ctx.formToEntry.get(normalized);
    if (!entryId || seen.has(`${entryId}:${type}`)) return;
    seen.add(`${entryId}:${type}`);
    events.push({
      user_id: ctx.session.user_id,
      session_id: ctx.session.id,
      entry_id: entryId,
      form: normalized,
      event_type: type,
    });
  };

  // Match phrases first (longest), then single tokens — mirrors the validator.
  const tokens = tokenize(text).map((t) => t.normalized);
  const full = normalizeText(text);
  for (const phrase of ctx.kb.knownPhrases) {
    if (phrase.includes(" ") && full.includes(phrase)) addEvent(phrase, eventType);
  }
  for (const tok of tokens) addEvent(tok, eventType);

  if (extra?.explainedWord) {
    addEvent(normalizeText(extra.explainedWord), "explanation_requested");
  }

  if (events.length > 0) {
    await db.from("practice_events").insert(events);
  }
}
