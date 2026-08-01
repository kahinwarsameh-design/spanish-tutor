import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SessionSummary } from "@/lib/types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = SupabaseClient<any, "public", any>;

// Scoring rules live in ./scoring (pure + unit-tested); this module applies
// them to the database.
import { applyDeltas, statusFromScores } from "./scoring";

interface EventRow {
  entry_id: string | null;
  event_type: string;
}

/**
 * Apply this session's practice events to the vocabulary scores and
 * update counters + last_practiced_at. Returns per-entry aggregates.
 */
export async function applySessionScoring(
  db: Db,
  userId: string,
  sessionId: string
): Promise<Map<string, Record<string, number>>> {
  const { data: events } = await db
    .from("practice_events")
    .select("entry_id, event_type")
    .eq("session_id", sessionId);

  const byEntry = new Map<string, Record<string, number>>();
  for (const ev of (events ?? []) as EventRow[]) {
    if (!ev.entry_id) continue;
    const counts = byEntry.get(ev.entry_id) ?? {};
    counts[ev.event_type] = (counts[ev.event_type] ?? 0) + 1;
    byEntry.set(ev.entry_id, counts);
  }
  if (byEntry.size === 0) return byEntry;

  const { data: entries } = await db
    .from("vocab_entries")
    .select("id, comprehension_score, speaking_score, status, times_heard, times_understood, times_used_correctly, times_used_incorrectly, times_explanation_requested")
    .eq("user_id", userId)
    .in("id", [...byEntry.keys()]);

  for (const entry of entries ?? []) {
    const counts = byEntry.get(entry.id)!;
    const { comprehension, speaking } = applyDeltas(
      entry.comprehension_score,
      entry.speaking_score,
      counts
    );

    await db
      .from("vocab_entries")
      .update({
        comprehension_score: comprehension,
        speaking_score: speaking,
        status: statusFromScores(comprehension, speaking, entry.status),
        last_practiced_at: new Date().toISOString(),
        times_heard: entry.times_heard + (counts.heard ?? 0),
        times_understood: entry.times_understood + (counts.understood ?? 0),
        times_used_correctly: entry.times_used_correctly + (counts.used_correctly ?? 0),
        times_used_incorrectly: entry.times_used_incorrectly + (counts.used_incorrectly ?? 0),
        times_explanation_requested: entry.times_explanation_requested + (counts.explanation_requested ?? 0),
      })
      .eq("id", entry.id);
  }

  return byEntry;
}

/** Build the end-of-session summary from turns + events. */
export async function buildSessionSummary(
  db: Db,
  userId: string,
  sessionId: string,
  durationSeconds: number
): Promise<SessionSummary> {
  const [{ data: events }, { data: turns }, { data: failures }] = await Promise.all([
    db
      .from("practice_events")
      .select("entry_id, form, event_type, vocab_entries(spanish)")
      .eq("session_id", sessionId),
    db
      .from("turns")
      .select("role, spanish_text, validation")
      .eq("session_id", sessionId)
      .order("turn_index"),
    db
      .from("generation_failures")
      .select("unknown_tokens")
      .eq("session_id", sessionId),
  ]);

  const byType = (type: string) =>
    [
      ...new Set(
        (events ?? [])
          .filter((e: any) => e.event_type === type)
          .map((e: any) => e.vocab_entries?.spanish ?? e.form)
          .filter(Boolean)
      ),
    ] as string[];

  const heard = byType("heard");
  const usedCorrectly = byType("used_correctly");
  const usedIncorrectly = byType("used_incorrectly");
  const explained = byType("explanation_requested");

  // Corrections: the dedicated grammar checker's per-turn results, plus any
  // legacy single correction the conversation model emitted.
  const corrections: { original: string; corrected: string; note?: string }[] = [];
  const seenCorrections = new Set<string>();
  const addCorrection = (c: { original?: string; corrected?: string; note?: string } | null | undefined) => {
    if (!c?.original || !c?.corrected) return;
    const key = `${c.original}→${c.corrected}`;
    if (seenCorrections.has(key)) return;
    seenCorrections.add(key);
    corrections.push({ original: c.original, corrected: c.corrected, note: c.note });
  };
  for (const t of turns ?? []) {
    const v = t.validation as any;
    addCorrection(v?.correction);
    for (const c of v?.corrections ?? []) addCorrection(c);
  }

  const unauthorized = [
    ...new Set((failures ?? []).flatMap((f: any) => (f.unknown_tokens as string[]) ?? [])),
  ];

  // Recommend: explained words first, then incorrect, then weakest heard.
  const recommended = [...new Set([...explained, ...usedIncorrectly, ...heard.slice(0, 5)])].slice(0, 10);

  return {
    wordsPracticed: new Set((events ?? []).map((e: any) => e.entry_id).filter(Boolean)).size,
    wordsHeard: heard,
    wordsUsedCorrectly: usedCorrectly,
    wordsUsedIncorrectly: usedIncorrectly,
    wordsExplained: explained,
    unauthorizedAttempts: unauthorized,
    corrections,
    recommendedNext: recommended,
    durationSeconds,
  };
}
