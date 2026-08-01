import { describe, expect, it } from "vitest";
import { coerceRow, detectColumnMapping } from "../importService";

describe("detectColumnMapping", () => {
  it("detects the sample template headers", () => {
    const headers = [
      "Spanish", "English", "Type", "Lemma", "Exact Forms", "Example", "Topic",
      "Grammar Tag", "Comprehension", "Speaking", "Status", "Allowed", "Date Learned", "Notes",
    ];
    const mapping = detectColumnMapping(headers);
    expect(mapping.spanish).toBe(0);
    expect(mapping.english).toBe(1);
    expect(mapping.entryType).toBe(2);
    expect(mapping.exactForms).toBe(4);
    expect(mapping.allowedInTutorSpeech).toBe(11);
    expect(mapping.notes).toBe(13);
  });

  it("detects case-insensitive and synonym headers", () => {
    const mapping = detectColumnMapping(["palabra", "translation", "tipo"]);
    expect(mapping.spanish).toBe(0);
    expect(mapping.english).toBe(1);
    expect(mapping.entryType).toBe(2);
  });

  it("leaves unknown headers unmapped", () => {
    const mapping = detectColumnMapping(["Foo", "Bar"]);
    expect(mapping.spanish).toBeUndefined();
  });
});

describe("coerceRow", () => {
  const mapping = detectColumnMapping(["Spanish", "English", "Type", "Exact Forms", "Status", "Allowed", "Comprehension"]);

  it("coerces a valid row", () => {
    const row = coerceRow(["comer", "to eat", "verb", "como; comí", "learning", "yes", "60"], 2, mapping);
    expect(row.error).toBeNull();
    expect(row.input?.spanish).toBe("comer");
    expect(row.input?.entryType).toBe("verb");
    expect(row.input?.exactForms).toEqual(["como", "comí"]);
    expect(row.input?.allowedInTutorSpeech).toBe(true);
    expect(row.input?.comprehensionScore).toBe(60);
  });

  it("rejects rows without Spanish", () => {
    const row = coerceRow(["", "empty", "word", "", "", "", ""], 3, mapping);
    expect(row.error).toBe("Missing Spanish text");
    expect(row.input).toBeNull();
  });

  it("rejects unknown types with a clear message", () => {
    const row = coerceRow(["hola", "hi", "banana", "", "", "", ""], 4, mapping);
    expect(row.error).toContain("banana");
  });

  it("maps type synonyms like 'verb form' and 'grammar structure'", () => {
    expect(coerceRow(["comí", "", "verb form", "", "", "", ""], 2, mapping).input?.entryType).toBe("verb_form");
    expect(coerceRow(["me gusta", "", "grammar structure", "", "", "", ""], 2, mapping).input?.entryType).toBe("grammar");
  });

  it("defaults type by word count when unmapped", () => {
    expect(coerceRow(["pollo", "", "", "", "", "", ""], 2, mapping).input?.entryType).toBe("word");
    expect(coerceRow(["tengo hambre", "", "", "", "", "", ""], 2, mapping).input?.entryType).toBe("phrase");
  });

  it("coerces boolean-ish Allowed values", () => {
    expect(coerceRow(["hola", "", "", "", "", "no", ""], 2, mapping).input?.allowedInTutorSpeech).toBe(false);
    expect(coerceRow(["hola", "", "", "", "", "TRUE", ""], 2, mapping).input?.allowedInTutorSpeech).toBe(true);
  });

  it("scales 0–10 scores to 0–100", () => {
    expect(coerceRow(["hola", "", "", "", "", "", "7"], 2, mapping).input?.comprehensionScore).toBe(70);
    expect(coerceRow(["hola", "", "", "", "", "", "85"], 2, mapping).input?.comprehensionScore).toBe(85);
  });
});
