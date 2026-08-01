// Generates the structured lesson plan for a session: a shuffled sequence of
// steps that sweeps across the learner's topics, prioritizes new and weak
// words, and varies question styles. The step pointer lives in the DB and is
// advanced by code — the model cannot loop back or drag a topic.
// Pure module (no server deps) so it is unit-testable.

import type { VocabEntry } from "@/lib/types";

export type SessionLength = "short" | "normal" | "long";

export type QuestionStyle = "either_or" | "yes_no" | "mirrored" | "react" | "recall";

export interface LessonStep {
  index: number;
  topic: string;
  targetWords: string[];
  style: QuestionStyle;
  goal: string;
}

export interface LessonPlan {
  length: SessionLength;
  steps: LessonStep[];
}

export const STEP_COUNTS: Record<SessionLength, number> = {
  short: 8,
  normal: 12,
  long: 16,
};

export const STYLE_INSTRUCTIONS: Record<QuestionStyle, string> = {
  either_or: "Offer an either/or choice between two things the learner knows.",
  yes_no: "Ask a simple yes/no question.",
  mirrored: "Say a short sentence about yourself using the target words, then ask the learner the mirrored question.",
  react: "Make a short statement the learner can react to, inviting them to respond or disagree.",
  recall: "Set up a tiny situation where the learner naturally needs to produce the target word or phrase themselves.",
};

const STYLE_ROTATION: QuestionStyle[] = ["mirrored", "either_or", "yes_no", "recall", "react"];

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function isWeak(e: VocabEntry): boolean {
  return e.comprehensionScore < 40 || e.speakingScore < 25;
}

function isRecent(e: VocabEntry): boolean {
  const twoWeeksAgo = Date.now() - 14 * 24 * 3600 * 1000;
  if (e.dateLearned && new Date(e.dateLearned).getTime() > twoWeeksAgo) return true;
  return false;
}

/**
 * Build a lesson plan from the learner's vocabulary.
 * - every step gets a topic and 1-3 target words
 * - recently added and weak words are guaranteed placement first
 * - topics rotate (shuffled order) so no topic dominates or repeats back-to-back
 * - question styles rotate from a shuffled starting point
 */
export function generateLessonPlan(entries: VocabEntry[], length: SessionLength): LessonPlan {
  const usable = entries.filter((e) => e.allowedInTutorSpeech && e.status !== "paused");
  const stepCount = STEP_COUNTS[length];

  // Group by topic (untagged words share a "General" bucket).
  const byTopic = new Map<string, VocabEntry[]>();
  for (const e of usable) {
    const topic = e.topicName?.trim() || "General";
    const list = byTopic.get(topic) ?? [];
    list.push(e);
    byTopic.set(topic, list);
  }

  const topics = shuffle([...byTopic.keys()]);
  if (topics.length === 0) {
    return { length, steps: [] };
  }

  // Priority queue: new words first, then weak, then the rest — shuffled
  // within each tier so sessions differ run to run.
  const used = new Set<string>();
  const pickFromTopic = (topic: string, count: number): VocabEntry[] => {
    const pool = byTopic.get(topic) ?? [];
    const fresh = shuffle(pool.filter((e) => !used.has(e.id) && isRecent(e)));
    const weak = shuffle(pool.filter((e) => !used.has(e.id) && !isRecent(e) && isWeak(e)));
    const rest = shuffle(pool.filter((e) => !used.has(e.id) && !isRecent(e) && !isWeak(e)));
    const picked = [...fresh, ...weak, ...rest].slice(0, count);
    // Allow reuse if the topic is exhausted rather than returning nothing.
    if (picked.length === 0 && pool.length > 0) picked.push(...shuffle(pool).slice(0, count));
    picked.forEach((e) => used.add(e.id));
    return picked;
  };

  const styleOffset = Math.floor(Math.random() * STYLE_ROTATION.length);
  const steps: LessonStep[] = [];

  for (let i = 0; i < stepCount; i++) {
    const topic = topics[i % topics.length];
    const targets = pickFromTopic(topic, Math.random() < 0.4 ? 3 : 2);
    if (targets.length === 0) continue;
    const style = STYLE_ROTATION[(styleOffset + i) % STYLE_ROTATION.length];
    steps.push({
      index: steps.length,
      topic,
      targetWords: targets.map((e) => e.spanish),
      style,
      goal: `Get the learner to hear and respond to: ${targets.map((e) => e.spanish).join(", ")}`,
    });
  }

  return { length, steps };
}

/** Prompt block describing the current step. Injected each turn. */
export function describeStep(plan: LessonPlan, stepIndex: number): string {
  const step = plan.steps[stepIndex];
  const done = plan.steps.slice(0, stepIndex).map((s) => s.targetWords.join("/"));
  const doneText = done.length > 0 ? `\nAlready covered (do NOT revisit): ${done.join(" · ")}` : "";
  return `THIS IS A STRUCTURED LESSON — step ${stepIndex + 1} of ${plan.steps.length}.
CURRENT STEP — topic: ${step.topic}. Target words: ${step.targetWords.join(", ")}. ${STYLE_INSTRUCTIONS[step.style]}
Build your reply around the target words. React briefly to the learner's last answer first (vary your reaction words — not always "muy bien"), then do this step. One question only.${doneText}`;
}

export const WRAPUP_INSTRUCTION = `THE LESSON IS COMPLETE. Do NOT ask any more questions. React briefly to the learner's last answer, then say a warm 1-2 sentence goodbye using only approved vocabulary and glue words (e.g. "¡Muy bien! Adiós."). Set type="chat".`;
