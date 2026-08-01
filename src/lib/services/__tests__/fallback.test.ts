import { describe, expect, it } from "vitest";
import { buildFallback } from "../fallback";
import { buildKnowledgeBase, emptyKnowledgeBase, validateResponse } from "../validator";

describe("buildFallback", () => {
  it("returns a sentence that validates against a typical beginner KB", () => {
    const kb = buildKnowledgeBase({
      entries: [],
      forms: [],
      glue: ["muy", "bien", "y", "tú", "sí", "no", "qué", "más", "vale", "hoy", "cómo", "estás", "tienes"],
    });
    const fallback = buildFallback(kb, true);
    expect(validateResponse(fallback.spanish, kb, "locked").passes).toBe(true);
    expect(fallback.english).toContain("kept it simple");
  });

  it("degrades to the minimal '¿Sí?' when the learner knows almost nothing", () => {
    const kb = emptyKnowledgeBase();
    const fallback = buildFallback(kb, false);
    expect(fallback.spanish).toBe("¿Sí?");
  });

  it("preserves a pending correction", () => {
    const kb = emptyKnowledgeBase();
    const correction = { original: "yo comer", corrected: "yo como" };
    // minimal KB fails all candidates → last resort drops corrections by design
    const minimal = buildFallback(kb, true, correction);
    expect(minimal.spanish).toBe("¿Sí?");

    const richKb = buildKnowledgeBase({
      entries: [],
      forms: [],
      glue: ["muy", "bien", "y", "tú"],
    });
    const withCorrection = buildFallback(richKb, true, correction);
    expect(withCorrection.correction).toEqual(correction);
  });
});
