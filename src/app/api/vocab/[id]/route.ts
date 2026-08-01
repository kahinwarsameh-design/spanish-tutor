import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { handleApiError } from "@/lib/api";
import { vocabEntryUpdateSchema } from "@/lib/schemas";
import { deleteEntry, updateEntry } from "@/lib/services/vocabService";

const idSchema = z.string().uuid();

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await requireUser();
    const { id } = await params;
    const entryId = idSchema.parse(id);
    const input = vocabEntryUpdateSchema.parse(await request.json());
    await updateEntry(supabase, user.id, entryId, input);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await requireUser();
    const { id } = await params;
    await deleteEntry(supabase, user.id, idSchema.parse(id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
