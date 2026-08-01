"use client";

import { useState } from "react";
import { Badge, Button, Card, Input, Spinner } from "@/components/ui";
import { useRecorder } from "@/hooks/useRecorder";

interface ExtractedEntry {
  spanish: string;
  english: string;
  entryType: string;
  lemma: string | null;
  exactForms: string[];
  correctedFrom?: string | null;
  willMerge: boolean;
}

// Free-text vocabulary intake: speak or type what you learned, review the
// extracted entries, and ONLY confirmed items are saved. Used both as the
// session check-in and as "Quick add" on the vocabulary page.
export function CheckinCard({
  onDone,
  title = "Learned anything new since last time?",
  hint = "Tell me and I'll add it to your vocabulary — you approve everything before it saves.",
  showSkip = true,
}: {
  onDone: (savedCount: number) => void;
  title?: string;
  hint?: string;
  showSkip?: boolean;
}) {
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<"input" | "extracting" | "confirm" | "saving">("input");
  const [entries, setEntries] = useState<ExtractedEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRecorder();

  async function transcribeAndFill(blob: Blob) {
    setError(null);
    const form = new FormData();
    form.append("audio", new File([blob], "checkin.webm", { type: blob.type }));
    const res = await fetch("/api/speech/stt", { method: "POST", body: form });
    const data = await res.json();
    if (res.ok && data.text) setText((prev) => (prev ? `${prev} ${data.text}` : data.text));
    else setError(data.error ?? "Could not transcribe — try typing instead.");
  }

  async function extract() {
    if (!text.trim()) return;
    setPhase("extracting");
    setError(null);
    try {
      const res = await fetch("/api/checkin/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Extraction failed");
      if (data.entries.length === 0) {
        setError("I couldn't find any new vocabulary in that. Try being specific: “I learned cocina, it means kitchen.”");
        setPhase("input");
        return;
      }
      setEntries(data.entries);
      setPhase("confirm");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Extraction failed");
      setPhase("input");
    }
  }

  async function confirm() {
    setPhase("saving");
    try {
      const res = await fetch("/api/checkin/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Save failed");
      onDone(data.created + data.merged);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
      setPhase("confirm");
    }
  }

  function updateEntry(i: number, patch: Partial<ExtractedEntry>) {
    setEntries((prev) => prev.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  }

  return (
    <Card className="rise-in">
      <h2 className="mb-1 text-base font-semibold">{title}</h2>
      <p className="mb-4 text-sm text-muted">{hint}</p>

      {error ? <p className="mb-3 text-sm text-danger">{error}</p> : null}

      {phase === "input" && (
        <div className="flex flex-col gap-3">
          <textarea
            className="min-h-24 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-accent"
            placeholder='e.g. "I learned cocina — kitchen — and the past of comer: comí, comiste, comió"'
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            {recorder.state === "recording" ? (
              <Button
                variant="danger"
                onClick={async () => {
                  const blob = await recorder.stop();
                  if (blob) await transcribeAndFill(blob);
                }}
              >
                ■ Stop &amp; transcribe
              </Button>
            ) : (
              <Button variant="secondary" onClick={recorder.start} disabled={recorder.state === "requesting"}>
                🎤 Speak it
              </Button>
            )}
            <Button onClick={extract} disabled={!text.trim()}>
              Review what I said
            </Button>
            {showSkip && (
              <Button variant="ghost" onClick={() => onDone(0)}>
                Skip
              </Button>
            )}
          </div>
          {recorder.error ? <p className="text-sm text-danger">{recorder.error}</p> : null}
        </div>
      )}

      {phase === "extracting" && (
        <div className="flex items-center gap-2 py-4 text-sm text-muted">
          <Spinner /> Reading your answer…
        </div>
      )}

      {(phase === "confirm" || phase === "saving") && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">
            Check spelling and meanings, remove anything wrong, then confirm:
          </p>
          {entries.map((e, i) => (
            <div key={i} className="flex flex-col gap-2 rounded-xl border border-border p-3">
              <div className="flex items-center gap-2">
                <Input
                  value={e.spanish}
                  onChange={(ev) => updateEntry(i, { spanish: ev.target.value })}
                  className="font-medium"
                />
                <Input
                  value={e.english}
                  onChange={(ev) => updateEntry(i, { english: ev.target.value })}
                  placeholder="English meaning"
                />
                <Button
                  variant="ghost"
                  onClick={() => setEntries((prev) => prev.filter((_, j) => j !== i))}
                >
                  ✕
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <Badge>{e.entryType.replace("_", " ")}</Badge>
                {e.correctedFrom && (
                  <Badge tone="warn">✎ fixed from “{e.correctedFrom}”</Badge>
                )}
                {e.exactForms.length > 0 && <span>forms: {e.exactForms.join(", ")}</span>}
                {e.willMerge && <Badge tone="accent">merges into existing entry</Badge>}
              </div>
            </div>
          ))}
          <div className="flex gap-2">
            <Button onClick={confirm} disabled={phase === "saving" || entries.length === 0}>
              {phase === "saving" ? <><Spinner /> Saving…</> : `Save ${entries.length} to my vocabulary`}
            </Button>
            <Button variant="ghost" onClick={() => setPhase("input")} disabled={phase === "saving"}>
              Back
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
