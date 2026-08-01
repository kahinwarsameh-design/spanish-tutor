import { describe, expect, it } from "vitest";
import {
  expandRegularVariants,
  isNumericToken,
  normalizeText,
  normalizeToken,
  parseExactForms,
  tokenize,
} from "../normalization";

describe("normalizeToken", () => {
  it("lowercases and strips punctuation but keeps accents", () => {
    expect(normalizeToken("¡Comí!")).toBe("comí");
    expect(normalizeToken("¿Qué?")).toBe("qué");
    expect(normalizeToken("Hola,")).toBe("hola");
  });
});

describe("normalizeText", () => {
  it("normalizes full phrases", () => {
    expect(normalizeText("¿Tengo hambre?")).toBe("tengo hambre");
    expect(normalizeText("  La   cuenta, por favor.  ")).toBe("la cuenta por favor");
  });
});

describe("tokenize", () => {
  it("splits, normalizes and keeps accents", () => {
    const tokens = tokenize("¿Qué comiste ayer?");
    expect(tokens.map((t) => t.normalized)).toEqual(["qué", "comiste", "ayer"]);
  });

  it("expands contractions del and al", () => {
    expect(tokenize("Vengo del mercado").map((t) => t.normalized)).toEqual([
      "vengo", "de", "el", "mercado",
    ]);
    expect(tokenize("Voy al cine").map((t) => t.normalized)).toEqual([
      "voy", "a", "el", "cine",
    ]);
  });

  it("drops empty tokens from stray punctuation", () => {
    expect(tokenize("hola — ¿qué tal? …").map((t) => t.normalized)).toEqual([
      "hola", "qué", "tal",
    ]);
  });
});

describe("isNumericToken", () => {
  it("accepts integers and decimals", () => {
    expect(isNumericToken("25")).toBe(true);
    expect(isNumericToken("3,50")).toBe(true);
    expect(isNumericToken("tres")).toBe(false);
  });
});

describe("parseExactForms", () => {
  it("splits on commas and semicolons", () => {
    expect(parseExactForms("como, comes; come")).toEqual(["como", "comes", "come"]);
    expect(parseExactForms("")).toEqual([]);
    expect(parseExactForms(null)).toEqual([]);
  });
});

describe("expandRegularVariants", () => {
  it("generates regular plurals", () => {
    expect(expandRegularVariants("mesa", "word")).toContain("mesas");
    expect(expandRegularVariants("color", "word")).toContain("colores");
    expect(expandRegularVariants("lápiz", "word")).toContain("lápices");
  });

  it("generates gender variants for -o/-a words", () => {
    const variants = expandRegularVariants("rojo", "word");
    expect(variants).toContain("roja");
    expect(variants).toContain("rojas");
  });

  it("never expands verbs — infinitives do not unlock conjugations", () => {
    expect(expandRegularVariants("comer", "verb")).toEqual([]);
    expect(expandRegularVariants("hablar", "verb")).toEqual([]);
  });

  it("does not expand phrases", () => {
    expect(expandRegularVariants("tengo hambre", "phrase")).toEqual([]);
  });
});
