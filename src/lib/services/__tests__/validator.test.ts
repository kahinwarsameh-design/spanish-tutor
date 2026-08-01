import { describe, expect, it } from "vitest";
import { buildKnowledgeBase, validateResponse, type KnowledgeBase } from "../validator";

function kb(overrides: Partial<Parameters<typeof buildKnowledgeBase>[0]> = {}): KnowledgeBase {
  return buildKnowledgeBase({
    entries: [
      { normalized: "pollo", entryType: "word", lemma: null, allowRelatedForms: false },
      { normalized: "agua", entryType: "word", lemma: null, allowRelatedForms: false },
      { normalized: "tengo hambre", entryType: "phrase", lemma: null, allowRelatedForms: false },
      { normalized: "comer", entryType: "verb", lemma: "comer", allowRelatedForms: false },
      { normalized: "hablar", entryType: "verb", lemma: "hablar", allowRelatedForms: true },
    ],
    forms: ["como", "comes", "comí"],
    glue: ["el", "la", "un", "una", "y", "qué", "yo", "tú", "es", "muy", "bien", "por favor", "sí", "no", "de", "en", "a", "con"],
    ...overrides,
  });
}

describe("buildKnowledgeBase", () => {
  it("separates words, phrases and glue", () => {
    const base = kb();
    expect(base.knownWords.has("pollo")).toBe(true);
    expect(base.knownPhrases.has("tengo hambre")).toBe(true);
    expect(base.glueWords.has("el")).toBe(true);
    expect(base.knownPhrases.has("por favor")).toBe(true);
  });

  it("only registers flexible lemmas when allowed", () => {
    const base = kb();
    expect(base.flexibleLemmas.has("hablar")).toBe(true);
    expect(base.flexibleLemmas.has("comer")).toBe(false);
  });
});

describe("validateResponse — known content", () => {
  it("passes a sentence made of known words and glue", () => {
    const result = validateResponse("Yo como el pollo.", kb(), "locked");
    expect(result.passes).toBe(true);
    expect(result.familiarityPercent).toBe(100);
    expect(result.unknownTokens).toEqual([]);
  });

  it("matches approved phrases as a unit", () => {
    const result = validateResponse("Sí, tengo hambre.", kb(), "locked");
    expect(result.passes).toBe(true);
  });

  it("accepts exact recorded conjugations", () => {
    expect(validateResponse("Comí pollo.", kb(), "locked").passes).toBe(true);
  });
});

describe("validateResponse — unknown content", () => {
  it("rejects unknown conjugations of known infinitives (comer ≠ comerás)", () => {
    const result = validateResponse("Comerás pollo.", kb(), "locked");
    expect(result.passes).toBe(false);
    expect(result.unknownTokens).toContain("comerás");
  });

  it("accepts inflections only for allow_related_forms verbs", () => {
    // hablar has allowRelatedForms=true → hablas passes
    expect(validateResponse("Tú hablas bien.", kb(), "locked").passes).toBe(true);
    // comer does not → comerás fails (checked above)
  });

  it("rejects sentences with unknown vocabulary in locked mode", () => {
    const result = validateResponse("El ornitorrinco es magnífico.", kb(), "locked");
    expect(result.passes).toBe(false);
    expect(result.unknownTokens).toEqual(expect.arrayContaining(["ornitorrinco", "magnífico"]));
    expect(result.reason).toBeTruthy();
  });
});

describe("validateResponse — strictness thresholds", () => {
  // 1 unknown word out of 10 → 90% familiar
  const sentence = "Yo como el pollo y el pollo es muy sabroso";

  it("locked rejects any unknown token", () => {
    expect(validateResponse(sentence, kb(), "locked").passes).toBe(false);
  });

  it("comfortable tolerates one simple unknown at ≥95%", () => {
    // 10 tokens, 1 unknown = 90% → still fails comfortable (95%)
    expect(validateResponse(sentence, kb(), "comfortable").passes).toBe(false);
  });

  it("growth passes at ~90% familiar", () => {
    const result = validateResponse(sentence, kb(), "growth");
    expect(result.familiarityPercent).toBeGreaterThanOrEqual(85);
    expect(result.passes).toBe(true);
  });

  it("challenge is permissive", () => {
    expect(validateResponse(sentence, kb(), "challenge").passes).toBe(true);
  });
});

describe("validateResponse — special tokens", () => {
  it("allows numbers", () => {
    expect(validateResponse("El agua es 2 euros", kb(), "growth").unknownTokens).not.toContain("2");
  });

  it("allows mid-sentence proper nouns but not sentence-initial capitals", () => {
    const result = validateResponse("Yo como con María.", kb(), "locked");
    expect(result.passes).toBe(true);
  });

  it("allows words the learner used this session (echo)", () => {
    const base = kb();
    base.sessionEchoWords.add("gimnasio");
    expect(validateResponse("¿Qué es el gimnasio?", base, "locked").passes).toBe(true);
  });

  it("handles contractions through glue", () => {
    // "del" expands to de + el, both glue
    expect(validateResponse("El agua del pollo", kb(), "locked").passes).toBe(true);
  });
});

describe("validateResponse — edge cases", () => {
  it("passes empty strings", () => {
    expect(validateResponse("", kb(), "locked").passes).toBe(true);
  });

  it("is deterministic", () => {
    const a = validateResponse("Comerás pollo mañana.", kb(), "locked");
    const b = validateResponse("Comerás pollo mañana.", kb(), "locked");
    expect(a).toEqual(b);
  });
});
