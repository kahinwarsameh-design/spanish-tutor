// The vocabulary-validation layer. Deterministic, no AI involved.
// Every tutor sentence passes through here BEFORE it is spoken.
//
// Matching order per token position:
//   1. approved multi-word phrases (longest match first — "tengo hambre" is one unit)
//   2. exact known forms / single-word entries
//   3. grammar-glue words for the user's level
//   4. numbers, proper nouns (not sentence-initial), words the learner
//      used earlier this session (echo allowance)
//   5. regular-inflection match, only for entries with allow_related_forms
//
// Strictness decides how many unknown tokens survive before failure.

import type { Strictness, ValidationResult } from "@/lib/types";
import { isNumericToken, looksLikeProperNoun, normalizeText, tokenize } from "./normalization";

export interface KnowledgeBase {
  /** Normalized single-word forms the learner knows (entries + exact forms + generated variants). */
  knownWords: Set<string>;
  /** Normalized multi-word phrases (learner phrases/sentences/expressions + multi-word glue). */
  knownPhrases: Set<string>;
  /** Normalized glue words for the user's level (single words only). */
  glueWords: Set<string>;
  /** Verb lemmas where the learner allowed related forms (normalized infinitives). */
  flexibleLemmas: Set<string>;
  /** Words the learner has said in the current session — the tutor may echo them. */
  sessionEchoWords: Set<string>;
}

export function emptyKnowledgeBase(): KnowledgeBase {
  return {
    knownWords: new Set(),
    knownPhrases: new Set(),
    glueWords: new Set(),
    flexibleLemmas: new Set(),
    sessionEchoWords: new Set(),
  };
}

interface KnowledgeInput {
  /** [normalized spanish, entryType, lemma, allowRelatedForms] per allowed entry. */
  entries: { normalized: string; entryType: string; lemma: string | null; allowRelatedForms: boolean }[];
  /** Normalized exact forms (from vocab_forms). */
  forms: string[];
  /** Normalized glue words/phrases with enabled flag already filtered. */
  glue: string[];
}

export function buildKnowledgeBase(input: KnowledgeInput): KnowledgeBase {
  const kb = emptyKnowledgeBase();
  for (const e of input.entries) {
    if (!e.normalized) continue;
    if (e.normalized.includes(" ")) kb.knownPhrases.add(e.normalized);
    else kb.knownWords.add(e.normalized);
    if (e.allowRelatedForms && e.lemma) {
      const lemma = normalizeText(e.lemma);
      if (/(ar|er|ir)(se)?$/.test(lemma)) kb.flexibleLemmas.add(lemma);
    }
  }
  for (const f of input.forms) {
    if (f) kb.knownWords.add(f);
  }
  for (const g of input.glue) {
    if (!g) continue;
    if (g.includes(" ")) kb.knownPhrases.add(g);
    else kb.glueWords.add(g);
  }
  return kb;
}

/** Minimum familiar-content percentage per strictness level. Locked additionally requires zero unknown tokens. */
export const STRICTNESS_THRESHOLDS: Record<Strictness, number> = {
  locked: 100,
  comfortable: 95,
  growth: 85,
  challenge: 60,
};

/** Max unknown tokens tolerated regardless of percentage (short sentences skew percentages). */
const MAX_UNKNOWN_TOKENS: Record<Strictness, number> = {
  locked: 0,
  comfortable: 1,
  growth: 3,
  challenge: 8,
};

// Common Spanish verb endings used ONLY for the allow_related_forms check.
const VERB_ENDINGS =
  /(?:o|as|a|amos|áis|an|es|e|emos|éis|en|imos|ís|é|aste|ó|asteis|aron|í|iste|ió|isteis|ieron|aba|abas|ábamos|abais|aban|ía|ías|íamos|íais|ían|aré|arás|ará|aremos|aréis|arán|eré|erás|erá|eremos|eréis|erán|iré|irás|irá|iremos|iréis|irán|aría|ería|iría|ado|ido|ando|iendo|ar|er|ir)$/;

function matchesFlexibleLemma(token: string, flexibleLemmas: Set<string>): boolean {
  if (flexibleLemmas.size === 0 || token.length < 3) return false;
  if (!VERB_ENDINGS.test(token)) return false;
  const stemOf = (lemma: string) => lemma.replace(/(ar|er|ir)(se)?$/, "");
  for (const lemma of flexibleLemmas) {
    const stem = stemOf(lemma);
    if (stem.length >= 2 && token.startsWith(stem) && token.length <= stem.length + 7) {
      return true;
    }
  }
  return false;
}

/**
 * Validate a proposed tutor sentence against the learner's knowledge.
 * Deterministic: same input, same verdict.
 */
export function validateResponse(
  text: string,
  kb: KnowledgeBase,
  strictness: Strictness
): ValidationResult {
  const tokens = tokenize(text);
  if (tokens.length === 0) {
    return { passes: true, familiarityPercent: 100, approvedTokens: [], unknownTokens: [], totalTokens: 0, reason: null };
  }

  // Index phrases by first word, longest first, for greedy matching.
  const phraseIndex = new Map<string, string[][]>();
  for (const phrase of kb.knownPhrases) {
    const parts = phrase.split(" ");
    const list = phraseIndex.get(parts[0]) ?? [];
    list.push(parts);
    phraseIndex.set(parts[0], list);
  }
  for (const list of phraseIndex.values()) list.sort((a, b) => b.length - a.length);

  const approved: string[] = [];
  const unknown: string[] = [];

  // Track sentence starts so sentence-initial capitals don't count as proper nouns.
  const sentenceInitial: boolean[] = tokens.map((_, i) => {
    if (i === 0) return true;
    return /[.?!…]$/.test(tokens[i - 1].surface);
  });

  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];

    // 1. Phrase match (greedy, longest first)
    const candidates = phraseIndex.get(tok.normalized);
    let phraseLen = 0;
    if (candidates) {
      for (const parts of candidates) {
        if (parts.length > 1 && i + parts.length <= tokens.length) {
          let ok = true;
          for (let j = 1; j < parts.length; j++) {
            if (tokens[i + j].normalized !== parts[j]) { ok = false; break; }
          }
          if (ok) { phraseLen = parts.length; break; }
        }
      }
    }
    if (phraseLen > 0) {
      for (let j = 0; j < phraseLen; j++) approved.push(tokens[i + j].normalized);
      i += phraseLen;
      continue;
    }

    // 2-5. Single-token checks
    const t = tok.normalized;
    const isKnown =
      kb.knownWords.has(t) ||
      kb.glueWords.has(t) ||
      kb.knownPhrases.has(t) ||
      kb.sessionEchoWords.has(t) ||
      isNumericToken(t) ||
      looksLikeProperNoun(tok.surface, sentenceInitial[i]) ||
      matchesFlexibleLemma(t, kb.flexibleLemmas);

    if (isKnown) approved.push(t);
    else unknown.push(t);
    i++;
  }

  const total = approved.length + unknown.length;
  const familiarityPercent = total === 0 ? 100 : Math.round((approved.length / total) * 1000) / 10;
  const threshold = STRICTNESS_THRESHOLDS[strictness];
  const maxUnknown = MAX_UNKNOWN_TOKENS[strictness];
  const passes = familiarityPercent >= threshold && unknown.length <= maxUnknown;

  return {
    passes,
    familiarityPercent,
    approvedTokens: approved,
    unknownTokens: [...new Set(unknown)],
    totalTokens: total,
    reason: passes
      ? null
      : `${unknown.length} unknown token(s) [${[...new Set(unknown)].join(", ")}] — ${familiarityPercent}% familiar, ${strictness} requires ≥${threshold}% and ≤${maxUnknown} unknown`,
  };
}
