import { NextResponse } from "next/server";
import { ZodError } from "zod";

// Simple per-user in-memory rate limiter (per server instance — fine for MVP).
const buckets = new Map<string, number[]>();

export function checkRateLimit(userId: string, key: string, maxPerMinute: number): void {
  const now = Date.now();
  const bucketKey = `${userId}:${key}`;
  const timestamps = (buckets.get(bucketKey) ?? []).filter((t) => now - t < 60_000);
  if (timestamps.length >= maxPerMinute) {
    throw new Response(JSON.stringify({ error: "Too many requests — slow down a little." }), {
      status: 429,
      headers: { "Content-Type": "application/json" },
    });
  }
  timestamps.push(now);
  buckets.set(bucketKey, timestamps);
}

/** Uniform JSON error handling for API routes. */
export function handleApiError(err: unknown): Response {
  if (err instanceof Response) return err;
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: "Invalid input", details: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`) },
      { status: 400 }
    );
  }
  const message = err instanceof Error ? err.message : "Unexpected error";
  console.error("[api]", message);
  const status = message === "DUPLICATE" ? 409 : 500;
  return NextResponse.json(
    { error: message === "DUPLICATE" ? "An entry with this Spanish text already exists" : message },
    { status }
  );
}
