// Deterministic safe fallback sentences, used when generation repeatedly
// fails validation. Pure module (no server deps) so it is unit-testable.

import type { KnowledgeBase } from "./validator";
import { validateResponse } from "./validator";

export interface FallbackResponse {
  type: "chat";
  spanish: string;
  translation: string;
  english: string | null;
  correction: { original: string; corrected: string } | null;
  explainedWord: null;
}

const CANDIDATES: { spanish: string; translation: string }[] = [
  { spanish: "Muy bien. ¿Y tú?", translation: "Very good. And you?" },
  { spanish: "¿Sí? ¿Qué más?", translation: "Yes? What else?" },
  { spanish: "Vale. ¿Y qué más?", translation: "OK. And what else?" },
  { spanish: "Muy bien. ¿Qué tienes hoy?", translation: "Very good. What do you have today?" },
  { spanish: "¿Cómo estás hoy?", translation: "How are you today?" },
  { spanish: "Sí, muy bien.", translation: "Yes, very good." },
];

/** First candidate that validates against the learner's knowledge wins. */
export function buildFallback(
  kb: KnowledgeBase,
  hadFailedAttempt: boolean,
  correction: { original: string; corrected: string } | null = null
): FallbackResponse {
  for (const c of CANDIDATES) {
    if (validateResponse(c.spanish, kb, "locked").passes) {
      return {
        type: "chat",
        spanish: c.spanish,
        translation: c.translation,
        english: hadFailedAttempt
          ? "I couldn't say what I wanted using only words you've learned, so I kept it simple."
          : null,
        correction,
        explainedWord: null,
      };
    }
  }
  return {
    type: "chat",
    spanish: "¿Sí?",
    translation: "Yes?",
    english: null,
    correction: null,
    explainedWord: null,
  };
}
