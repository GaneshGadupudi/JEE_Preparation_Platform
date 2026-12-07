import test from "node:test";
import assert from "node:assert/strict";
import { parseExpectedQuestions } from "./chapter-weightage-validation.js";

test("expected question counts accept blank and non-negative whole numbers", () => {
  assert.equal(parseExpectedQuestions("", "JEE Main"), null);
  assert.equal(parseExpectedQuestions("0", "JEE Main"), 0);
  assert.equal(parseExpectedQuestions("3", "JEE Main"), 3);
});

test("expected question counts reject negative, fractional, out-of-range, and invalid values", () => {
  for (const value of ["-1", "100.01", "1.5", "101", "not a number"]) {
    assert.throws(() => parseExpectedQuestions(value, "JEE Main"));
  }
});
