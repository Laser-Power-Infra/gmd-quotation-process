import assert from "node:assert/strict";
import { test } from "node:test";
import { whatsappPayload } from "../src/whatsappPayload";

test("whatsappPayload: the queue format, number as digits only", () => {
  assert.deepEqual(whatsappPayload("+91 98306-00932", "Kindly send the pending photos if any", "3f1c9a52-8d1e-4b7a-9c3e-2a6f0b1d4e77"), {
    id: "3f1c9a52-8d1e-4b7a-9c3e-2a6f0b1d4e77",
    version: 1,
    type: "whatsapp_text",
    notification_platform: "whatsapp",
    recipient: { to: "919830600932" },
    text: "Kindly send the pending photos if any",
  });
});

test("whatsappPayload: every message gets its own id", () => {
  assert.notEqual(whatsappPayload("919830600932", "a").id, whatsappPayload("919830600932", "a").id);
});
