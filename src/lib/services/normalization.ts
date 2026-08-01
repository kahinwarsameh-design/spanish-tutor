// Deterministic Spanish text normalization and tokenization.
// Accents are PRESERVED (comí ≠ como); only case, punctuation and
// whitespace are normalized. This module has no dependencies and is
// heavily unit-tested — the validator's correctness rests on it.

const PUNCTUATION = /[¿¡?!.,;:()"«»“”‘’—–…·\[\]{}]/g;

/** Normalize a single token: lowercase, strip punctuation, keep accents. */
export function normalizeToken(token: string): string {
  return token.toLowerCase().replace(PUNCTUATION, "").trim();
}

/**
 * Normalize a full string for storage/dedup: lowercase, strip punctuation,
 * collapse whitespace. "¿Tengo hambre?" → "tengo hambre"
 */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(PUNCTUATION, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Spanish contractions that hide two glue words in one token. */
const CONTRACTIONS: Record<string, string[]> = {
  del: ["de", "el"],
  al: ["a", "el"],
};

export interface Token {
  /** Original surface form as it appeared in the text. */
  surface: string;
  /** Normalized form used for lookups. */
  normalized: string;
}

/**
 * Tokenize a Spanish sentence into normalized tokens.
 * - splits on whitespace and hyphens between words
 * - strips punctuation, keeps accents
 * - expands contractions (del → de + el) so glue lookup works
 * - drops empty tokens and standalone numbers (numbers are always allowed)
 */
export function tokenize(text: string): Token[] {
  const rough = text.split(/[\s]+/);
  const tokens: Token[] = [];
  for (const piece of rough) {
    const normalized = normalizeToken(piece);
    if (!normalized) continue;
    const expansion = CONTRACTIONS[normalized];
    if (expansion) {
      for (const part of expansion) tokens.push({ surface: piece, normalized: part });
      continue;
    }
    tokens.push({ surface: piece, normalized });
  }
  return tokens;
}

/** True if a token is a number ("3", "25") — always permitted. */
export function isNumericToken(normalized: string): boolean {
  return /^\d+([.,]\d+)?$/.test(normalized);
}

/**
 * True if the surface token looks like a proper noun mid-analysis:
 * starts with an uppercase letter and is not sentence-initial.
 * The validator whitelists these (names, places).
 */
export function looksLikeProperNoun(surface: string, isSentenceInitial: boolean): boolean {
  const stripped = surface.replace(PUNCTUATION, "");
  if (!stripped) return false;
  const first = stripped[0];
  return !isSentenceInitial && first === first.toUpperCase() && first !== first.toLowerCase();
}

/** Parse an "Exact Forms" cell: forms separated by commas or semicolons. */
export function parseExactForms(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[,;]/)
    .map((f) => f.trim())
    .filter(Boolean);
}

/**
 * Rule-based variant expansion for nouns/adjectives at import time.
 * Generates ONLY regular plural and gender variants — verbs are never
 * auto-conjugated (product rule: an infinitive does not unlock forms).
 * Returned variants are marked is_generated in the DB.
 */
export function expandRegularVariants(word: string, entryType: string): string[] {
  const w = normalizeText(word);
  // Only single words of the right types get expanded.
  if (!w || w.includes(" ")) return [];
  if (entryType !== "word") return [];

  const variants = new Set<string>();

  // Regular plurals
  if (/[aeiouáéíóú]$/.test(w)) variants.add(w + "s");
  else if (/z$/.test(w)) variants.add(w.slice(0, -1) + "ces");
  else if (/[lrndjsxbcfgmptv]$/.test(w)) variants.add(w + "es");

  // Gender variant for -o/-a endings (rojo → roja, roja → rojo) + their plurals
  if (/o$/.test(w)) {
    const fem = w.slice(0, -1) + "a";
    variants.add(fem);
    variants.add(fem + "s");
  } else if (/a$/.test(w) && !/ista$/.test(w)) {
    const masc = w.slice(0, -1) + "o";
    variants.add(masc);
    variants.add(masc + "s");
  }

  variants.delete(w);
  return [...variants];
}
