/**
 * Client for the n8n "Mail service" webhook: one POST per mail, `type` picks the row in its TEMPLATES sheet.
 * JSON body, or multipart when there is an attachment. With a `threadId` the template replies in that Gmail
 * thread (mode reply_if_thread), otherwise it sends a new mail. Never throws.
 */

export interface MailServiceInput {
  type: string;
  to: string | string[];
  cc?: string | string[];
  subject?: string;
  html?: string;
  text?: string;
  fields?: Record<string, unknown>;
  threadId?: string;
  attachment?: { fileName: string; buffer: Buffer; mimeType?: string };
}

export interface MailServiceResult {
  ok: boolean;
  messageId?: string;
  threadId?: string;
  status?: string;
  fallback?: boolean;
  error?: string;
}

const list = (v: string | string[] | undefined) => (Array.isArray(v) ? v.join(", ") : (v ?? ""));

export async function sendViaMailService(input: MailServiceInput): Promise<MailServiceResult> {
  const url = process.env.N8N_MAIL_SERVICE_URL || process.env.N8N_DOCKET_WEBHOOK_URL;
  const key = process.env.N8N_MAIL_SERVICE_KEY;
  if (!url) return { ok: false, error: "Mail service URL is not set (N8N_MAIL_SERVICE_URL)." };
  if (!key) return { ok: false, error: "Mail service key is not set (N8N_MAIL_SERVICE_KEY)." };

  const body = {
    type: input.type,
    to: list(input.to),
    cc: list(input.cc),
    subject: input.subject ?? "",
    html: input.html ?? "",
    text: input.text ?? "",
    thread_id: input.threadId ?? "",
  };
  const headers: Record<string, string> = { "x-api-key": key };
  let payload: BodyInit;
  if (input.attachment) {
    const form = new FormData();
    for (const [k, v] of Object.entries(body)) form.append(k, v);
    form.append("fields", JSON.stringify(input.fields ?? {}));
    const { fileName, buffer, mimeType } = input.attachment;
    form.append("attachment", new Blob([new Uint8Array(buffer)], { type: mimeType ?? "application/octet-stream" }), fileName);
    payload = form;
  } else {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify({ ...body, fields: input.fields ?? {} });
  }

  try {
    const res = await fetch(url, { method: "POST", headers, body: payload, signal: AbortSignal.timeout(30_000) });
    const text = await res.text().catch(() => "");
    let j: Record<string, unknown> = {};
    try {
      j = JSON.parse(text);
    } catch {
      // non-JSON body: judged by the HTTP status alone
    }
    const ok = res.ok && j.success !== false && j.ok !== false;
    const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
    return {
      ok,
      messageId: str(j.messageId),
      threadId: str(j.threadId),
      status: str(j.status),
      fallback: typeof j.fallback === "boolean" ? j.fallback : undefined,
      ...(ok ? {} : { error: str(j.error) ?? str(j.message) ?? `Mail service responded ${res.status}` }),
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to reach the mail service." };
  }
}
