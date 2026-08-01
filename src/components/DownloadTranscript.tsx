"use client";

import { Button } from "@/components/ui";
import type { SessionSummary } from "@/lib/types";

interface TurnData {
  role: string;
  spanish_text: string;
  english_text: string | null;
  is_explanation: boolean;
}

// Builds a plain-text transcript file client-side and triggers a download.
export function DownloadTranscript({
  meta,
  turns,
  summary,
}: {
  meta: { mode: string; scenario: string | null; strictness: string; startedAt: string };
  turns: TurnData[];
  summary: SessionSummary | null;
}) {
  function download() {
    const lines: string[] = [];
    const date = new Date(meta.startedAt);
    lines.push(`Spanish Tutor — session transcript`);
    lines.push(
      `${date.toLocaleString()} · ${meta.mode}${meta.scenario ? ` (${meta.scenario.replace("_", " ")})` : ""} · strictness: ${meta.strictness}`
    );
    lines.push("");
    lines.push("── Conversation ──");
    for (const t of turns) {
      const who = t.role === "user" ? "You" : "Tutor";
      lines.push(`${who}: ${t.spanish_text}`);
      if (t.role !== "user" && t.english_text) lines.push(`       (${t.english_text})`);
    }
    if (summary) {
      lines.push("");
      lines.push("── Mistakes ──");
      if (summary.corrections.length === 0) lines.push("None recorded. ¡Muy bien!");
      for (const c of summary.corrections) {
        lines.push(`✗ ${c.original}  →  ${c.corrected}${c.note ? `  (${c.note})` : ""}`);
      }
      lines.push("");
      lines.push("── Stats ──");
      lines.push(`Words practiced: ${summary.wordsPracticed}`);
      lines.push(`Used correctly: ${summary.wordsUsedCorrectly.join(", ") || "—"}`);
      lines.push(`Needs work: ${summary.wordsUsedIncorrectly.join(", ") || "—"}`);
      lines.push(`Asked about: ${summary.wordsExplained.join(", ") || "—"}`);
      lines.push(`Recommended next: ${summary.recommendedNext.join(", ") || "—"}`);
    }

    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `spanish-session-${date.toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Button variant="secondary" onClick={download}>
      ↓ Download transcript
    </Button>
  );
}
