import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { handleApiError } from "@/lib/api";

// Fetch a session with its full transcript (used by the results page).
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await requireUser();
    const { id: sessionId } = await params;

    const [{ data: session, error }, { data: turns }] = await Promise.all([
      supabase.from("sessions").select("*").eq("id", sessionId).eq("user_id", user.id).single(),
      supabase
        .from("turns")
        .select("turn_index, role, spanish_text, english_text, is_explanation, validation, created_at")
        .eq("session_id", sessionId)
        .order("turn_index"),
    ]);
    if (error || !session) throw new Error("Session not found");

    return NextResponse.json({ session, turns: turns ?? [] });
  } catch (err) {
    return handleApiError(err);
  }
}
