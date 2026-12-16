import test from "node:test";
import assert from "node:assert/strict";
import { sendViaMailService } from "../lib/services/n8nMailService";

const input = { type: "gmd_debtor_reminder", to: ["a@x.com", "b@x.com"], subject: "S", text: "T", threadId: "th1" };
const realFetch = globalThis.fetch;
let calls: { url: string; init: RequestInit }[] = [];
const stub = (res: () => Response | Promise<Response>) => {
  calls = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return res();
  }) as typeof fetch;
};
const env = () => {
  process.env.N8N_MAIL_SERVICE_URL = "https://n8n.test/mail";
  process.env.N8N_MAIL_SERVICE_KEY = "k";
};
test.afterEach(() => {
  globalThis.fetch = realFetch;
});

test("success: JSON body with key header and thread_id, ids returned", async () => {
  env();
  stub(() => Response.json({ success: true, ok: true, messageId: "m1", threadId: "th1", status: "sent", fallback: false }));
  const r = await sendViaMailService(input);
  assert.deepEqual(r, { ok: true, messageId: "m1", threadId: "th1", status: "sent", fallback: false });
  const body = JSON.parse(calls[0].init.body as string);
  assert.equal(body.to, "a@x.com, b@x.com");
  assert.equal(body.thread_id, "th1");
  assert.equal((calls[0].init.headers as Record<string, string>)["x-api-key"], "k");
});

test("401: not ok with the service's error", async () => {
  env();
  stub(() => Response.json({ success: false, error: "bad key" }, { status: 401 }));
  const r = await sendViaMailService(input);
  assert.equal(r.ok, false);
  assert.equal(r.error, "bad key");
});

test("non-JSON body: status decides", async () => {
  env();
  stub(() => new Response("OK", { status: 200 }));
  assert.equal((await sendViaMailService(input)).ok, true);
  stub(() => new Response("<html>", { status: 502 }));
  const r = await sendViaMailService(input);
  assert.equal(r.ok, false);
  assert.match(r.error ?? "", /502/);
});

test("network error never throws", async () => {
  env();
  stub(() => {
    throw new Error("ECONNRESET");
  });
  assert.deepEqual(await sendViaMailService(input), { ok: false, error: "ECONNRESET" });
});

test("missing env: no fetch call", async () => {
  delete process.env.N8N_MAIL_SERVICE_URL;
  delete process.env.N8N_DOCKET_WEBHOOK_URL;
  process.env.N8N_MAIL_SERVICE_KEY = "k";
  stub(() => Response.json({}));
  const r = await sendViaMailService(input);
  assert.equal(r.ok, false);
  assert.equal(calls.length, 0);
  env();
  delete process.env.N8N_MAIL_SERVICE_KEY;
  assert.equal((await sendViaMailService(input)).ok, false);
  assert.equal(calls.length, 0);
});
