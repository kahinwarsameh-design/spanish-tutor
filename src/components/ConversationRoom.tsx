"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Spinner } from "@/components/ui";
import { useRecorder } from "@/hooks/useRecorder";
import { useTutorAudio } from "@/hooks/useTutorAudio";

interface TutorPayload {
  spanish: string;
  translation: string;
  english: string | null;
  correction?: { original: string; corrected: string } | null;
  type?: "chat" | "explain";
  explainedWord?: string | null;
}

interface Correction {
  original: string;
  corrected: string;
  note?: string;
}

interface Message {
  role: "user" | "tutor";
  spanish: string;
  translation?: string | null;
  english?: string | null;
  isExplanation?: boolean;
  correction?: { original: string; corrected: string } | null;
  corrections?: Correction[];
  usedFallback?: boolean;
  explainedWord?: string | null;
  flashcardAdded?: boolean;
}

export function ConversationRoom({
  sessionId,
  greeting,
  ttsSpeed,
  strictness,
  mode,
  scenario,
  totalSteps,
}: {
  sessionId: string;
  greeting: TutorPayload;
  ttsSpeed: number;
  strictness: string;
  mode: string;
  scenario: string | null;
  totalSteps: number | null;
}) {
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>([
    { role: "tutor", spanish: greeting.spanish, translation: greeting.translation, english: greeting.english },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [ending, setEnding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Translations start HIDDEN — learning happens in Spanish. Per-message
  // "hint" reveals one; the global toggle reveals all.
  const [showEnglish, setShowEnglish] = useState(false);
  const [revealedHints, setRevealedHints] = useState<Set<number>>(new Set());
  const [currentStep, setCurrentStep] = useState<number | null>(totalSteps ? 1 : null);
  const [lessonComplete, setLessonComplete] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  const endSessionRef = useRef<(() => void) | null>(null);
  const recorder = useRecorder();
  const audio = useTutorAudio(ttsSpeed);

  // Speak the greeting once on mount.
  const greetedRef = useRef(false);
  useEffect(() => {
    if (!greetedRef.current) {
      greetedRef.current = true;
      audio.play(greeting.spanish);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  const sendTurn = useCallback(
    async (text: string, requestExplanation = false) => {
      if (!text.trim() || busy) return;
      setBusy(true);
      setError(null);
      setMessages((prev) => [...prev, { role: "user", spanish: text }]);
      setInput("");
      try {
        const res = await fetch(`/api/session/${sessionId}/turn`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userText: text, requestExplanation }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "The tutor had a problem responding");
        const tutor: TutorPayload = data.tutor;
        setMessages((prev) => [
          ...prev,
          {
            role: "tutor",
            spanish: tutor.spanish,
            translation: tutor.translation,
            english: tutor.type === "explain" ? tutor.english : null,
            isExplanation: tutor.type === "explain",
            correction: tutor.correction,
            corrections: data.corrections ?? [],
            usedFallback: data.usedFallback,
            explainedWord: tutor.explainedWord ?? null,
          },
        ]);
        if (data.currentStep) setCurrentStep(data.currentStep);
        // Speak: explanation (English) first if present, then the Spanish.
        const toSpeak =
          tutor.type === "explain" && tutor.english
            ? `${tutor.english} ... For example: ${tutor.spanish}`
            : tutor.spanish;
        audio.play(toSpeak);
        // Lesson finished: give the goodbye a moment to play, then wrap up.
        if (data.sessionComplete) {
          setLessonComplete(true);
          setTimeout(() => endSessionRef.current?.(), 4000);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Something went wrong — try again.");
      } finally {
        setBusy(false);
      }
    },
    [busy, sessionId, audio]
  );

  async function handleMicStop() {
    const blob = await recorder.stop();
    if (!blob) return;
    setTranscribing(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("audio", new File([blob], "speech.webm", { type: blob.type }));
      const res = await fetch("/api/speech/stt", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Transcription failed");
      if (data.text?.trim()) {
        await sendTurn(data.text.trim());
      } else {
        setError("I didn't catch that — try again a little closer to the mic.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transcription failed");
    } finally {
      setTranscribing(false);
    }
  }

  async function endSession() {
    setEnding(true);
    try {
      const res = await fetch(`/api/session/${sessionId}/end`, { method: "POST" });
      if (!res.ok) throw new Error("Could not end the session");
      audio.stop();
      router.push(`/sessions/${sessionId}`);
    } catch {
      setEnding(false);
      setError("Could not end the session — try again.");
    }
  }
  useEffect(() => {
    endSessionRef.current = endSession;
  });

  const minutes = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const seconds = String(elapsed % 60).padStart(2, "0");

  return (
    <div className="mx-auto flex h-[calc(100dvh-8.5rem)] max-w-2xl flex-col md:h-[calc(100dvh-7rem)]">
      {/* Header */}
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Badge tone="accent">{strictness}</Badge>
          <Badge>{scenario ? scenario.replace("_", " ") : mode === "controlled" ? "free chat" : mode}</Badge>
          {totalSteps && currentStep ? (
            <Badge tone={lessonComplete ? "ok" : "neutral"}>
              {lessonComplete ? "complete" : `${currentStep}/${totalSteps}`}
            </Badge>
          ) : null}
          <span className="text-sm tabular-nums text-muted">{minutes}:{seconds}</span>
        </div>
        <Button variant="danger" onClick={endSession} disabled={ending}>
          {ending ? <Spinner /> : "End session"}
        </Button>
      </div>

      {/* Transcript */}
      <div className="flex-1 overflow-y-auto rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-col gap-3">
          {messages.map((m, i) => (
            <div key={i} className={`rise-in flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${
                  m.role === "user"
                    ? "bg-accent text-accent-fg"
                    : m.isExplanation
                      ? "border border-accent/40 bg-accent-soft/30"
                      : "bg-surface-2"
                }`}
              >
                {m.isExplanation && m.english ? (
                  <p className="mb-1.5 text-sm">{m.english}</p>
                ) : null}
                <p className={m.role === "tutor" ? "text-[15px] leading-relaxed" : ""}>{m.spanish}</p>
                {m.role === "tutor" && m.translation ? (
                  showEnglish || revealedHints.has(i) ? (
                    <p className="mt-1 text-xs text-muted rise-in">{m.translation}</p>
                  ) : (
                    <button
                      onClick={() => setRevealedHints((prev) => new Set(prev).add(i))}
                      className="mt-1 text-[11px] text-muted underline decoration-dotted underline-offset-2 hover:text-accent cursor-pointer"
                    >
                      hint
                    </button>
                  )
                ) : null}
                {(m.corrections ?? []).map((c, ci) => (
                  <p key={ci} className="mt-1.5 rounded-lg bg-warn-soft px-2 py-1 text-xs text-warn">
                    ✎ {c.original} → <span className="font-medium">{c.corrected}</span>
                    {c.note ? <span className="opacity-75"> · {c.note}</span> : null}
                  </p>
                ))}
                {m.correction && (m.corrections ?? []).length === 0 ? (
                  <p className="mt-1.5 rounded-lg bg-warn-soft px-2 py-1 text-xs text-warn">
                    ✎ {m.correction.corrected}
                  </p>
                ) : null}
                {m.isExplanation && m.explainedWord ? (
                  <button
                    onClick={async () => {
                      const word = m.explainedWord!;
                      setMessages((prev) =>
                        prev.map((msg, mi) => (mi === i ? { ...msg, flashcardAdded: true } : msg))
                      );
                      try {
                        const tRes = await fetch("/api/flashcards/translate", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ text: word }),
                        });
                        const tData = await tRes.json();
                        const candidate = tData.candidates?.[0];
                        if (!candidate) throw new Error();
                        await fetch("/api/flashcards", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            english: candidate.english,
                            spanish: candidate.spanish,
                            partOfSpeech: candidate.partOfSpeech,
                            note: candidate.note || null,
                            skipExample: true,
                          }),
                        });
                      } catch {
                        // Non-fatal; the word stays visible either way.
                      }
                    }}
                    disabled={m.flashcardAdded}
                    className="mt-1.5 rounded-lg bg-surface px-2 py-1 text-xs text-muted transition-colors hover:text-accent disabled:opacity-70 cursor-pointer"
                  >
                    {m.flashcardAdded ? "✓ added to flashcards" : `+ add "${m.explainedWord}" to flashcards`}
                  </button>
                ) : null}
                {m.usedFallback ? (
                  <p className="mt-1 text-[10px] uppercase tracking-wide text-muted">kept simple</p>
                ) : null}
              </div>
            </div>
          ))}
          {(busy || transcribing) && (
            <div className="flex items-center gap-2 text-sm text-muted">
              <Spinner /> {transcribing ? "Listening back…" : "Tutor is thinking…"}
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {lessonComplete ? (
        <p className="mt-2 rounded-xl bg-ok-soft px-3 py-2 text-center text-sm text-ok rise-in">
          Lesson complete — building your summary…
        </p>
      ) : null}
      {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
      {recorder.error ? <p className="mt-2 text-sm text-danger">{recorder.error}</p> : null}

      {/* Quick actions */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Button variant="secondary" className="!px-3 !py-1.5 text-xs" onClick={audio.repeat} disabled={busy}>
          ↻ Repeat
        </Button>
        <Button variant="secondary" className="!px-3 !py-1.5 text-xs" onClick={audio.repeatSlower} disabled={busy}>
          🐢 Slower
        </Button>
        <Button
          variant="secondary"
          className="!px-3 !py-1.5 text-xs"
          onClick={() => sendTurn("(explain)", true)}
          disabled={busy}
        >
          ? Explain that
        </Button>
        <Button
          variant="secondary"
          className="!px-3 !py-1.5 text-xs"
          onClick={() => sendTurn("I don't know this word", true)}
          disabled={busy}
        >
          I don&apos;t know this word
        </Button>
        <Button
          variant="ghost"
          className="!px-3 !py-1.5 text-xs"
          onClick={() => setShowEnglish((s) => !s)}
        >
          {showEnglish ? "Hide" : "Show"} English
        </Button>
      </div>

      {/* Input row */}
      <div className="mt-2 flex items-center gap-2">
        {/* Push-to-talk: hold on touch, click-toggle on desktop */}
        <button
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg transition-colors cursor-pointer ${
            recorder.state === "recording"
              ? "bg-danger text-white mic-pulse"
              : "bg-accent text-accent-fg hover:opacity-90"
          } disabled:opacity-40`}
          disabled={busy || transcribing || lessonComplete}
          onMouseDown={(e) => { e.preventDefault(); if (recorder.state === "idle") recorder.start(); }}
          onMouseUp={() => { if (recorder.state === "recording") handleMicStop(); }}
          onTouchStart={(e) => { e.preventDefault(); if (recorder.state === "idle") recorder.start(); }}
          onTouchEnd={(e) => { e.preventDefault(); if (recorder.state === "recording") handleMicStop(); }}
          aria-label={recorder.state === "recording" ? "Release to send" : "Hold to talk"}
          title="Hold to talk"
        >
          {recorder.state === "recording" ? "●" : "🎤"}
        </button>
        <input
          className="min-w-0 flex-1 rounded-xl border border-border bg-surface px-3.5 py-3 text-sm outline-none placeholder:text-muted focus:border-accent"
          placeholder="…or type in Spanish (or English for questions)"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") sendTurn(input); }}
          disabled={busy || lessonComplete}
        />
        <Button onClick={() => sendTurn(input)} disabled={busy || !input.trim() || lessonComplete}>
          Send
        </Button>
      </div>
      <p className="mt-1.5 text-center text-[11px] text-muted">
        Hold the mic to speak · release to send
      </p>
    </div>
  );
}
