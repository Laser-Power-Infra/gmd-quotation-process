import { randomUUID } from "node:crypto";

/** The JSON the WhatsApp (Evolution) worker reads from RabbitMQ. `to` is digits only, country code first. */
export function whatsappPayload(to: string, text: string, id: string = randomUUID()) {
  return { id, version: 1, type: "whatsapp_text", notification_platform: "whatsapp", recipient: { to: to.replace(/\D/g, "") }, text };
}
