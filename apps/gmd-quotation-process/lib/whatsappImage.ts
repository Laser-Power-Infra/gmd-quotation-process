import "server-only";

/** Pictures do not go through the RabbitMQ queue (its worker takes text only): they are posted to the Evolution API itself. */
export const whatsAppImageReady = () => Boolean(process.env.EVOLUTION_API_KEY && process.env.EVOLUTION_API_INSTANCE);

/** Sends one picture by URL; null when accepted, else the error text. */
export async function sendWhatsAppImage(to: string, url: string, caption: string): Promise<string | null> {
  const base = (process.env.EVOLUTION_API_BASE_URL || "http://evolution-api:8080").replace(/\/+$/, "");
  try {
    const res = await fetch(`${base}/message/sendMedia/${encodeURIComponent(process.env.EVOLUTION_API_INSTANCE!)}`, {
      method: "POST", headers: { "Content-Type": "application/json", apikey: process.env.EVOLUTION_API_KEY! },
      body: JSON.stringify({ number: to, mediatype: "image", mimetype: "image/png", media: url, caption }),
      signal: AbortSignal.timeout(60_000),
    });
    return res.ok ? null : `Evolution answered ${res.status}`;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
