import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { handleApiError } from "@/lib/api";
import { importCommitSchema } from "@/lib/services/importService";
import {
  createEntry,
  findByNormalized,
  mergeIntoEntry,
  updateEntry,
} from "@/lib/services/vocabService";
import { normalizeText } from "@/lib/services/normalization";

// Commits a client-parsed import. Rows were already validated client-side,
// but everything is re-validated here with Zod — never trust the browser.
export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await requireUser();
    const body = importCommitSchema.parse(await request.json());

    let imported = 0;
    let merged = 0;
    let skipped = 0;
    let errors = 0;
    const rowOutcomes: {
      row_number: number;
      raw: unknown;
      outcome: string;
      error: string | null;
    }[] = [];

    // Also dedupe within the file itself: first occurrence wins.
    const seenInFile = new Set<string>();

    for (const row of body.rows) {
      const normalized = normalizeText(row.input.spanish);
      try {
        if (seenInFile.has(normalized)) {
          skipped++;
          rowOutcomes.push({ row_number: row.rowNumber, raw: row.input, outcome: "skipped", error: "Duplicate within file" });
          continue;
        }
        seenInFile.add(normalized);

        const existing = await findByNormalized(supabase, user.id, normalized);
        if (existing) {
          if (body.duplicateStrategy === "skip") {
            skipped++;
            rowOutcomes.push({ row_number: row.rowNumber, raw: row.input, outcome: "skipped", error: null });
          } else if (body.duplicateStrategy === "merge") {
            await mergeIntoEntry(supabase, user.id, existing, row.input);
            merged++;
            rowOutcomes.push({ row_number: row.rowNumber, raw: row.input, outcome: "merged", error: null });
          } else {
            await updateEntry(supabase, user.id, existing.id, row.input);
            merged++;
            rowOutcomes.push({ row_number: row.rowNumber, raw: row.input, outcome: "overwritten", error: null });
          }
        } else {
          await createEntry(supabase, user.id, row.input);
          imported++;
          rowOutcomes.push({ row_number: row.rowNumber, raw: row.input, outcome: "imported", error: null });
        }
      } catch (err) {
        errors++;
        rowOutcomes.push({
          row_number: row.rowNumber,
          raw: row.input,
          outcome: "error",
          error: err instanceof Error ? err.message : "Unknown error",
        });
      }
    }

    const { data: importRecord, error: importError } = await supabase
      .from("imports")
      .insert({
        user_id: user.id,
        filename: body.filename,
        file_type: body.fileType,
        total_rows: body.rows.length,
        imported_rows: imported,
        merged_rows: merged,
        skipped_rows: skipped,
        error_rows: errors,
        status: "completed",
      })
      .select("id")
      .single();
    if (importError) throw new Error(importError.message);

    await supabase.from("import_rows").insert(
      rowOutcomes.map((r) => ({
        user_id: user.id,
        import_id: importRecord.id,
        row_number: r.row_number,
        raw: r.raw,
        outcome: r.outcome,
        error: r.error,
      }))
    );

    return NextResponse.json({
      importId: importRecord.id,
      summary: { total: body.rows.length, imported, merged, skipped, errors },
      rowErrors: rowOutcomes.filter((r) => r.outcome === "error"),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
