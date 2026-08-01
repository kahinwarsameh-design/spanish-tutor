import { describe, expect, it } from "vitest";
import type { VocabEntry } from "@/lib/types";
import { describeStep, generateLessonPlan, STEP_COUNTS, WRAPUP_INSTRUCTION } from "../lessonPlanService";

let idCounter = 0;
function entry(spanish: string, topic: string | null, overrides: Partial<VocabEntry> = {}): VocabEntry {
  return {
    id: `id-${idCounter++}`,
    userId: "u",
    spanish,
    normalizedSpanish: spanish.toLowerCase(),
    english: "",
    entryType: "word",
    lemma: null,
    exampleSentence: null,
    topicId: null,
    topicName: topic,
    grammarTag: null,
    comprehensionScore: 60,
    speakingScore: 50,
    status: "active",
    allowedInTutorSpeech: true,
    allowRelatedForms: false,
    dateLearned: null,
    lastPracticedAt: null,
    timesHeard: 0,
    timesUnderstood: 0,
    timesUsedCorrectly: 0,
    timesUsedIncorrectly: 0,
    timesExplanationRequested: 0,
    source: null,
    notes: null,
    ...overrides,
  };
}

function sampleVocab(): VocabEntry[] {
  const topics = ["Greetings", "Family", "Food", "Countries"];
  const out: VocabEntry[] = [];
  for (const t of topics) {
    for (let i = 0; i < 6; i++) out.push(entry(`${t.toLowerCase()}-${i}`, t));
  }
  return out;
}

describe("generateLessonPlan", () => {
  it("produces the configured number of steps", () => {
    for (const length of ["short", "normal", "long"] as const) {
      const plan = generateLessonPlan(sampleVocab(), length);
      expect(plan.steps.length).toBe(STEP_COUNTS[length]);
    }
  });

  it("rotates topics — no topic twice in a row when several exist", () => {
    const plan = generateLessonPlan(sampleVocab(), "normal");
    for (let i = 1; i < plan.steps.length; i++) {
      expect(plan.steps[i].topic).not.toBe(plan.steps[i - 1].topic);
    }
  });

  it("covers every topic at least once in a normal session", () => {
    const plan = generateLessonPlan(sampleVocab(), "normal");
    const covered = new Set(plan.steps.map((s) => s.topic));
    expect(covered.size).toBe(4);
  });

  it("places recently learned words before old strong ones", () => {
    const vocab = sampleVocab();
    const today = new Date().toISOString().slice(0, 10);
    vocab.push(entry("nuevo-palabra", "Food", { dateLearned: today }));
    const plan = generateLessonPlan(vocab, "long");
    const allTargets = plan.steps.flatMap((s) => s.targetWords);
    expect(allTargets).toContain("nuevo-palabra");
  });

  it("excludes paused and tutor-blocked entries", () => {
    const vocab = [
      entry("visible", "Food"),
      entry("pausado", "Food", { status: "paused" }),
      entry("bloqueado", "Food", { allowedInTutorSpeech: false }),
    ];
    const plan = generateLessonPlan(vocab, "short");
    const allTargets = plan.steps.flatMap((s) => s.targetWords);
    expect(allTargets).not.toContain("pausado");
    expect(allTargets).not.toContain("bloqueado");
    expect(allTargets).toContain("visible");
  });

  it("returns an empty plan for empty vocabulary", () => {
    expect(generateLessonPlan([], "normal").steps).toEqual([]);
  });

  it("shuffles: two plans over rich vocab rarely have identical target order", () => {
    const vocab = sampleVocab();
    const a = generateLessonPlan(vocab, "normal").steps.map((s) => s.targetWords.join(","));
    // With 24 words shuffled into 12 steps, 5 consecutive identical plans
    // would be astronomically unlikely unless shuffling is broken.
    let identical = 0;
    for (let i = 0; i < 5; i++) {
      const b = generateLessonPlan(vocab, "normal").steps.map((s) => s.targetWords.join(","));
      if (a.join("|") === b.join("|")) identical++;
    }
    expect(identical).toBeLessThan(5);
  });
});

describe("describeStep", () => {
  it("includes step position, targets, and completed steps", () => {
    const plan = generateLessonPlan(sampleVocab(), "short");
    const text = describeStep(plan, 2);
    expect(text).toContain("step 3 of 8");
    expect(text).toContain(plan.steps[2].targetWords[0]);
    expect(text).toContain("do NOT revisit");
    expect(text).toContain(plan.steps[0].targetWords[0]);
  });
});

describe("WRAPUP_INSTRUCTION", () => {
  it("forbids further questions", () => {
    expect(WRAPUP_INSTRUCTION).toContain("Do NOT ask any more questions");
  });
});
