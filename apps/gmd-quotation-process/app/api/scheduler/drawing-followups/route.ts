/**
 * Ofelia entry point for the weekly Drawing Follow-ups mail job. Thin HTTP shim; the logic lives in
 * `schedular_function/run-drawing-followups.ts`.
 */

export const runtime = "nodejs";
export const maxDuration = 300;

import { NextResponse } from "next/server";
import { JobAlreadyRunningError, requireSyncApiKey, runScheduledDrawingFollowups } from "@/schedular_function";

export async function POST(request: Request) {
  const auth = requireSyncApiKey(request);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  try {
    return NextResponse.json(await runScheduledDrawingFollowups());
  } catch (err) {
    if (err instanceof JobAlreadyRunningError) return NextResponse.json({ success: false, error: err.message }, { status: 409 });
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error(`[scheduler-drawing-followups] fatal: ${message}`, err);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// Credential probe: authenticates without running the job.
export async function GET(request: Request) {
  const auth = requireSyncApiKey(request);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  return NextResponse.json({ success: true, job: "drawing-followups", auth: "ok", note: "POST to run." });
}
