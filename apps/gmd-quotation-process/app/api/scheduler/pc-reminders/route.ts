/**
 * Ofelia entry point for the performance-certificate reminder job (once a day, 10:30 IST, Mon-Sat).
 *
 * Thin HTTP shim: auth, status codes and response shaping only. The logic lives in
 * `schedular_function/run-pc-reminders.ts`. `?dryRun=1` (or `{"dryRun":true}`) logs plans and never sends.
 */

export const runtime = "nodejs";

// One mail service call (30 s timeout) per due reminder, at most 40 a run, one after another.
export const maxDuration = 900;

import { NextResponse } from "next/server";
import { JobAlreadyRunningError, requireSyncApiKey } from "@/schedular_function";
import { runScheduledPcReminders } from "@/schedular_function/run-pc-reminders";

export async function POST(request: Request) {
  const auth = requireSyncApiKey(request);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as { dryRun?: unknown };
    const q = new URL(request.url).searchParams.get("dryRun");
    const dryRun = body.dryRun === true || q === "1" || q === "true";
    return NextResponse.json(await runScheduledPcReminders({ dryRun }));
  } catch (err) {
    if (err instanceof JobAlreadyRunningError) {
      return NextResponse.json({ success: false, error: err.message }, { status: 409 });
    }
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error(`[scheduler-pc-reminders] fatal: ${message}`, err);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// Credential probe: authenticates without sending any mail.
export async function GET(request: Request) {
  const auth = requireSyncApiKey(request);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  return NextResponse.json({
    success: true,
    job: "pc-reminders",
    auth: "ok",
    runs: ["send"],
    note: "POST to run the reminder pass (?dryRun=1 plans without sending).",
  });
}
