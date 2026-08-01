import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { handleApiError } from "@/lib/api";
import { vocabEntryInputSchema } from "@/lib/schemas";
import { createEntry, listEntries } from "@/lib/services/vocabService";

export async function GET() {
  try {
    const { supabase, user } = await requireUser();
    const entries = await listEntries(supabase, user.id);
    return NextResponse.json({ entries });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await requireUser();
    const body = await request.json();
    const input = vocabEntryInputSchema.parse(body);
    const entry = await createEntry(supabase, user.id, input);
    return NextResponse.json({ entry }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
