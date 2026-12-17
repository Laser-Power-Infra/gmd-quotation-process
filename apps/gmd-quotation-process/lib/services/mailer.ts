import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import nodemailer, { type Transporter } from "nodemailer";
import { prisma as tenderPrisma } from "@gmd/db-tender";

export type PbgMailInput = {
  to: string | string[];
  cc?: string | string[];
  /** Replies go here instead of the sending address. */
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  /** Mails with the same key form one conversation: each is a reply to the last one, under the first subject. */
  threadKey?: string;
};

export type PbgMailResult = {
  ok: boolean;
  messageId?: string;
  accepted: string[];
  rejected: string[];
  error?: string;
};

let transporter: Transporter | null = null;

function env(name: string): string | undefined {
  const value = process.env[name];
  return value === undefined ? undefined : value.trim();
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

/** True when the minimum SMTP settings are present. */
export function isSmtpConfigured(): boolean {
  return Boolean(env("SMTP_HOST") && env("SMTP_USER") && env("SMTP_PASS"));
}

/** The address mails go out from, or null when SMTP is not set up. */
export function mailFromAddress(): string | null {
  return isSmtpConfigured() ? (env("MAIL_FROM") ?? env("SMTP_USER") ?? null) : null;
}

function fromAddress(): string {
  const from = env("MAIL_FROM") ?? env("SMTP_USER");
  if (!from) {
    throw new Error("Missing MAIL_FROM (or SMTP_USER) environment variable.");
  }
  const name = env("MAIL_FROM_NAME");
  return name ? `"${name.replace(/"/g, "'")}" <${from}>` : from;
}

function getTransporter(): Transporter {
  if (transporter) return transporter;

  const host = env("SMTP_HOST");
  const user = env("SMTP_USER");
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) {
    throw new Error(
      "Missing SMTP configuration: set SMTP_HOST, SMTP_USER and SMTP_PASS.",
    );
  }

  const port = Number(env("SMTP_PORT") ?? "587");
  const secure = parseBoolean(env("SMTP_SECURE"), port === 465);

  transporter = nodemailer.createTransport({
    host,
    port: Number.isFinite(port) ? port : 587,
    secure,
    auth: { user, pass },
    pool: true,
    maxConnections: 1,
    maxMessages: 50,
    connectionTimeout: 20_000,
    greetingTimeout: 20_000,
    socketTimeout: 60_000,
  });

  return transporter;
}

function addressList(value: unknown): string[] {
  if (!value) return [];
  const list = Array.isArray(value) ? value : [value];
  return list
    .map((entry) => {
      if (typeof entry === "string") return entry;
      if (entry && typeof entry === "object" && "address" in entry) {
        return String((entry as { address?: unknown }).address ?? "");
      }
      return "";
    })
    .filter(Boolean);
}

/** Verifies the SMTP connection and credentials without sending a mail. */
export async function verifySmtp(): Promise<void> {
  await getTransporter().verify();
}

/** Closes the pooled SMTP connection so CLI scripts can exit cleanly. */
export async function closeMailer(): Promise<void> {
  if (!transporter) return;
  const current = transporter;
  transporter = null;
  current.close();
}

function logoAttachment(): { filename: string; path: string; cid: string } | null {
  const candidates = [
    env("PBG_MAIL_LOGO_PATH"),
    path.join(process.cwd(), "public", "logo.jpg"),
    path.join(process.cwd(), "apps", "gmd-quotation-process", "public", "logo.jpg"),
  ].filter((candidate): candidate is string => Boolean(candidate));

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return { filename: "gmd-logo.jpg", path: candidate, cid: "gmd-logo" };
    }
  }
  return null;
}

type MailThread = { subject: string; first: string; last: string };
const threadSetting = (key: string) => `mailThread:${createHash("sha1").update(key.toLowerCase()).digest("hex")}`;

/** Last mail of the conversation, kept in UtilitySetting. A failed read only costs the threading, not the mail. */
async function lastInThread(key: string): Promise<MailThread | null> {
  try {
    const v = JSON.parse((await tenderPrisma.utilitySetting.findUnique({ where: { key: threadSetting(key) } }))?.value || "null");
    return v && v.subject && v.first && v.last ? v : null;
  } catch {
    return null;
  }
}

async function saveThread(key: string, t: MailThread): Promise<void> {
  const value = JSON.stringify(t);
  await tenderPrisma.utilitySetting
    .upsert({ where: { key: threadSetting(key) }, create: { key: threadSetting(key), value, updatedBy: "mailer" }, update: { value } })
    .catch((e: unknown) => console.error("[mailer] thread not saved", e));
}

/** Sends one message. Never throws; the caller decides how to log a failure. */
export async function sendPbgMail(input: PbgMailInput): Promise<PbgMailResult> {
  try {
    const logo = logoAttachment();
    const prev = input.threadKey ? await lastInThread(input.threadKey) : null;
    const info = await getTransporter().sendMail({
      from: fromAddress(),
      to: input.to,
      cc: input.cc,
      replyTo: input.replyTo,
      subject: prev ? `Re: ${prev.subject}` : input.subject,
      ...(prev ? { inReplyTo: prev.last, references: [...new Set([prev.first, prev.last])] } : {}),
      html: input.html,
      text: input.text,
      attachments: logo ? [logo] : undefined,
    });

    if (input.threadKey && info.messageId) {
      await saveThread(input.threadKey, { subject: prev?.subject ?? input.subject, first: prev?.first ?? info.messageId, last: info.messageId });
    }

    return {
      ok: true,
      messageId: info.messageId,
      accepted: addressList(info.accepted),
      rejected: addressList(info.rejected),
    };
  } catch (error) {
    return {
      ok: false,
      accepted: [],
      rejected: [],
      error: error instanceof Error ? error.message : "Failed to send mail.",
    };
  }
}
