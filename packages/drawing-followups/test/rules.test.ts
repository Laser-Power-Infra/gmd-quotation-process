import test from "node:test";
import assert from "node:assert/strict";
import { buildMails, isDay, parseEmails, type DueContract } from "../src/rules";

const due = (x: Partial<DueContract>): DueContract => ({ contractNo: "SD-1", poNo: "PO-1", project: "", drawingNo: "DRG-1", submittedOn: "2026-12-05", remindersSent: 0, toEmail: "a@client.test", ccEmail: "", contactName: "Mr. Rao", ...x });

test("one mail per client, naming every due contract", () => {
  const mails = buildMails([due({}), due({ contractNo: "SD-2", poNo: "PO-2", toEmail: "A@client.test" }), due({ contractNo: "SD-3", poNo: "PO-3", toEmail: "b@other.test", contactName: "" })], ["own@gmd.test", "a@client.test"]);
  assert.equal(mails.length, 2);
  assert.deepEqual(mails[0].contracts, ["SD-1", "SD-2"]);
  assert.deepEqual(mails[0].cc, ["own@gmd.test"]); // never copied to its own recipient
  assert.equal(mails[0].subject, "Drawing approval pending - PO PO-1, PO-2");
  assert.match(mails[0].text, /^Dear Mr\. Rao,/);
  assert.match(mails[0].text, /Drawing: DRG-1, submitted on 05 Dec 2026/);
  assert.doesNotMatch(mails[0].text, /SD-3/);
  assert.match(mails[1].text, /^Dear Sir \/ Madam,/);
});

test("a PO number cannot break the subject line", () => {
  assert.doesNotMatch(buildMails([due({ poNo: "PO-1\r\nBcc: x@y.z" })], [])[0].subject, /[\r\n]/);
});

test("email lists are checked; days are real days", () => {
  assert.deepEqual(parseEmails("A@x.com; b@y.com, a@x.com"), ["a@x.com", "b@y.com"]);
  assert.deepEqual(parseEmails(null), []);
  assert.throws(() => parseEmails("not-an-email"));
  assert.equal(isDay("2026-02-30"), false);
});
