import { describe, expect, it } from "vitest";
import { applyDeltas, clampScore, statusFromScores } from "../scoring";

describe("applyDeltas", () => {
  it("raises comprehension when heard and speaking when used correctly", () => {
    const result = applyDeltas(50, 30, { heard: 2, used_correctly: 1 });
    expect(result.comprehension).toBe(50 + 2 * 2 + 2);
    expect(result.speaking).toBe(30 + 5);
  });

  it("lowers comprehension on explanation requests", () => {
    const result = applyDeltas(50, 30, { explanation_requested: 1 });
    expect(result.comprehension).toBe(44);
  });

  it("clamps to 0–100", () => {
    expect(applyDeltas(99, 99, { used_correctly: 5 }).speaking).toBe(100);
    expect(applyDeltas(2, 2, { explanation_requested: 3 }).comprehension).toBe(0);
  });

  it("ignores unknown event types", () => {
    expect(applyDeltas(50, 50, { bogus: 10 })).toEqual({ comprehension: 50, speaking: 50 });
  });
});

describe("clampScore", () => {
  it("clamps and rounds", () => {
    expect(clampScore(-5)).toBe(0);
    expect(clampScore(105)).toBe(100);
    expect(clampScore(49.6)).toBe(50);
  });
});

describe("statusFromScores", () => {
  it("promotes to active with strong speaking + comprehension", () => {
    expect(statusFromScores(80, 65, "learning")).toBe("active");
  });

  it("marks passive when understood but not produced", () => {
    expect(statusFromScores(70, 20, "learning")).toBe("passive");
  });

  it("demotes to learning when comprehension is low", () => {
    expect(statusFromScores(30, 80, "active")).toBe("learning");
  });

  it("never auto-unpauses", () => {
    expect(statusFromScores(90, 90, "paused")).toBe("paused");
  });
});
