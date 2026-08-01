"use client";

import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Card, Input, Spinner } from "@/components/ui";

interface GlueWord {
  id: string;
  word: string;
  category: string;
  enabled: boolean;
}

interface Prefs {
  glueLevel: string;
  defaultStrictness: string;
  sessionCheckinEnabled: boolean;
  showTranslations: boolean;
  ttsVoice: string;
  ttsSpeed: number;
  handsFreeEnabled: boolean;
}

const VOICES = ["alloy", "ash", "ballad", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer", "verse"];

const LEVELS = [
  ["absolute_beginner", "Absolute beginner"],
  ["a1", "A1"],
  ["a2", "A2"],
  ["b1", "B1"],
] as const;

const STRICTNESS = [
  ["locked", "Locked — only approved words"],
  ["comfortable", "Comfortable — ~95% familiar"],
  ["growth", "Growth — ~85–90% familiar"],
  ["challenge", "Challenge — stretch me"],
] as const;

export default function SettingsPage() {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [glue, setGlue] = useState<GlueWord[] | null>(null);
  const [newWord, setNewWord] = useState("");
  const [newCategory, setNewCategory] = useState("filler");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);

  async function previewVoice(voice: string) {
    setPreviewing(true);
    try {
      const res = await fetch("/api/speech/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: "¡Hola! Soy tu tutor de español. ¿Qué quieres practicar hoy?",
          speed: prefs?.ttsSpeed ?? 1,
          voice,
        }),
      });
      if (!res.ok) throw new Error("Preview failed");
      const url = URL.createObjectURL(await res.blob());
      const audio = new Audio(url);
      audio.onended = () => setPreviewing(false);
      audio.onerror = () => setPreviewing(false);
      await audio.play();
    } catch {
      setPreviewing(false);
    }
  }

  async function loadAll() {
    try {
      const [pRes, gRes] = await Promise.all([fetch("/api/preferences"), fetch("/api/glue")]);
      const pData = await pRes.json();
      const gData = await gRes.json();
      if (!pRes.ok) throw new Error(pData.error);
      if (!gRes.ok) throw new Error(gData.error);
      setPrefs(pData.prefs);
      setGlue(gData.words);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load settings");
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async data fetch on mount
    loadAll();
  }, []);

  async function patchPrefs(patch: Partial<Prefs>) {
    if (!prefs) return;
    const optimistic = { ...prefs, ...patch };
    setPrefs(optimistic);
    setSaving(true);
    const res = await fetch("/api/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    setSaving(false);
    if (!res.ok) loadAll();
    // Changing glue level swaps the active filler set.
    if (patch.glueLevel) {
      setGlue(null);
      const gRes = await fetch("/api/glue");
      const gData = await gRes.json();
      if (gRes.ok) setGlue(gData.words);
    }
  }

  async function toggleGlue(word: GlueWord) {
    setGlue((prev) => prev?.map((w) => (w.id === word.id ? { ...w, enabled: !w.enabled } : w)) ?? null);
    await fetch("/api/glue", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle", id: word.id, enabled: !word.enabled }),
    });
  }

  async function addGlue() {
    if (!newWord.trim() || !prefs) return;
    const res = await fetch("/api/glue", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add",
        level: prefs.glueLevel,
        word: { word: newWord.trim(), category: newCategory, enabled: true },
      }),
    });
    if (res.ok) {
      setNewWord("");
      const gRes = await fetch("/api/glue");
      const gData = await gRes.json();
      if (gRes.ok) setGlue(gData.words);
    }
  }

  const glueByCategory = useMemo(() => {
    const map = new Map<string, GlueWord[]>();
    for (const w of glue ?? []) {
      const list = map.get(w.category) ?? [];
      list.push(w);
      map.set(w.category, list);
    }
    return [...map.entries()];
  }, [glue]);

  if (error) return <Card><p className="text-sm text-danger">{error}</p></Card>;
  if (!prefs) return <div className="flex justify-center py-16"><Spinner /></div>;

  return (
    <div className="mx-auto max-w-3xl rise-in">
      <h1 className="mb-1 text-xl font-semibold tracking-tight">Settings</h1>
      <p className="mb-6 text-sm text-muted">
        {saving ? "Saving…" : "Changes save automatically."}
      </p>

      <Card className="mb-4">
        <h2 className="mb-3 text-sm font-semibold">Conversation defaults</h2>
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-xs font-medium text-muted">Grammar-glue level</span>
            <select
              className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm"
              value={prefs.glueLevel}
              onChange={(e) => patchPrefs({ glueLevel: e.target.value })}
            >
              {LEVELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <span className="text-xs text-muted">
              Basic connector words the tutor may always use. Higher levels include all lower ones.
            </span>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-xs font-medium text-muted">Default strictness</span>
            <select
              className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm"
              value={prefs.defaultStrictness}
              onChange={(e) => patchPrefs({ defaultStrictness: e.target.value })}
            >
              {STRICTNESS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 text-sm">
            <span>Ask what I learned at the start of each session</span>
            <input
              type="checkbox"
              checked={prefs.sessionCheckinEnabled}
              onChange={(e) => patchPrefs({ sessionCheckinEnabled: e.target.checked })}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-xs font-medium text-muted">Tutor voice</span>
            <div className="flex gap-2">
              <select
                className="flex-1 rounded-xl border border-border bg-surface px-3 py-2.5 text-sm"
                value={prefs.ttsVoice}
                onChange={(e) => patchPrefs({ ttsVoice: e.target.value })}
              >
                {VOICES.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
              <Button variant="secondary" onClick={() => previewVoice(prefs.ttsVoice)} disabled={previewing}>
                {previewing ? "…" : "▶ Preview"}
              </Button>
            </div>
            <span className="text-xs text-muted">
              All voices speak Castilian Spanish. Preview says a sample sentence.
            </span>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-xs font-medium text-muted">
              Tutor speech speed: {prefs.ttsSpeed.toFixed(2)}×
            </span>
            <input
              type="range"
              min={0.6}
              max={1.2}
              step={0.05}
              value={prefs.ttsSpeed}
              onChange={(e) => patchPrefs({ ttsSpeed: Number(e.target.value) })}
            />
          </label>
        </div>
      </Card>

      <Card>
        <h2 className="mb-1 text-sm font-semibold">Grammar glue words</h2>
        <p className="mb-4 text-xs text-muted">
          The tutor may use these even if they aren&apos;t in your vocabulary. Click a word to
          allow or block it.
        </p>
        {glue === null ? (
          <div className="flex justify-center py-8"><Spinner /></div>
        ) : (
          <div className="flex flex-col gap-4">
            {glueByCategory.map(([category, words]) => (
              <div key={category}>
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
                  {category.replace("_", " ")}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {words.map((w) => (
                    <button key={w.id} onClick={() => toggleGlue(w)} className="cursor-pointer">
                      <Badge tone={w.enabled ? "accent" : "neutral"}>
                        <span className={w.enabled ? "" : "line-through opacity-60"}>{w.word}</span>
                      </Badge>
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <div className="flex gap-2 border-t border-border pt-4">
              <Input
                placeholder="Add a glue word…"
                value={newWord}
                onChange={(e) => setNewWord(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addGlue()}
              />
              <select
                className="rounded-xl border border-border bg-surface px-3 py-2 text-sm"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
              >
                {["filler", "article", "pronoun", "conjunction", "preposition", "question_word", "verb_form", "adverb", "other"].map((c) => (
                  <option key={c} value={c}>{c.replace("_", " ")}</option>
                ))}
              </select>
              <Button variant="secondary" onClick={addGlue}>Add</Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
