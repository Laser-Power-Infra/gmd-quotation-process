import "server-only";
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const ALLOWED_ATTACHMENT_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
]);

export const MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024;

function getS3Config() {
  return {
    endpoint: process.env.S3_ENDPOINT_URL,
    region: process.env.S3_REGION || "us-east-1",
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY || "",
      secretAccessKey: process.env.S3_SECRET_KEY || "",
    },
    forcePathStyle: true,
  };
}

function getBucket() {
  return process.env.S3_BUCKET || "";
}

const s3Client = new S3Client(getS3Config());

export function buildPublicUrl(key: string): string {
  const endpoint = (process.env.S3_ENDPOINT_URL || "").replace(/\/+$/, "");
  const bucket = getBucket();
  return `${endpoint}/${bucket}/${key.replace(/^\/+/, "")}`;
}

export function keyFromUrl(url: string): string | null {
  if (!url) return null;
  const endpoint = (process.env.S3_ENDPOINT_URL || "").replace(/\/+$/, "");
  const bucket = getBucket();
  const prefix = `${endpoint}/${bucket}/`;
  if (url.startsWith(prefix)) {
    const key = url.slice(prefix.length);
    return key || null;
  }
  return null;
}

export async function uploadToS3(params: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<string> {
  const bucket = getBucket();
  if (!bucket) throw new Error("S3 bucket is not configured.");
  await s3Client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: params.key,
      Body: params.body,
      ContentType: params.contentType,
    }),
  );
  return buildPublicUrl(params.key);
}

export async function deleteFromS3(url: string): Promise<void> {
  const key = keyFromUrl(url);
  if (!key) return;
  const bucket = getBucket();
  if (!bucket) return;
  await s3Client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

export function sanitizeAttachmentFileName(fileName: string): string {
  const base = fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
  return base || "file";
}

export function buildAttachmentKey(
  id: string,
  erpItemCode: string | null,
  fileName: string,
): string {
  const scope = (erpItemCode || id || "item").replace(/[^a-zA-Z0-9_-]/g, "_");
  const timestamp = Date.now();
  const safeName = sanitizeAttachmentFileName(fileName);
  return `gmd-update/${scope}/${timestamp}-${safeName}`;
}

export function validateAttachment(file: File | { type: string; size: number }): void {
  const type = file.type || "";
  if (!ALLOWED_ATTACHMENT_TYPES.has(type)) {
    throw new Error("Only PDF and PNG/JPG/WEBP image files are allowed.");
  }
  if (file.size > MAX_ATTACHMENT_SIZE) {
    throw new Error("Attachment must be 10 MB or smaller.");
  }
}

export const ALLOWED_DIAGRAM_TYPES = new Set(["application/pdf"]);

export function buildDiagramKey(
  id: string,
  contractNo: string | null,
  fileName: string,
): string {
  const scope = (contractNo || id || "item").replace(/[^a-zA-Z0-9_-]/g, "_");
  const timestamp = Date.now();
  const safeName = sanitizeAttachmentFileName(fileName);
  return `contract-review/${scope}/${timestamp}-${safeName}`;
}

export function validateDiagram(file: File | { type: string; size: number }): void {
  const type = file.type || "";
  if (!ALLOWED_DIAGRAM_TYPES.has(type)) {
    throw new Error("Only PDF files are allowed for Upload Drawing.");
  }
  if (file.size > MAX_ATTACHMENT_SIZE) {
    throw new Error("Drawing must be 10 MB or smaller.");
  }
}
/** Presigned PUT so the browser uploads straight to S3 (no server body limit). */
export async function createPresignedPutUrl(
  key: string,
  contentType: string,
  expiresIn = 300,
): Promise<string> {
  const bucket = getBucket();
  if (!bucket) throw new Error("S3 bucket is not configured.");
  return getSignedUrl(
    s3Client,
    new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType }),
    { expiresIn },
  );
}

export async function headObject(
  key: string,
): Promise<{ size: number; contentType: string } | null> {
  const bucket = getBucket();
  if (!bucket) throw new Error("S3 bucket is not configured.");
  try {
    const res = await s3Client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return { size: res.ContentLength ?? 0, contentType: res.ContentType ?? "" };
  } catch {
    return null;
  }
}

const SERVED_FOLDERS = new Set(["contract-review", "gmd-update"]);

/** The file at this key as an HTTP response. Only drawing and attachment folders are served. The caller checks access. */
export async function storedFileResponse(segments: string[]): Promise<Response> {
  const headers = { "X-Content-Type-Options": "nosniff" };
  const safe = segments.length > 1 && segments.every((s) => /^[\w.-]+$/.test(s) && !/^\.+$/.test(s));
  if (!safe || !SERVED_FOLDERS.has(segments[0])) {
    return new Response("Invalid file", { status: 400, headers });
  }
  try {
    const res = await s3Client.send(
      new GetObjectCommand({ Bucket: getBucket(), Key: segments.join("/") }),
    );
    // Anything else (HTML, SVG) could run script on our origin, so it downloads instead.
    const inline = ALLOWED_ATTACHMENT_TYPES.has(res.ContentType ?? "");
    return new Response(res.Body!.transformToWebStream(), {
      headers: {
        ...headers,
        "Content-Type": inline ? res.ContentType! : "application/octet-stream",
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${segments.at(-1)}"`,
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404) return new Response("File not found", { status: 404, headers });
    console.error("[stored-files] read failed:", error);
    return new Response("Failed to load file", { status: 502, headers });
  }
}
