// Pure scoring rules — deliberately simple and transparent. Tune freely.
// This is a heuristic, not a scientifically validated spaced-repetition model.

export const SCORE_DELTAS: Record<string, { comprehension: number; speaking: number }> = {
  heard: { comprehension: +2, speaking: 0 },
  understood: { comprehension: +4, speaking: 0 },
  used_correctly: { comprehension: +2, speaking: +5 },
  used_incorrectly: { comprehension: 0, speaking: -3 },
  corrected: { comprehension: 0, speaking: -2 },
  explanation_requested: { comprehension: -6, speaking: 0 },
  introduced: { comprehension: +1, speaking: 0 },
};

export const clampScore = (n: number): number => Math.max(0, Math.min(100, Math.round(n)));

/** Apply event counts to a score pair. */
export function applyDeltas(
  comprehension: number,
  speaking: number,
  counts: Record<string, number>
): { comprehension: number; speaking: number } {
  let c = comprehension;
  let s = speaking;
  for (const [type, count] of Object.entries(counts)) {
    const delta = SCORE_DELTAS[type];
    if (!delta) continue;
    c += delta.comprehension * count;
    s += delta.speaking * count;
  }
  return { comprehension: clampScore(c), speaking: clampScore(s) };
}

/**
 * Status transitions from scores:
 * - "active" needs solid speaking AND comprehension
 * - "passive" = understood but not yet produced reliably
 * - low comprehension drops back to "learning"
 * - "paused" is never auto-changed
 */
export function statusFromScores(comprehension: number, speaking: number, current: string): string {
  if (current === "paused") return current;
  if (speaking >= 60 && comprehension >= 70) return "active";
  if (comprehension >= 60 && speaking < 60) return "passive";
  if (comprehension < 40) return "learning";
  return current;
}
