import test from "node:test";
import assert from "node:assert/strict";
import { prepareResumeFile } from "./storage.ts";

test("prepares resume metadata and bytes without writing to local disk", async () => {
  const buffer = Buffer.from("%PDF-1.4 test resume");
  const file = {
    name: "resume.pdf",
    type: "application/pdf",
    size: buffer.length,
    arrayBuffer: async () => buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength,
    ),
  };

  const result = await prepareResumeFile(file, "APP-2026-12345");

  assert.equal(result.filePath, `database:${result.fileName}`);
  assert.equal(result.fileSize, buffer.length);
  assert.deepEqual(result.buffer, buffer);
});
