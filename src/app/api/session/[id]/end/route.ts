import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { handleApiError } from "@/lib/api";
import { applySessionScoring, buildSessionSummary } from "@/lib/services/analyticsService";

// End a session: compute the summary, apply scoring, store both.
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await requireUser();
    const { id: sessionId } = await params;

    const { data: session, error } = await supabase
      .from("sessions")
      .select("*")
      .eq("id", sessionId)
      .eq("user_id", user.id)
      .single();
    if (error || !session) throw new Error("Session not found");
    if (session.status !== "active") {
      return NextResponse.json({ summary: session.summary });
    }

    const durationSeconds = Math.max(
      0,
      Math.round((Date.now() - new Date(session.started_at).getTime()) / 1000)
    );

    await applySessionScoring(supabase, user.id, sessionId);
    const summary = await buildSessionSummary(supabase, user.id, sessionId, durationSeconds);

    const { error: updateError } = await supabase
      .from("sessions")
      .update({
        status: "completed",
        ended_at: new Date().toISOString(),
        duration_seconds: durationSeconds,
        summary,
      })
      .eq("id", sessionId);
    if (updateError) throw new Error(updateError.message);

    return NextResponse.json({ summary });
  } catch (err) {
    return handleApiError(err);
  }
}
