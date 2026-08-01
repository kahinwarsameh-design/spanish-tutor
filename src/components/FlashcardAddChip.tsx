"use client";

import { useState } from "react";
import { Badge } from "@/components/ui";

// A word chip with one-tap "add to flashcards" — used on the session
// results page for words the learner asked about.
export function FlashcardAddChip({ word }: { word: string }) {
  const [state, setState] = useState<"idle" | "adding" | "added" | "exists">("idle");

  async function add() {
    if (state !== "idle") return;
    setState("adding");
    try {
      const tRes = await fetch("/api/flashcards/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: word }),
      });
      const tData = await tRes.json();
      const candidate = tData.candidates?.[0];
      if (!candidate) throw new Error();
      const cRes = await fetch("/api/flashcards", {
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
      setState(cRes.status === 409 ? "exists" : "added");
    } catch {
      setState("idle");
    }
  }

  return (
    <button onClick={add} disabled={state !== "idle"} className="cursor-pointer disabled:cursor-default">
      <Badge tone={state === "added" || state === "exists" ? "ok" : "warn"}>
        {word}
        {state === "idle" ? <span className="ml-1 opacity-70">+card</span> : null}
        {state === "adding" ? <span className="ml-1 opacity-70">…</span> : null}
        {state === "added" ? <span className="ml-1">✓</span> : null}
        {state === "exists" ? <span className="ml-1">already saved</span> : null}
      </Badge>
    </button>
  );
}
