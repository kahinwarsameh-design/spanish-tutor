// Transparent Leitner-box scheduling for flashcards. Pure + unit-tested.
// Correct answer → next box (longer gap). Wrong answer → back to box 1, due now.

export const MAX_BOX = 5;

/** Days until the next review after a CORRECT answer in the given (new) box. */
export const BOX_INTERVALS_DAYS: Record<number, number> = {
  1: 0, // still learning — again today
  2: 1,
  3: 2,
  4: 4,
  5: 8,
};

export interface ReviewResult {
  box: number;
  dueAt: Date;
}

export function applyReview(currentBox: number, correct: boolean, now: Date = new Date()): ReviewResult {
  const box = correct ? Math.min(MAX_BOX, currentBox + 1) : 1;
  const days = correct ? BOX_INTERVALS_DAYS[box] : 0;
  const dueAt = new Date(now.getTime() + days * 24 * 3600 * 1000);
  return { box, dueAt };
}

/** A card in the top box that keeps being answered correctly is promotion-worthy. */
export function isPromotionCandidate(box: number, timesCorrect: number): boolean {
  return box >= MAX_BOX && timesCorrect >= MAX_BOX;
}
