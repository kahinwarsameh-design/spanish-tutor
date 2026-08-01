import { describe, expect, it } from "vitest";
import { applyReview, BOX_INTERVALS_DAYS, isPromotionCandidate, MAX_BOX } from "../leitner";

const NOW = new Date("2026-08-01T12:00:00Z");
const days = (n: number) => n * 24 * 3600 * 1000;

describe("applyReview", () => {
  it("moves up one box on a correct answer", () => {
    const result = applyReview(2, true, NOW);
    expect(result.box).toBe(3);
    expect(result.dueAt.getTime()).toBe(NOW.getTime() + days(BOX_INTERVALS_DAYS[3]));
  });

  it("caps at the top box", () => {
    expect(applyReview(MAX_BOX, true, NOW).box).toBe(MAX_BOX);
  });

  it("resets to box 1, due immediately, on a wrong answer", () => {
    const result = applyReview(4, false, NOW);
    expect(result.box).toBe(1);
    expect(result.dueAt.getTime()).toBe(NOW.getTime());
  });

  it("intervals grow with the box", () => {
    let previous = -1;
    for (let box = 2; box <= MAX_BOX; box++) {
      expect(BOX_INTERVALS_DAYS[box]).toBeGreaterThan(previous);
      previous = BOX_INTERVALS_DAYS[box];
    }
  });
});

describe("isPromotionCandidate", () => {
  it("requires the top box and enough correct answers", () => {
    expect(isPromotionCandidate(5, 5)).toBe(true);
    expect(isPromotionCandidate(5, 2)).toBe(false);
    expect(isPromotionCandidate(3, 10)).toBe(false);
  });
});
