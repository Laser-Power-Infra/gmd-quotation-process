import { parseIntake, runIntake } from "@/lib/approvedDrawingIntake";
import { requireSyncApiKey } from "@/schedular_function/auth";

// The n8n workflow "GMD – Approved drawings / GTP from mail" posts here (documentation/approved-drawings-api.md).
// Key: GMD_DRAWINGS_API_KEY in x-api-key, as for /api/drawings; the scheduler's key is refused.

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_BODY = 60 * 1024 * 1024;

export async function POST(request: Request) {
  const auth = requireSyncApiKey(request, "GMD_DRAWINGS_API_KEY");
  if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });
  const length = Number(request.headers.get("content-length"));
  if (!(length > 0)) return Response.json({ error: "Send the body with a Content-Length header." }, { status: 411 });
  if (length > MAX_BODY) return Response.json({ error: "The mail's PDFs are too large." }, { status: 413 });
  let intake;
  try {
    intake = parseIntake(await request.json());
  } catch (error) {
    return Response.json({ error: error instanceof SyntaxError ? "Invalid JSON." : (error as Error).message }, { status: 400 });
  }
  try {
    return Response.json(await runIntake(intake));
  } catch (error) {
    console.error("[approved-drawings] failed:", error);
    return Response.json({ error: "Server error; try again later." }, { status: 500 });
  }
}
