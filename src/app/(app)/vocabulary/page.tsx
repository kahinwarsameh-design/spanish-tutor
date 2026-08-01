"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { VocabEntry } from "@/lib/types";
import { Badge, Button, Card, EmptyState, Input, Spinner } from "@/components/ui";
import { EntryEditor } from "@/components/EntryEditor";
import { CheckinCard } from "@/components/CheckinCard";

const STATUS_TONES: Record<string, "neutral" | "accent" | "ok" | "warn" | "danger"> = {
  active: "ok",
  passive: "accent",
  learning: "warn",
  mastered: "neutral",
  paused: "neutral",
};

export default function VocabularyPage() {
  const [entries, setEntries] = useState<VocabEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [topicFilter, setTopicFilter] = useState<string>("all");
  const [editing, setEditing] = useState<VocabEntry | "new" | null>(null);
  const [quickAdd, setQuickAdd] = useState(false);
  const [quickAddSaved, setQuickAddSaved] = useState<number | null>(null);

  async function load() {
    try {
      const res = await fetch("/api/vocab");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to load");
      setEntries(data.entries);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load vocabulary");
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async data fetch on mount
    load();
  }, []);

  const topics = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries ?? []) if (e.topicName) set.add(e.topicName);
    return [...set].sort();
  }, [entries]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return (entries ?? []).filter((e) => {
      if (statusFilter !== "all" && e.status !== statusFilter) return false;
      if (typeFilter !== "all" && e.entryType !== typeFilter) return false;
      if (topicFilter !== "all" && e.topicName !== topicFilter) return false;
      if (q && !e.spanish.toLowerCase().includes(q) && !e.english.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [entries, search, statusFilter, typeFilter, topicFilter]);

  async function handleDelete(entry: VocabEntry) {
    if (!confirm(`Delete "${entry.spanish}"? This cannot be undone.`)) return;
    const res = await fetch(`/api/vocab/${entry.id}`, { method: "DELETE" });
    if (res.ok) setEntries((prev) => prev?.filter((e) => e.id !== entry.id) ?? null);
  }

  return (
    <div className="rise-in">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Vocabulary</h1>
          <p className="text-sm text-muted">
            {entries ? `${entries.length} entries` : "Loading…"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/vocabulary/import">
            <Button variant="secondary">Import file</Button>
          </Link>
          <Button variant="secondary" onClick={() => { setQuickAdd(true); setQuickAddSaved(null); }}>
            Quick add
          </Button>
          <Button onClick={() => setEditing("new")}>Add entry</Button>
        </div>
      </div>

      {quickAddSaved !== null && (
        <Card className="mb-4 rise-in border-ok-soft bg-ok-soft/30">
          <p className="text-sm text-ok">
            Added {quickAddSaved} {quickAddSaved === 1 ? "entry" : "entries"} to your vocabulary.
          </p>
        </Card>
      )}

      {quickAdd && (
        <div
          className="fixed inset-0 z-30 flex items-start justify-center overflow-y-auto bg-black/30 p-4 pt-16"
          onClick={() => setQuickAdd(false)}
        >
          <div className="w-full max-w-xl" onClick={(e) => e.stopPropagation()}>
            <CheckinCard
              title="Quick add"
              hint={`Type or speak anything — "cocina = kitchen, and the past of comer: comí, comiste". I'll sort it into entries and you confirm before saving.`}
              showSkip={false}
              onDone={(saved) => {
                setQuickAdd(false);
                if (saved > 0) {
                  setQuickAddSaved(saved);
                  load();
                }
              }}
            />
            <div className="mt-2 text-center">
              <Button variant="ghost" onClick={() => setQuickAdd(false)}>Cancel</Button>
            </div>
          </div>
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        <div className="min-w-48 flex-1">
          <Input
            placeholder="Search Spanish or English…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="rounded-xl border border-border bg-surface px-3 py-2 text-sm"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All statuses</option>
          {["active", "passive", "learning", "mastered", "paused"].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select
          className="rounded-xl border border-border bg-surface px-3 py-2 text-sm"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
        >
          <option value="all">All types</option>
          {["word", "phrase", "sentence", "verb", "verb_form", "grammar", "expression", "filler"].map((t) => (
            <option key={t} value={t}>{t.replace("_", " ")}</option>
          ))}
        </select>
        {topics.length > 0 && (
          <select
            className="rounded-xl border border-border bg-surface px-3 py-2 text-sm"
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
          >
            <option value="all">All topics</option>
            {topics.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        )}
      </div>

      {error ? (
        <Card><p className="text-sm text-danger">{error}</p></Card>
      ) : entries === null ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            title={entries.length === 0 ? "No vocabulary yet" : "Nothing matches your filters"}
            hint={
              entries.length === 0
                ? "Import your spreadsheet or add your first word — the tutor can only use what's in here."
                : undefined
            }
            action={
              entries.length === 0 ? (
                <Link href="/vocabulary/import"><Button>Import spreadsheet</Button></Link>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          {filtered.map((e) => (
            <button
              key={e.id}
              onClick={() => setEditing(e)}
              className="group flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-left transition-colors hover:border-accent/50 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate font-medium">{e.spanish}</span>
                  {!e.allowedInTutorSpeech && <Badge tone="danger">tutor won&apos;t use</Badge>}
                </div>
                <p className="truncate text-sm text-muted">{e.english || "—"}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {e.topicName ? <span className="hidden text-xs text-muted sm:inline">{e.topicName}</span> : null}
                <Badge>{e.entryType.replace("_", " ")}</Badge>
                <Badge tone={STATUS_TONES[e.status]}>{e.status}</Badge>
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(ev) => { ev.stopPropagation(); handleDelete(e); }}
                  onKeyDown={(ev) => { if (ev.key === "Enter") { ev.stopPropagation(); handleDelete(e); } }}
                  className="hidden rounded-lg px-2 py-1 text-xs text-muted hover:bg-danger-soft hover:text-danger group-hover:inline-block"
                >
                  Delete
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {editing !== null && (
        <EntryEditor
          entry={editing === "new" ? null : editing}
          topics={topics}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}
    </div>
  );
}
