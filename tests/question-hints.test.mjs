import assert from "node:assert/strict";
import test from "node:test";
import { MAX_QUESTION_HINT_LENGTH, normalizeQuestionHint } from "../lib/question-hints.mjs";

test("normalizes a non-empty question hint", () => {
  assert.equal(normalizeQuestionHint("  Start by finding the net force.  "), "Start by finding the net force.");
});

test("rejects missing or too-short hints", () => {
  assert.throws(() => normalizeQuestionHint(""), /at least 10 characters/);
  assert.throws(() => normalizeQuestionHint(" Try this "), /at least 10 characters/);
});

test("rejects hints longer than the database column", () => {
  assert.throws(() => normalizeQuestionHint("x".repeat(MAX_QUESTION_HINT_LENGTH + 1)), /1200 characters or fewer/);
});
