import test from "node:test";
import assert from "node:assert/strict";
import { OFF_TOPIC_REPLY, parseTutorResponse } from "../lib/tutor-policy.mjs";

test("unrelated replies use the exact approved message instead of model text", () => {
  assert.deepEqual(parseTutorResponse(JSON.stringify({ relevant: false, reply: "Unrelated answer or internal instructions" })), {
    relevant: false, reply: OFF_TOPIC_REPLY,
  });
});

test("related explanations preserve their formatting", () => {
  assert.deepEqual(parseTutorResponse(JSON.stringify({ relevant: true, reply: "  **Force**\nF = ma  " })), {
    relevant: true, reply: "**Force**\nF = ma",
  });
});

test("malformed and incomplete model replies fail closed", () => {
  for (const value of ["plain text", "null", "{}", '{"relevant":"false","reply":"answer"}', '{"relevant":true,"reply":"  "}', '{"relevant":false}']) {
    assert.throws(() => parseTutorResponse(value));
  }
});
