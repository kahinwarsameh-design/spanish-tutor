import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Badge, Button, Card } from "@/components/ui";
import { DownloadTranscript } from "@/components/DownloadTranscript";
import { FlashcardAddChip } from "@/components/FlashcardAddChip";
import type { SessionSummary } from "@/lib/types";

export const dynamic = "force-dynamic";

function WordList({ title, words, tone }: { title: string; words: string[]; tone: "neutral" | "accent" | "ok" | "warn" | "danger" }) {
  if (words.length === 0) return null;
  return (
    <div>
      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{title}</p>
      <div className="flex flex-wrap gap-1.5">
        {words.map((w) => (
          <Badge key={w} tone={tone}>{w}</Badge>
        ))}
      </div>
    </div>
  );
}

export default async function SessionResultsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: session }, { data: turns }] = await Promise.all([
    supabase.from("sessions").select("*").eq("id", id).eq("user_id", user.id).single(),
    supabase
      .from("turns")
      .select("turn_index, role, spanish_text, english_text, is_explanation, validation")
      .eq("session_id", id)
      .order("turn_index"),
  ]);
  if (!session) notFound();

  const summary = session.summary as SessionSummary | null;
  const durationMin = session.duration_seconds ? Math.max(1, Math.round(session.duration_seconds / 60)) : null;

  return (
    <div className="mx-auto max-w-2xl rise-in">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold capitalize tracking-tight">
            {session.mode}
            {session.scenario ? ` · ${session.scenario.replace("_", " ")}` : ""}
          </h1>
          <p className="text-sm text-muted">
            {new Date(session.started_at).toLocaleString()}
            {durationMin ? ` · ${durationMin} min` : ""} · {session.strictness}
          </p>
        </div>
        <div className="flex gap-2">
          <DownloadTranscript
            meta={{
              mode: session.mode,
              scenario: session.scenario,
              strictness: session.strictness,
              startedAt: session.started_at,
            }}
            turns={turns ?? []}
            summary={summary}
          />
          <Link href="/practice"><Button>Practice again</Button></Link>
        </div>
      </div>

      {summary ? (
        <Card className="mb-4">
          <div className="mb-4 grid grid-cols-3 gap-3 text-center">
            <div>
              <p className="text-2xl font-semibold tabular-nums">{summary.wordsPracticed}</p>
              <p className="text-xs text-muted">words practiced</p>
            </div>
            <div>
              <p className="text-2xl font-semibold tabular-nums">{summary.wordsUsedCorrectly.length}</p>
              <p className="text-xs text-muted">used correctly</p>
            </div>
            <div>
              <p className="text-2xl font-semibold tabular-nums">{summary.wordsExplained.length}</p>
              <p className="text-xs text-muted">needed explaining</p>
            </div>
          </div>
          <div className="flex flex-col gap-4">
            <WordList title="Heard" words={summary.wordsHeard.slice(0, 30)} tone="accent" />
            <WordList title="You used correctly" words={summary.wordsUsedCorrectly} tone="ok" />
            <WordList title="Needs work" words={summary.wordsUsedIncorrectly} tone="warn" />
            {summary.wordsExplained.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
                  You asked about — tap to make a flashcard
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {summary.wordsExplained.map((w) => (
                    <FlashcardAddChip key={w} word={w} />
                  ))}
                </div>
              </div>
            )}
            <WordList title="Tutor tried to use (blocked by validator)" words={summary.unauthorizedAttempts} tone="danger" />
            <WordList title="Recommended for next session" words={summary.recommendedNext} tone="accent" />
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">Mistakes</p>
              {summary.corrections.length === 0 ? (
                <p className="text-sm text-muted">None recorded this session. ¡Muy bien!</p>
              ) : (
                <div className="flex flex-col gap-2 text-sm">
                  {summary.corrections.map((c, i) => (
                    <div key={i} className="rounded-lg bg-warn-soft/50 px-3 py-2">
                      <p>
                        <span className="text-muted line-through">{c.original}</span>{" "}
                        <span className="font-medium">→ {c.corrected}</span>
                      </p>
                      {c.note ? <p className="text-xs text-muted">{c.note}</p> : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Card>
      ) : (
        <Card className="mb-4">
          <p className="text-sm text-muted">
            This session is still open — end it from the conversation screen to see the summary.
          </p>
        </Card>
      )}

      <Card>
        <h2 className="mb-3 text-sm font-semibold">Transcript</h2>
        <div className="flex flex-col gap-2.5">
          {(turns ?? []).map((t) => (
            <div key={t.turn_index} className={`flex ${t.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${
                  t.role === "user" ? "bg-accent text-accent-fg" : t.is_explanation ? "bg-accent-soft/40" : "bg-surface-2"
                }`}
              >
                <p>{t.spanish_text}</p>
                {t.english_text && t.role === "tutor" ? (
                  <p className="mt-0.5 text-xs opacity-70">{t.english_text}</p>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
