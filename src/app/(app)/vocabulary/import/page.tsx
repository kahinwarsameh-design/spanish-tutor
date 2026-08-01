"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { Badge, Button, Card, Spinner } from "@/components/ui";
import {
  coerceRow,
  detectColumnMapping,
  FIELD_LABELS,
  IMPORT_FIELDS,
  type CoercedRow,
  type DuplicateStrategy,
  type ImportField,
} from "@/lib/services/importService";

const MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_ROWS = 5000;

type Step = "pick" | "map" | "review" | "done";

interface ParsedFile {
  filename: string;
  fileType: "csv" | "xlsx";
  headers: string[];
  rows: string[][];
}

export default function ImportPage() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>("pick");
  const [error, setError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedFile | null>(null);
  const [mapping, setMapping] = useState<Partial<Record<ImportField, number>>>({});
  const [strategy, setStrategy] = useState<DuplicateStrategy>("merge");
  const [committing, setCommitting] = useState(false);
  const [summary, setSummary] = useState<{
    total: number; imported: number; merged: number; skipped: number; errors: number;
  } | null>(null);
  const [rowErrors, setRowErrors] = useState<{ row_number: number; error: string | null }[]>([]);

  const coerced: CoercedRow[] = useMemo(() => {
    if (!parsed) return [];
    return parsed.rows.map((raw, i) => coerceRow(raw, i + 2, mapping)); // +2: 1-based + header row
  }, [parsed, mapping]);

  const validRows = coerced.filter((r) => r.input !== null);
  const invalidRows = coerced.filter((r) => r.error !== null);

  async function handleFile(file: File) {
    setError(null);
    if (file.size > MAX_FILE_BYTES) {
      setError("File is larger than 4 MB. Split it into smaller files.");
      return;
    }
    const name = file.name.toLowerCase();
    try {
      let headers: string[] = [];
      let rows: string[][] = [];
      let fileType: "csv" | "xlsx";

      if (name.endsWith(".csv")) {
        fileType = "csv";
        const text = await file.text();
        const result = Papa.parse<string[]>(text.replace(/^﻿/, ""), {
          skipEmptyLines: "greedy",
        });
        const data = result.data as string[][];
        if (data.length < 2) throw new Error("File needs a header row plus at least one data row.");
        headers = data[0].map(String);
        rows = data.slice(1);
      } else if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
        fileType = "xlsx";
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: "array" });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const data = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false, defval: "" });
        const nonEmpty = data.filter((r) => r.some((c) => String(c).trim() !== ""));
        if (nonEmpty.length < 2) throw new Error("File needs a header row plus at least one data row.");
        headers = nonEmpty[0].map(String);
        rows = nonEmpty.slice(1).map((r) => r.map(String));
      } else {
        throw new Error("Only .csv and .xlsx files are supported.");
      }

      if (rows.length > MAX_ROWS) throw new Error(`Too many rows (max ${MAX_ROWS}).`);

      setParsed({ filename: file.name, fileType, headers, rows });
      setMapping(detectColumnMapping(headers));
      setStep("map");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read the file.");
    }
  }

  async function commit() {
    if (!parsed || validRows.length === 0) return;
    setCommitting(true);
    setError(null);
    try {
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: parsed.filename,
          fileType: parsed.fileType,
          duplicateStrategy: strategy,
          rows: validRows.map((r) => ({ rowNumber: r.rowNumber, input: r.input })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Import failed");
      setSummary(data.summary);
      setRowErrors(data.rowErrors ?? []);
      setStep("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    } finally {
      setCommitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl rise-in">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Import vocabulary</h1>
          <p className="text-sm text-muted">CSV or XLSX · duplicates handled your way</p>
        </div>
        <a href="/sample-vocabulary.csv" download className="text-sm font-medium text-accent hover:underline">
          Download template
        </a>
      </div>

      {error ? (
        <Card className="mb-4 border-danger-soft bg-danger-soft/40">
          <p className="text-sm text-danger">{error}</p>
        </Card>
      ) : null}

      {step === "pick" && (
        <Card>
          <div
            className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-border py-14"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) handleFile(f);
            }}
          >
            <p className="text-sm font-medium">Drop your spreadsheet here</p>
            <p className="text-xs text-muted">.csv or .xlsx, up to 4 MB / {MAX_ROWS} rows</p>
            <Button variant="secondary" onClick={() => fileInput.current?.click()}>
              Choose file
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = "";
              }}
            />
          </div>
        </Card>
      )}

      {step === "map" && parsed && (
        <div className="flex flex-col gap-4">
          <Card>
            <h2 className="mb-1 text-sm font-semibold">Map columns</h2>
            <p className="mb-4 text-xs text-muted">
              We guessed from your headers — adjust anything that looks wrong. Only “Spanish” is required.
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {IMPORT_FIELDS.map((field) => (
                <label key={field} className="flex items-center justify-between gap-2 text-sm">
                  <span className={field === "spanish" ? "font-medium" : "text-muted"}>
                    {FIELD_LABELS[field]}
                    {field === "spanish" ? " *" : ""}
                  </span>
                  <select
                    className="w-44 rounded-lg border border-border bg-surface px-2 py-1.5 text-sm"
                    value={mapping[field] ?? -1}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setMapping((m) => ({ ...m, [field]: v === -1 ? undefined : v }));
                    }}
                  >
                    <option value={-1}>— not mapped —</option>
                    {parsed.headers.map((h, i) => (
                      <option key={i} value={i}>{h || `Column ${i + 1}`}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </Card>

          <Card>
            <h2 className="mb-3 text-sm font-semibold">Preview (first 5 rows)</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-muted">
                    {parsed.headers.map((h, i) => (
                      <th key={i} className="px-2 py-1.5 font-medium">{h || `Col ${i + 1}`}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {parsed.rows.slice(0, 5).map((r, i) => (
                    <tr key={i} className="border-b border-border/50">
                      {parsed.headers.map((_, j) => (
                        <td key={j} className="max-w-40 truncate px-2 py-1.5">{r[j] ?? ""}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="flex items-center justify-between">
            <Button variant="ghost" onClick={() => { setParsed(null); setStep("pick"); }}>
              Back
            </Button>
            <Button onClick={() => setStep("review")} disabled={mapping.spanish === undefined}>
              {mapping.spanish === undefined ? "Map the Spanish column first" : `Review ${parsed.rows.length} rows`}
            </Button>
          </div>
        </div>
      )}

      {step === "review" && parsed && (
        <div className="flex flex-col gap-4">
          <Card>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="ok">{validRows.length} valid</Badge>
              {invalidRows.length > 0 ? <Badge tone="danger">{invalidRows.length} invalid (will be skipped)</Badge> : null}
            </div>
            {invalidRows.length > 0 && (
              <div className="mt-3 max-h-48 overflow-y-auto rounded-lg bg-surface-2 p-3 text-xs">
                {invalidRows.slice(0, 50).map((r) => (
                  <p key={r.rowNumber} className="py-0.5">
                    <span className="font-medium">Row {r.rowNumber}:</span>{" "}
                    <span className="text-danger">{r.error}</span>
                  </p>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <h2 className="mb-2 text-sm font-semibold">If a word already exists</h2>
            <div className="flex flex-col gap-2">
              {(
                [
                  ["merge", "Merge — keep existing entry, add new forms and fill blank fields (recommended)"],
                  ["skip", "Skip — leave the existing entry untouched"],
                  ["overwrite", "Overwrite — replace the existing entry with the file's values"],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className="flex items-start gap-2 text-sm">
                  <input
                    type="radio"
                    name="strategy"
                    className="mt-1 accent-current"
                    checked={strategy === value}
                    onChange={() => setStrategy(value)}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </Card>

          <div className="flex items-center justify-between">
            <Button variant="ghost" onClick={() => setStep("map")}>Back</Button>
            <Button onClick={commit} disabled={committing || validRows.length === 0}>
              {committing ? <><Spinner /> Importing…</> : `Import ${validRows.length} entries`}
            </Button>
          </div>
        </div>
      )}

      {step === "done" && summary && (
        <Card className="rise-in">
          <h2 className="mb-3 text-lg font-semibold">Import complete</h2>
          <div className="mb-4 flex flex-wrap gap-2">
            <Badge tone="ok">{summary.imported} imported</Badge>
            <Badge tone="accent">{summary.merged} merged/updated</Badge>
            <Badge>{summary.skipped} skipped</Badge>
            {summary.errors > 0 ? <Badge tone="danger">{summary.errors} errors</Badge> : null}
          </div>
          {rowErrors.length > 0 && (
            <div className="mb-4 max-h-40 overflow-y-auto rounded-lg bg-surface-2 p-3 text-xs">
              {rowErrors.map((r) => (
                <p key={r.row_number} className="py-0.5">
                  Row {r.row_number}: <span className="text-danger">{r.error}</span>
                </p>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <Link href="/vocabulary"><Button>Go to vocabulary</Button></Link>
            <Button variant="secondary" onClick={() => { setParsed(null); setSummary(null); setStep("pick"); }}>
              Import another file
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
