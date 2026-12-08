import "server-only";
import { whatsappPayload } from "../whatsappPayload";

/**
 * Puts the message on the RabbitMQ queue the WhatsApp (Evolution) worker reads. Returns null once the broker has
 * taken it, so "SENT" in the log means queued: delivery itself is the worker's.
 */
export async function postWhatsApp(to: string, text: string): Promise<string | null> {
  const url = process.env.RABBITMQ_URL, queue = process.env.WHATSAPP_QUEUE;
  if (!url) return "RABBITMQ_URL is not set.";
  if (!queue) return "WHATSAPP_QUEUE is not set.";
  const { default: amqplib } = await import("amqplib");
  let conn: Awaited<ReturnType<typeof amqplib.connect>> | null = null;
  try {
    // shortcut: one connection per message, fine for a handful a day; share a channel if this ever sends in bulk.
    conn = await amqplib.connect(url, { timeout: 10_000 });
    conn.on("error", () => {}); // a refused queue closes the connection; the await below already reports it
    const ch = await conn.createConfirmChannel();
    await ch.checkQueue(queue); // the queue is the worker's: never create or redeclare it from here
    const body = whatsappPayload(to, text);
    ch.sendToQueue(queue, Buffer.from(JSON.stringify(body)), { persistent: true, contentType: "application/json", messageId: body.id });
    await ch.waitForConfirms();
    return null;
  } catch (err) {
    return `RabbitMQ: ${err instanceof Error ? err.message : "could not queue the message."}`;
  } finally {
    await conn?.close().catch(() => {});
  }
}
