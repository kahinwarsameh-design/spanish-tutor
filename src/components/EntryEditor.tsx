"use client";

import { useState } from "react";
import type { VocabEntry } from "@/lib/types";
import { Button, Input, Spinner } from "@/components/ui";

// Slide-over editor used for both creating and editing entries.

const TYPES = ["word", "phrase", "sentence", "verb", "verb_form", "grammar", "expression", "filler"];
const STATUSES = ["active", "passive", "learning", "mastered", "paused"];

export function EntryEditor({
  entry,
  topics,
  onClose,
  onSaved,
}: {
  entry: VocabEntry | null;
  topics: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [spanish, setSpanish] = useState(entry?.spanish ?? "");
  const [english, setEnglish] = useState(entry?.english ?? "");
  const [entryType, setEntryType] = useState(entry?.entryType ?? "word");
  const [lemma, setLemma] = useState(entry?.lemma ?? "");
  const [exactForms, setExactForms] = useState(
    (entry?.forms ?? []).filter((f) => !f.isGenerated).map((f) => f.form).join(", ")
  );
  const [example, setExample] = useState(entry?.exampleSentence ?? "");
  const [topicName, setTopicName] = useState(entry?.topicName ?? "");
  const [grammarTag, setGrammarTag] = useState(entry?.grammarTag ?? "");
  const [comprehension, setComprehension] = useState(entry?.comprehensionScore ?? 30);
  const [speaking, setSpeaking] = useState(entry?.speakingScore ?? 10);
  const [status, setStatus] = useState(entry?.status ?? "learning");
  const [allowed, setAllowed] = useState(entry?.allowedInTutorSpeech ?? true);
  const [allowRelated, setAllowRelated] = useState(entry?.allowRelatedForms ?? false);
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    const body = {
      spanish: spanish.trim(),
      english: english.trim(),
      entryType,
      lemma: lemma.trim() || null,
      exactForms: exactForms.split(/[,;]/).map((f) => f.trim()).filter(Boolean),
      exampleSentence: example.trim() || null,
      topicName: topicName.trim() || null,
      grammarTag: grammarTag.trim() || null,
      comprehensionScore: comprehension,
      speakingScore: speaking,
      status,
      allowedInTutorSpeech: allowed,
      allowRelatedForms: allowRelated,
      notes: notes.trim() || null,
    };
    try {
      const res = await fetch(entry ? `/api/vocab/${entry.id}` : "/api/vocab", {
        method: entry ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Save failed");
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
      setSaving(false);
    }
  }

  const field = "flex flex-col gap-1 text-sm";
  const label = "text-xs font-medium text-muted";

  return (
    <div className="fixed inset-0 z-30 flex justify-end bg-black/30" onClick={onClose}>
      <div
        className="flex h-full w-full max-w-md flex-col overflow-y-auto bg-surface p-5 shadow-xl rise-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{entry ? "Edit entry" : "New entry"}</h2>
          <Button variant="ghost" onClick={onClose}>Close</Button>
        </div>

        <div className="flex flex-col gap-3">
          <div className={field}>
            <span className={label}>Spanish *</span>
            <Input value={spanish} onChange={(e) => setSpanish(e.target.value)} placeholder="tengo hambre" />
          </div>
          <div className={field}>
            <span className={label}>English</span>
            <Input value={english} onChange={(e) => setEnglish(e.target.value)} placeholder="I am hungry" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className={field}>
              <span className={label}>Type</span>
              <select
                className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm"
                value={entryType}
                onChange={(e) => setEntryType(e.target.value as VocabEntry["entryType"])}
              >
                {TYPES.map((t) => <option key={t} value={t}>{t.replace("_", " ")}</option>)}
              </select>
            </div>
            <div className={field}>
              <span className={label}>Status</span>
              <select
                className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm"
                value={status}
                onChange={(e) => setStatus(e.target.value as VocabEntry["status"])}
              >
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div className={field}>
            <span className={label}>Lemma (base form, e.g. infinitive)</span>
            <Input value={lemma} onChange={(e) => setLemma(e.target.value)} placeholder="comer" />
          </div>
          <div className={field}>
            <span className={label}>Exact known forms (comma-separated)</span>
            <Input value={exactForms} onChange={(e) => setExactForms(e.target.value)} placeholder="como, comes, comí" />
            <p className="text-xs text-muted">
              Only these conjugations/variants count as known. The tutor won&apos;t assume the rest.
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={allowRelated} onChange={(e) => setAllowRelated(e.target.checked)} />
            Allow related regular forms of the lemma (relaxes the rule above)
          </label>
          <div className={field}>
            <span className={label}>Example sentence</span>
            <Input value={example} onChange={(e) => setExample(e.target.value)} placeholder="Yo como pan." />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className={field}>
              <span className={label}>Topic</span>
              <Input value={topicName} onChange={(e) => setTopicName(e.target.value)} placeholder="Restaurant" list="topic-list" />
              <datalist id="topic-list">
                {topics.map((t) => <option key={t} value={t} />)}
              </datalist>
            </div>
            <div className={field}>
              <span className={label}>Grammar tag</span>
              <Input value={grammarTag} onChange={(e) => setGrammarTag(e.target.value)} placeholder="present tense" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className={field}>
              <span className={label}>Comprehension: {comprehension}</span>
              <input type="range" min={0} max={100} value={comprehension} onChange={(e) => setComprehension(Number(e.target.value))} />
            </div>
            <div className={field}>
              <span className={label}>Speaking: {speaking}</span>
              <input type="range" min={0} max={100} value={speaking} onChange={(e) => setSpeaking(Number(e.target.value))} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={allowed} onChange={(e) => setAllowed(e.target.checked)} />
            Tutor may use this in speech
          </label>
          <div className={field}>
            <span className={label}>Notes</span>
            <textarea
              className="min-h-20 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-accent"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {error ? <p className="text-sm text-danger">{error}</p> : null}

          <Button onClick={save} disabled={saving || !spanish.trim()}>
            {saving ? <><Spinner /> Saving…</> : "Save entry"}
          </Button>
        </div>
      </div>
    </div>
  );
}
