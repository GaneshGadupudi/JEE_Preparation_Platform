import assert from "node:assert/strict";
import test from "node:test";
import { shuffleQuestionOptions } from "./question-options.mjs";

test("shuffles generated choices while preserving their correctness and content", () => {
  const options = [
    { text: "Correct", isCorrect: true, explanation: "Right" },
    { text: "Wrong A", isCorrect: false, explanation: "Distractor A" },
    { text: "Wrong B", isCorrect: false, explanation: "Distractor B" },
    { text: "Wrong C", isCorrect: false, explanation: "Distractor C" },
  ];
  const positions = new Set();

  for (let attempt = 0; attempt < 100; attempt += 1) {
    const shuffled = shuffleQuestionOptions(options);
    assert.deepEqual([...shuffled].sort((a, b) => a.text.localeCompare(b.text)), [...options].sort((a, b) => a.text.localeCompare(b.text)));
    assert.equal(shuffled.filter((option) => option.isCorrect).length, 1);
    positions.add(shuffled.findIndex((option) => option.isCorrect));
  }

  assert.equal(positions.size, 4);
  assert.equal(options[0].isCorrect, true);
});
