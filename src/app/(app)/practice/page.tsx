"use client";

import { useEffect, useState } from "react";
import { Button, Card, Spinner } from "@/components/ui";
import { CheckinCard } from "@/components/CheckinCard";
import { ConversationRoom } from "@/components/ConversationRoom";

const SCENARIOS = [
  ["restaurant", "Restaurant", "🍽"],
  ["airport", "Airport", "✈"],
  ["hotel", "Hotel", "🏨"],
  ["meeting_someone", "Meeting someone", "👋"],
  ["shopping", "Shopping", "🛍"],
  ["taxi", "Taxi", "🚕"],
  ["family", "Family", "🏠"],
  ["work", "Work", "💼"],
  ["daily_routine", "Daily routine", "☀"],
  ["travel", "Travel", "🌍"],
  ["doctor", "Doctor", "🩺"],
  ["gym", "Gym", "🏋"],
] as const;

const STRICTNESS_OPTIONS = [
  ["locked", "Locked", "Only words you know"],
  ["comfortable", "Comfortable", "~95% familiar"],
  ["growth", "Growth", "A few new words"],
  ["challenge", "Challenge", "Stretch me"],
] as const;

const MODES = [
  ["lesson", "Lesson", "Structured session that tests your knowledge, then ends"],
  ["controlled", "Free chat", "Open conversation inside your vocabulary"],
  ["review", "Review", "Structured session focused on weak words"],
  ["scenario", "Scenario", "Role-play a real situation"],
] as const;

const LENGTHS = [
  ["short", "Short", "~8 questions"],
  ["normal", "Normal", "~12 questions"],
  ["long", "Long", "~16 questions"],
] as const;

interface StartedSession {
  sessionId: string;
  tutor: { spanish: string; translation: string; english: string | null };
  totalSteps: number | null;
}

export default function PracticePage() {
  const [prefs, setPrefs] = useState<{
    defaultStrictness: string;
    sessionCheckinEnabled: boolean;
    showTranslations: boolean;
    ttsSpeed: number;
  } | null>(null);
  const [checkinDone, setCheckinDone] = useState(false);
  const [mode, setMode] = useState<string>("lesson");
  const [scenario, setScenario] = useState<string | null>(null);
  const [strictness, setStrictness] = useState<string>("locked");
  const [length, setLength] = useState<string>("normal");
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [started, setStarted] = useState<StartedSession | null>(null);

  useEffect(() => {
    fetch("/api/preferences")
      .then((r) => r.json())
      .then((d) => {
        if (d.prefs) {
          setPrefs(d.prefs);
          setStrictness(d.prefs.defaultStrictness);
          if (!d.prefs.sessionCheckinEnabled) setCheckinDone(true);
        }
      })
      .catch(() => setPrefs({ defaultStrictness: "locked", sessionCheckinEnabled: false, showTranslations: true, ttsSpeed: 1 }));
  }, []);

  async function start() {
    setStarting(true);
    setError(null);
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          scenario: mode === "scenario" ? scenario : null,
          strictness,
          length,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not start the session");
      setStarted(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the session");
    } finally {
      setStarting(false);
    }
  }

  if (!prefs) return <div className="flex justify-center py-16"><Spinner /></div>;

  if (started) {
    return (
      <ConversationRoom
        sessionId={started.sessionId}
        greeting={started.tutor}
        ttsSpeed={prefs.ttsSpeed}
        strictness={strictness}
        mode={mode}
        scenario={scenario}
        totalSteps={started.totalSteps}
      />
    );
  }

  return (
    <div className="mx-auto max-w-2xl rise-in">
      <h1 className="mb-1 text-xl font-semibold tracking-tight">Practice</h1>
      <p className="mb-6 text-sm text-muted">Set up your conversation.</p>

      {!checkinDone && (
        <div className="mb-4">
          <CheckinCard onDone={() => setCheckinDone(true)} />
        </div>
      )}

      <Card className="mb-4">
        <h2 className="mb-3 text-sm font-semibold">Mode</h2>
        <div className="grid gap-2 sm:grid-cols-3">
          {MODES.map(([value, label, hint]) => (
            <button
              key={value}
              onClick={() => setMode(value)}
              className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                mode === value ? "border-accent bg-accent-soft/40" : "border-border hover:border-accent/40"
              }`}
            >
              <p className="text-sm font-medium">{label}</p>
              <p className="text-xs text-muted">{hint}</p>
            </button>
          ))}
        </div>
      </Card>

      {mode === "scenario" && (
        <Card className="mb-4">
          <h2 className="mb-3 text-sm font-semibold">Scenario</h2>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {SCENARIOS.map(([value, label, icon]) => (
              <button
                key={value}
                onClick={() => setScenario(value)}
                className={`flex flex-col items-center gap-1 rounded-xl border p-3 transition-colors cursor-pointer ${
                  scenario === value ? "border-accent bg-accent-soft/40" : "border-border hover:border-accent/40"
                }`}
              >
                <span className="text-lg">{icon}</span>
                <span className="text-center text-xs">{label}</span>
              </button>
            ))}
          </div>
        </Card>
      )}

      {(mode === "lesson" || mode === "review") && (
        <Card className="mb-4">
          <h2 className="mb-3 text-sm font-semibold">Session length</h2>
          <div className="grid grid-cols-3 gap-2">
            {LENGTHS.map(([value, label, hint]) => (
              <button
                key={value}
                onClick={() => setLength(value)}
                className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                  length === value ? "border-accent bg-accent-soft/40" : "border-border hover:border-accent/40"
                }`}
              >
                <p className="text-sm font-medium">{label}</p>
                <p className="text-xs text-muted">{hint}</p>
              </button>
            ))}
          </div>
        </Card>
      )}

      <Card className="mb-6">
        <h2 className="mb-3 text-sm font-semibold">Strictness</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {STRICTNESS_OPTIONS.map(([value, label, hint]) => (
            <button
              key={value}
              onClick={() => setStrictness(value)}
              className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                strictness === value ? "border-accent bg-accent-soft/40" : "border-border hover:border-accent/40"
              }`}
            >
              <p className="text-sm font-medium">{label}</p>
              <p className="text-xs text-muted">{hint}</p>
            </button>
          ))}
        </div>
      </Card>

      {error ? <p className="mb-3 text-sm text-danger">{error}</p> : null}

      <Button
        className="w-full py-3.5 text-base"
        onClick={start}
        disabled={starting || (mode === "scenario" && !scenario)}
      >
        {starting ? <><Spinner /> Starting…</> : "Start conversation"}
      </Button>
      {mode === "scenario" && !scenario && (
        <p className="mt-2 text-center text-xs text-muted">Pick a scenario first</p>
      )}
    </div>
  );
}
