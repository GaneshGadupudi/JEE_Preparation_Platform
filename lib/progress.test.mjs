import test from "node:test";
import assert from "node:assert/strict";
import { summarize } from "./progress.js";

test("summarize maps legacy chapter names to their canonical progress entry", () => {
  const result = summarize({
    answers: [
      { d: "2026-01-01", s: "Physics", c: "Electromagnetism", q: "old", ok: false },
      { d: "2026-01-01", s: "Physics", c: "Current Electricity", q: "current", ok: true },
    ],
    done: [],
    timeLog: [],
    curriculumChapters: [{
      subject: "Physics",
      chapter: "Current Electricity",
      aliases: ["Electromagnetism"],
    }],
    now: new Date("2026-01-01T12:00:00"),
  });

  assert.deepEqual(result.revisit, [{
    subject: "Physics",
    chapter: "Current Electricity",
    correct: 1,
    total: 2,
  }]);
});
