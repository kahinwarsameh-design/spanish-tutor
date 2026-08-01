"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge, Button, Card, EmptyState, Input, Spinner } from "@/components/ui";
import { GlossedSentence } from "@/components/GlossedSentence";

interface Candidate {
  spanish: string;
  english: string;
  partOfSpeech: string;
  note: string;
}

interface FlashcardRow {
  id: string;
  english: string;
  spanish: string;
  part_of_speech: string | null;
  usage_note: string | null;
  example_sentence: string | null;
  example_glosses: Record<string, string>;
  example_unknown: string[];
  box: number;
  due_at: string;
  times_reviewed: number;
  times_correct: number;
  status: "learning" | "promoted";
}

type Tab = "capture" | "study" | "deck";

export default function FlashcardsPage() {
  const [tab, setTab] = useState<Tab>("capture");
  const [cards, setCards] = useState<FlashcardRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/flashcards");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to load flashcards");
      setCards(data.cards);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load flashcards");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async data fetch on mount
    load();
  }, [load]);

  const dueCards = useMemo(() => {
    const now = new Date().toISOString();
    return (cards ?? []).filter((c) => c.status === "learning" && c.due_at <= now);
  }, [cards]);

  return (
    <div className="mx-auto max-w-2xl rise-in">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Flashcards</h1>
          <p className="text-sm text-muted">
            Words you&apos;re learning — separate from your confirmed vocabulary.
          </p>
        </div>
        <div className="flex gap-1 rounded-xl border border-border bg-surface p-1">
          {(
            [
              ["capture", "New card"],
              ["study", dueCards.length > 0 ? `Study (${dueCards.length})` : "Study"],
              ["deck", `Deck${cards ? ` (${cards.filter((c) => c.status === "learning").length})` : ""}`],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              onClick={() => setTab(value)}
              className={`rounded-lg px-3 py-1.5 text-sm transition-colors cursor-pointer ${
                tab === value ? "bg-accent text-accent-fg font-medium" : "text-muted hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error ? <Card className="mb-4"><p className="text-sm text-danger">{error}</p></Card> : null}

      {tab === "capture" && <CaptureTab onSaved={load} />}
      {tab === "study" && <StudyTab cards={dueCards} onChange={load} />}
      {tab === "deck" && <DeckTab cards={cards} onChange={load} />}
    </div>
  );
}

// ── Capture: type a word → flip → pick translation → save ──

function CaptureTab({ onSaved }: { onSaved: () => void }) {
  const [input, setInput] = useState("");
  const [phase, setPhase] = useState<"idle" | "translating" | "picking" | "saving" | "saved">("idle");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [picked, setPicked] = useState<Candidate | null>(null);
  const [savedCard, setSavedCard] = useState<FlashcardRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function translate() {
    if (!input.trim()) return;
    setPhase("translating");
    setError(null);
    try {
      const res = await fetch("/api/flashcards/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: input.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Translation failed");
      setCandidates(data.candidates);
      if (data.candidates.length === 1) {
        setPicked(data.candidates[0]);
        await save(data.candidates[0]);
      } else {
        setPhase("picking");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Translation failed");
      setPhase("idle");
    }
  }

  async function save(candidate: Candidate) {
    setPicked(candidate);
    setPhase("saving");
    setError(null);
    try {
      const res = await fetch("/api/flashcards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          english: candidate.english,
          spanish: candidate.spanish,
          partOfSpeech: candidate.partOfSpeech,
          note: candidate.note || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not save the card");
      setSavedCard(data.card);
      setPhase("saved");
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the card");
      setPhase(candidates.length > 1 ? "picking" : "idle");
    }
  }

  async function quickAdd(spanish: string, english: string) {
    await fetch("/api/flashcards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ english, spanish, skipExample: true }),
    });
    onSaved();
  }

  function reset() {
    setInput("");
    setCandidates([]);
    setPicked(null);
    setSavedCard(null);
    setPhase("idle");
  }

  const flipped = phase === "picking" || phase === "saving" || phase === "saved";

  return (
    <div className="flex flex-col gap-4">
      {/* The card */}
      <div className="mx-auto w-full max-w-md [perspective:1200px]">
        <div
          className={`relative h-64 w-full transition-transform duration-500 [transform-style:preserve-3d] ${
            flipped ? "[transform:rotateY(180deg)]" : ""
          }`}
        >
          {/* Front */}
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 rounded-2xl border border-border bg-surface p-6 [backface-visibility:hidden]">
            <p className="text-xs uppercase tracking-wide text-muted">New word</p>
            <Input
              className="max-w-xs text-center text-lg"
              placeholder="sleep"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") translate(); }}
              disabled={phase === "translating"}
              autoFocus
            />
            <Button onClick={translate} disabled={!input.trim() || phase === "translating"}>
              {phase === "translating" ? <><Spinner /> Translating…</> : "Flip it"}
            </Button>
            <p className="text-xs text-muted">English or Spanish — I&apos;ll detect it</p>
          </div>

          {/* Back */}
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 overflow-y-auto rounded-2xl border border-accent/50 bg-surface p-6 [backface-visibility:hidden] [transform:rotateY(180deg)]">
            {phase === "picking" && (
              <>
                <p className="text-xs uppercase tracking-wide text-muted">Which meaning?</p>
                {candidates.map((c) => (
                  <button
                    key={c.spanish}
                    onClick={() => save(c)}
                    className="w-full rounded-xl border border-border p-3 text-left transition-colors hover:border-accent cursor-pointer"
                  >
                    <p className="font-medium">{c.spanish} <span className="text-xs text-muted">{c.partOfSpeech}</span></p>
                    <p className="text-sm text-muted">{c.english}{c.note ? ` · ${c.note}` : ""}</p>
                  </button>
                ))}
              </>
            )}
            {phase === "saving" && picked && (
              <>
                <p className="text-2xl font-semibold">{picked.spanish}</p>
                <p className="text-sm text-muted">{picked.english}</p>
                <p className="flex items-center gap-2 text-sm text-muted"><Spinner /> Building your example…</p>
              </>
            )}
            {phase === "saved" && savedCard && (
              <>
                <p className="text-2xl font-semibold">{savedCard.spanish}</p>
                <p className="text-sm text-muted">
                  {savedCard.english}
                  {savedCard.part_of_speech ? ` · ${savedCard.part_of_speech}` : ""}
                </p>
                {savedCard.usage_note ? <p className="text-xs text-muted">{savedCard.usage_note}</p> : null}
                {savedCard.example_sentence ? (
                  <p className="text-center text-[15px] leading-relaxed">
                    <GlossedSentence
                      sentence={savedCard.example_sentence}
                      glosses={savedCard.example_glosses}
                      unknownWords={savedCard.example_unknown ?? []}
                      onAddCard={quickAdd}
                    />
                  </p>
                ) : null}
                <Badge tone="ok">Saved to your deck</Badge>
              </>
            )}
          </div>
        </div>
      </div>

      {error ? <p className="text-center text-sm text-danger">{error}</p> : null}
      {phase === "saved" && (
        <div className="text-center">
          <Button onClick={reset}>Add another word</Button>
        </div>
      )}
      {phase === "picking" && (
        <div className="text-center">
          <Button variant="ghost" onClick={reset}>Cancel</Button>
        </div>
      )}
    </div>
  );
}

// ── Study: due cards, flip, self-grade ──

function StudyTab({ cards, onChange }: { cards: FlashcardRow[]; onChange: () => void }) {
  const [queue, setQueue] = useState<FlashcardRow[]>(cards);
  const [flipped, setFlipped] = useState(false);
  const [grading, setGrading] = useState(false);
  const [done, setDone] = useState(0);

  useEffect(() => {
    // Initialize the queue once from the due list; don't reshuffle mid-study.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time queue init
    setQueue((q) => (q.length === 0 && done === 0 ? cards : q));
  }, [cards, done]);

  const current = queue[0];

  async function grade(correct: boolean) {
    if (!current || grading) return;
    setGrading(true);
    await fetch(`/api/flashcards/${current.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "review", correct }),
    });
    setQueue((q) => (correct ? q.slice(1) : [...q.slice(1), current]));
    setDone((d) => d + (correct ? 1 : 0));
    setFlipped(false);
    setGrading(false);
    onChange();
  }

  async function promote() {
    if (!current) return;
    await fetch(`/api/flashcards/${current.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "promote" }),
    });
    setQueue((q) => q.slice(1));
    setFlipped(false);
    onChange();
  }

  function speak(text: string) {
    fetch("/api/speech/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, speed: 0.95 }),
    })
      .then((r) => (r.ok ? r.blob() : Promise.reject()))
      .then((b) => new Audio(URL.createObjectURL(b)).play())
      .catch(() => {});
  }

  if (!current) {
    return (
      <Card>
        <EmptyState
          title={done > 0 ? `Nice — ${done} card${done === 1 ? "" : "s"} reviewed` : "Nothing due right now"}
          hint="Cards come back on a schedule: the better you know one, the longer it waits."
        />
      </Card>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <p className="text-xs text-muted">{queue.length} to go · box {current.box}/5</p>
      <button
        onClick={() => setFlipped(true)}
        className="w-full max-w-md cursor-pointer [perspective:1200px]"
      >
        <div
          className={`relative h-60 w-full transition-transform duration-500 [transform-style:preserve-3d] ${
            flipped ? "[transform:rotateY(180deg)]" : ""
          }`}
        >
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-2xl border border-border bg-surface p-6 [backface-visibility:hidden]">
            <p className="text-2xl font-semibold">{current.english}</p>
            <p className="text-xs text-muted">tap to flip</p>
          </div>
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 overflow-y-auto rounded-2xl border border-accent/50 bg-surface p-6 [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <p className="text-2xl font-semibold">{current.spanish}</p>
            {current.part_of_speech ? <p className="text-xs text-muted">{current.part_of_speech}</p> : null}
            {current.example_sentence ? (
              <p className="text-center text-sm text-muted">
                <GlossedSentence
                  sentence={current.example_sentence}
                  glosses={current.example_glosses}
                  unknownWords={current.example_unknown ?? []}
                />
              </p>
            ) : null}
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => { e.stopPropagation(); speak(current.spanish); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); speak(current.spanish); } }}
              className="mt-1 rounded-lg bg-surface-2 px-3 py-1 text-sm hover:text-accent"
            >
              🔊 Hear it
            </span>
          </div>
        </div>
      </button>

      {flipped ? (
        <div className="flex flex-col items-center gap-3">
          <div className="flex gap-3">
            <Button variant="secondary" onClick={() => grade(false)} disabled={grading}>
              Not yet
            </Button>
            <Button onClick={() => grade(true)} disabled={grading}>
              Got it
            </Button>
          </div>
          <button
            onClick={promote}
            className="text-xs text-muted underline decoration-dotted underline-offset-2 hover:text-accent cursor-pointer"
          >
            I know this word — move it to my vocabulary
          </button>
        </div>
      ) : (
        <p className="text-sm text-muted">Think of the Spanish, then flip.</p>
      )}
    </div>
  );
}

// ── Deck: browse, promote, delete ──

function DeckTab({ cards, onChange }: { cards: FlashcardRow[] | null; onChange: () => void }) {
  const [search, setSearch] = useState("");

  if (cards === null) return <div className="flex justify-center py-12"><Spinner /></div>;

  const q = search.toLowerCase().trim();
  const filtered = cards.filter(
    (c) => !q || c.spanish.toLowerCase().includes(q) || c.english.toLowerCase().includes(q)
  );
  const learning = filtered.filter((c) => c.status === "learning");
  const promoted = filtered.filter((c) => c.status === "promoted");

  async function remove(card: FlashcardRow) {
    if (!confirm(`Delete the card "${card.spanish}"?`)) return;
    await fetch(`/api/flashcards/${card.id}`, { method: "DELETE" });
    onChange();
  }

  async function promote(card: FlashcardRow) {
    await fetch(`/api/flashcards/${card.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "promote" }),
    });
    onChange();
  }

  if (cards.length === 0) {
    return (
      <Card>
        <EmptyState
          title="No flashcards yet"
          hint='Go to "New card" and type any word you&apos;re curious about — English or Spanish.'
        />
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Input placeholder="Search cards…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="flex flex-col gap-2">
        {learning.map((c) => (
          <Card key={c.id} className="!p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">
                  {c.spanish} <span className="text-sm font-normal text-muted">— {c.english}</span>
                </p>
                {c.example_sentence ? (
                  <p className="truncate text-xs text-muted">{c.example_sentence}</p>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge tone={c.box >= 4 ? "ok" : c.box >= 2 ? "accent" : "neutral"}>box {c.box}</Badge>
                <button
                  onClick={() => promote(c)}
                  className="rounded-lg px-2 py-1 text-xs text-muted hover:bg-accent-soft hover:text-accent cursor-pointer"
                  title="Move to my vocabulary"
                >
                  Promote
                </button>
                <button
                  onClick={() => remove(c)}
                  className="rounded-lg px-2 py-1 text-xs text-muted hover:bg-danger-soft hover:text-danger cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          </Card>
        ))}
      </div>
      {promoted.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
            Promoted to vocabulary
          </p>
          <div className="flex flex-wrap gap-1.5">
            {promoted.map((c) => (
              <Badge key={c.id} tone="ok">{c.spanish}</Badge>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
