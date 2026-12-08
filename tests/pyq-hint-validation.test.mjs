import assert from "node:assert/strict";
import test from "node:test";
import { validateQuestion } from "../lib/pyq-validate.js";

const validMcq = {
  exam: "JEE Main",
  year: 2025,
  type: "MCQ",
  text: "Which quantity is conserved in this interaction?",
  topicId: 1,
  sourceFile: "paper.pdf",
  sourcePage: 1,
  options: ["Energy", "Temperature", "Volume", "Pressure"],
  correct: [0],
  explanation: "The total energy remains constant.",
  hint: "Identify the relevant conservation law.",
};

test("requires a usable cached hint before an MCQ can be published", () => {
  assert.deepEqual(validateQuestion(validMcq), []);
  assert.ok(validateQuestion({ ...validMcq, hint: "" }).some((problem) => problem.includes("hint")));
});
