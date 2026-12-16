import { storedFileResponse } from "@gmd/contract-review/server/s3";
import { denyIfNoAccess } from "@/lib/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Streams a drawing / attachment from the bucket, for when browsers cannot reach the bucket's host. */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const denied = await denyIfNoAccess();
  if (denied) return denied;
  return storedFileResponse((await params).key);
}
