import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { prisma as tenderPrisma } from "@gmd/db-tender";
import { browserFileUrl, isInternalStorageUrl } from "@gmd/dashboard/lib/storedFile";
import { drivePreviewUrl, driveViewUrl } from "@gmd/dashboard/lib/driveLink";

// A stand-in bucket: PUT stores, HEAD reads back, DELETE removes.
const bucket = new Map<string, { body: Buffer; type: string }>();
const s3 = createServer(async (req, res) => {
  const key = new URL(req.url ?? "", "http://s3").pathname;
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk);
  if (req.method === "PUT") bucket.set(key, { body: Buffer.concat(chunks), type: req.headers["content-type"] ?? "" });
  if (req.method === "DELETE") bucket.delete(key);
  const found = bucket.get(key);
  if (req.method === "HEAD" && found) {
    res.setHeader("Content-Type", found.type);
    res.setHeader("Content-Length", req.headers["x-amz-decoded-content-length"] ?? found.body.length);
  }
  const reading = req.method === "HEAD" || req.method === "GET";
  if (req.method === "GET" && found) res.setHeader("Content-Type", found.type);
  res.statusCode = reading && !found ? 404 : 200;
  res.end(req.method === "GET" ? found?.body : undefined);
});
let server: typeof import("../src/server/index");
before(async () => {
  await new Promise<void>((done) => s3.listen(0, "127.0.0.1", done));
  process.env.S3_ENDPOINT_URL = `http://127.0.0.1:${(s3.address() as AddressInfo).port}`;
  process.env.S3_BUCKET = "bucket";
  process.env.S3_ACCESS_KEY = "test";
  process.env.S3_SECRET_KEY = "test";
  // The S3 client reads its settings on import, so load it only now.
  server = await import("../src/server/index");
});
after(() => {
  s3.closeAllConnections();
  s3.close();
});

const rows: Record<string, Record<string, unknown>> = {};
Object.assign(tenderPrisma.contractReview, {
  findUnique: async ({ where: { id } }: { where: { id: string } }) => (rows[id] ? { ...rows[id] } : null),
  update: async ({ where: { id }, data }: { where: { id: string }; data: object }) => Object.assign(rows[id], data),
});

const pdf = (name = "GAD 50 NB.pdf", type = "application/pdf") => new File(["%PDF-1.4 test"], name, { type });

test("stores the drawing and links it to the row", async () => {
  rows.a = { contractNo: "SD26Y/1", diagramUrl: null, diagramVerdict: "OK" };
  const res = await server.uploadDiagramViaServer("a", pdf());
  assert.equal(res.success, true, res.error);
  assert.match(String(rows.a.diagramUrl), /\/bucket\/contract-review\/SD26Y_1\/\d+-GAD_50_NB\.pdf$/);
  assert.equal(rows.a.diagramVerdict, null);
  assert.match(bucket.get(new URL(String(rows.a.diagramUrl)).pathname)!.body.toString(), /%PDF-1\.4 test/);
});

test("rejects a missing file, a non-PDF and an unknown row without storing anything", async () => {
  rows.b = { contractNo: "SD26Y-2", diagramUrl: null };
  const before = bucket.size;
  assert.equal((await server.uploadDiagramViaServer("b", null)).success, false);
  assert.equal((await server.uploadDiagramViaServer("b", pdf("x.png", "image/png"))).success, false);
  assert.equal((await server.uploadDiagramViaServer("missing", pdf())).success, false);
  assert.equal(bucket.size, before);
  assert.equal(rows.b.diagramUrl, null);
});

test("a Drive link replaces an uploaded drawing, and only then removes the old file", async () => {
  rows.c = { contractNo: "SD26Y-3", diagramUrl: null, diagramVerdict: null };
  await server.uploadDiagramViaServer("c", pdf());
  const oldKey = new URL(String(rows.c.diagramUrl)).pathname;
  rows.c.diagramVerdict = "CORRECT";

  assert.equal((await server.linkDiagram("c", "https://drive.google.com/drive/folders/1AbCdEfGhIjKl")).success, false);
  assert.ok(bucket.has(oldKey));
  assert.equal(rows.c.diagramVerdict, "CORRECT");

  const res = await server.linkDiagram("c", " https://drive.google.com/open?id=1AbCdEfGhIjKl&usp=drive_link ");
  assert.equal(res.success, true, res.error);
  assert.equal(rows.c.diagramUrl, "https://drive.google.com/file/d/1AbCdEfGhIjKl/view");
  assert.equal(rows.c.diagramVerdict, null);
  assert.equal(bucket.has(oldKey), false);
});

test("only links to one Google Drive file are accepted", () => {
  const id = "1AbCdEfGhIjKl";
  for (const ok of [`/file/d/${id}/view?usp=sharing`, `/file/u/1/d/${id}/edit`, `/uc?export=download&id=${id}`]) {
    assert.equal(driveViewUrl(`https://drive.google.com${ok}`), `https://drive.google.com/file/d/${id}/view`, ok);
  }
  assert.equal(
    drivePreviewUrl(`https://drive.google.com/file/d/${id}/view?resourcekey=0-ab_C`),
    `https://drive.google.com/file/d/${id}/preview?resourcekey=0-ab_C`,
  );
  for (const bad of [
    "",
    "not a link",
    `http://drive.google.com/file/d/${id}/view`,
    `https://drive.google.com.evil.com/file/d/${id}/view`,
    `https://example.com/file/d/${id}/view`,
    "https://drive.google.com/drive/my-drive",
    "javascript:alert(1)",
  ]) {
    assert.equal(driveViewUrl(bad), null, bad);
  }
});

test("a file on a Docker-only bucket host opens through the app", async () => {
  assert.equal(
    browserFileUrl("http://minio:9000/docs/contract-review/SD26Y-3/1-GAD.pdf"),
    "/api/stored-files/contract-review/SD26Y-3/1-GAD.pdf",
  );
  for (const open of ["https://x.storage.example.com/b/contract-review/a/1.pdf", "http://192.168.1.5:9000/b/k.pdf", ""]) {
    assert.equal(isInternalStorageUrl(open), false);
    assert.equal(browserFileUrl(open), open);
  }

  const { storedFileResponse } = await import("../src/server/s3");
  rows.d = { contractNo: "SD26Y-4", diagramUrl: null };
  await server.uploadDiagramViaServer("d", pdf());
  const segments = new URL(String(rows.d.diagramUrl)).pathname.split("/").slice(2);
  const ok = await storedFileResponse(segments);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("Content-Type"), "application/pdf");
  assert.match(await ok.text(), /%PDF-1\.4 test/);

  assert.equal((await storedFileResponse(["contract-review", "SD26Y-4", "none.pdf"])).status, 404);
  for (const bad of [["secrets", "a.pdf"], ["contract-review", "..", "a.pdf"], ["contract-review"], ["contract-review", "a/b"]]) {
    assert.equal((await storedFileResponse(bad)).status, 400, bad.join("/"));
  }
});
