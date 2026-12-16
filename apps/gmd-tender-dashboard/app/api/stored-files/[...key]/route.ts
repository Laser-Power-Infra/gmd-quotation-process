import { storedFileResponse } from "@gmd/contract-review/server/s3";
import { auth } from "@/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Streams a drawing / attachment from the bucket, for when browsers cannot reach the bucket's host. */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  if (!(await auth())?.user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return storedFileResponse((await params).key);
}
