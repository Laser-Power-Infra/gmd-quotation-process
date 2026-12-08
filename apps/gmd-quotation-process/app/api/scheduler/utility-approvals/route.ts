/**
 * Ofelia entry point for the daily Utility Approvals reminder job. Thin HTTP shim; the logic lives in
 * `schedular_function/run-utility-approvals.ts`.
 */

export const runtime = "nodejs";
export const maxDuration = 300;

import { NextResponse } from "next/server";
import { JobAlreadyRunningError, requireSyncApiKey, runScheduledUtilityApprovals } from "@/schedular_function";

export async function POST(request: Request) {
  const auth = requireSyncApiKey(request);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  try {
    return NextResponse.json(await runScheduledUtilityApprovals());
  } catch (err) {
    if (err instanceof JobAlreadyRunningError) return NextResponse.json({ success: false, error: err.message }, { status: 409 });
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error(`[scheduler-utility-approvals] fatal: ${message}`, err);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// Credential probe: authenticates without running the job.
export async function GET(request: Request) {
  const auth = requireSyncApiKey(request);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  return NextResponse.json({ success: true, job: "utility-approvals", auth: "ok", note: "POST to run." });
}
