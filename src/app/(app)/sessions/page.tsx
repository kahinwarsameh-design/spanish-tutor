import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Badge, Card, EmptyState } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function SessionsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: sessions } = await supabase
    .from("sessions")
    .select("id, mode, scenario, strictness, status, started_at, duration_seconds, summary")
    .eq("user_id", user.id)
    .order("started_at", { ascending: false })
    .limit(50);

  return (
    <div className="mx-auto max-w-2xl rise-in">
      <h1 className="mb-1 text-xl font-semibold tracking-tight">Sessions</h1>
      <p className="mb-6 text-sm text-muted">Your conversation history and summaries.</p>

      {!sessions || sessions.length === 0 ? (
        <Card>
          <EmptyState
            title="No sessions yet"
            hint="Start a conversation and your summaries will collect here."
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          {sessions.map((s) => {
            /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
            const summary = s.summary as any;
            return (
              <Link key={s.id} href={`/sessions/${s.id}`}>
                <Card className="transition-colors hover:border-accent/50">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium capitalize">
                        {s.mode}
                        {s.scenario ? ` · ${s.scenario.replace("_", " ")}` : ""}
                      </p>
                      <p className="text-xs text-muted">
                        {new Date(s.started_at).toLocaleString()} ·{" "}
                        {s.duration_seconds ? `${Math.round(s.duration_seconds / 60)} min` : "—"}
                        {summary ? ` · ${summary.wordsPracticed} words practiced` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone="accent">{s.strictness}</Badge>
                      <Badge tone={s.status === "completed" ? "ok" : "warn"}>{s.status}</Badge>
                    </div>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
