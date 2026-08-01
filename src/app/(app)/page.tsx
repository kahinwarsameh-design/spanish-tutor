import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Badge, Button, Card } from "@/components/ui";

export const dynamic = "force-dynamic";

function countNewWords(entries: { created_at: string }[]): number {
  const twoWeeksAgo = Date.now() - 14 * 24 * 3600 * 1000;
  return entries.filter((e) => new Date(e.created_at).getTime() > twoWeeksAgo).length;
}

function formatDuration(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.round((totalSeconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null; // proxy already redirects

  const [entriesRes, sessionsRes, dueCardsRes] = await Promise.all([
    supabase
      .from("vocab_entries")
      .select("id, spanish, status, comprehension_score, speaking_score, last_practiced_at, created_at")
      .eq("user_id", user.id),
    supabase
      .from("sessions")
      .select("id, mode, scenario, strictness, started_at, duration_seconds, status, summary")
      .eq("user_id", user.id)
      .order("started_at", { ascending: false })
      .limit(5),
    supabase
      .from("flashcards")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("status", "learning")
      .lte("due_at", new Date().toISOString()),
  ]);
  const dueCards = dueCardsRes.count ?? 0;

  const entries = entriesRes.data ?? [];
  const sessions = sessionsRes.data ?? [];

  const total = entries.length;
  const active = entries.filter((e) => e.status === "active").length;
  const passive = entries.filter((e) => e.status === "passive").length;
  const weak = entries.filter((e) => e.comprehension_score < 40 && e.status !== "paused");
  const newWords = countNewWords(entries);
  const recentlyPracticed = entries
    .filter((e) => e.last_practiced_at)
    .sort((a, b) => (b.last_practiced_at! > a.last_practiced_at! ? 1 : -1))
    .slice(0, 6);
  const totalSeconds = sessions.reduce((acc, s) => acc + (s.duration_seconds ?? 0), 0);

  const stats: { label: string; value: string | number }[] = [
    { label: "Total words", value: total },
    { label: "Active", value: active },
    { label: "Passive", value: passive },
    { label: "New (14 days)", value: newWords },
    { label: "Weak", value: weak.length },
    { label: "Practice time", value: formatDuration(totalSeconds) },
  ];

  return (
    <div className="rise-in">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">¡Hola!</h1>
          <p className="text-sm text-muted">Your Spanish, at your pace.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/vocabulary/import"><Button variant="secondary">Import vocabulary</Button></Link>
          <Link href="/practice"><Button>Start conversation</Button></Link>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map((s) => (
          <Card key={s.label} className="!p-4">
            <p className="text-xs text-muted">{s.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{s.value}</p>
          </Card>
        ))}
      </div>

      {dueCards > 0 && (
        <Card className="mb-4 border-accent/40 bg-accent-soft/20">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm">
              <span className="font-semibold">{dueCards}</span> flashcard{dueCards === 1 ? "" : "s"} due for review
            </p>
            <Link href="/flashcards"><Button variant="secondary">Study now</Button></Link>
          </div>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-sm font-semibold">Weak words to revisit</h2>
          {weak.length === 0 ? (
            <p className="text-sm text-muted">Nothing flagged right now. Nice.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {weak.slice(0, 12).map((e) => (
                <Badge key={e.id} tone="warn">{e.spanish}</Badge>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h2 className="mb-3 text-sm font-semibold">Recently practiced</h2>
          {recentlyPracticed.length === 0 ? (
            <p className="text-sm text-muted">No practice yet — start your first conversation.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {recentlyPracticed.map((e) => (
                <Badge key={e.id} tone="accent">{e.spanish}</Badge>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card className="mt-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Recent sessions</h2>
          <Link href="/sessions" className="text-sm text-accent hover:underline">All sessions</Link>
        </div>
        {sessions.length === 0 ? (
          <p className="text-sm text-muted">Your session summaries will appear here.</p>
        ) : (
          <div className="flex flex-col divide-y divide-border">
            {sessions.map((s) => (
              <Link
                key={s.id}
                href={`/sessions/${s.id}`}
                className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-accent"
              >
                <span className="capitalize">
                  {s.mode}{s.scenario ? ` · ${s.scenario}` : ""}
                </span>
                <span className="flex items-center gap-3 text-muted">
                  <span>{new Date(s.started_at).toLocaleDateString()}</span>
                  <span>{s.duration_seconds ? formatDuration(s.duration_seconds) : "—"}</span>
                </span>
              </Link>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
