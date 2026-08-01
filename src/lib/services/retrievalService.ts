// Selects which vocabulary goes INTO the model prompt. The validator always
// checks against the learner's FULL knowledge — this only limits what the
// model is actively encouraged to use, so prompts stay small as vocab grows.

import type { ConversationMode, VocabEntry } from "@/lib/types";

export interface RetrievalContext {
  mode: ConversationMode;
  scenario: string | null;
  topic: string | null;
  /** Normalized words already used in this session (learner or tutor). */
  sessionWords: Set<string>;
}

export interface PromptVocab {
  /** Entries to show the model, ordered by priority. */
  entries: VocabEntry[];
  /** Weak/overdue entries the tutor should deliberately reuse. */
  targetWords: VocabEntry[];
}

const MAX_PROMPT_ENTRIES = 180;
const MAX_TARGET_WORDS = 8;

const OVERDUE_DAYS = 7;

function isWeak(e: VocabEntry): boolean {
  return e.comprehensionScore < 40 || e.speakingScore < 25;
}

function isOverdue(e: VocabEntry): boolean {
  if (!e.lastPracticedAt) return e.status !== "mastered";
  return Date.now() - new Date(e.lastPracticedAt).getTime() > OVERDUE_DAYS * 24 * 3600 * 1000;
}

/**
 * Score-based retrieval. Transparent on purpose:
 *  +4 matches the selected topic/scenario
 *  +3 weak (low comprehension or speaking score)
 *  +2 already used in this session (keep context coherent)
 *  +2 overdue for practice
 *  +1 recently learned (last 14 days)
 *  +1 active status
 *  -5 paused
 */
export function selectPromptVocab(all: VocabEntry[], ctx: RetrievalContext): PromptVocab {
  const usable = all.filter((e) => e.allowedInTutorSpeech && e.status !== "paused");
  const topicNeedle = (ctx.topic ?? ctx.scenario ?? "").toLowerCase();
  const twoWeeksAgo = Date.now() - 14 * 24 * 3600 * 1000;

  const scored = usable.map((e) => {
    let score = 0;
    if (topicNeedle && (e.topicName ?? "").toLowerCase().includes(topicNeedle)) score += 4;
    if (isWeak(e)) score += 3;
    if (ctx.sessionWords.has(e.normalizedSpanish)) score += 2;
    if (isOverdue(e)) score += 2;
    if (e.dateLearned && new Date(e.dateLearned).getTime() > twoWeeksAgo) score += 1;
    if (e.status === "active") score += 1;
    return { entry: e, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const entries = scored.slice(0, MAX_PROMPT_ENTRIES).map((s) => s.entry);

  // Review mode targets the weakest/overdue words; other modes still nudge
  // a few weak words back into rotation.
  const targetPool = usable
    .filter((e) => isWeak(e) || isOverdue(e))
    .sort((a, b) => a.comprehensionScore - b.comprehensionScore);
  const targetWords = targetPool.slice(0, ctx.mode === "review" ? MAX_TARGET_WORDS : 4);

  return { entries, targetWords };
}
