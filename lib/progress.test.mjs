import test from "node:test";
import assert from "node:assert/strict";
import { strengthMap, summarize } from "./progress.ts";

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

test("strengthMap counts every attempt, resolves chapter aliases, and keeps unmatched attempts visible", () => {
  const result = strengthMap({
    answers: [
      { s: " physics ", c: "electromagnetism", q: "same question", ok: true },
      { s: "Physics", c: "Current Electricity", q: "same question", ok: false },
      { s: "Chemistry", c: "Unknown Chapter", q: "unmapped", ok: true },
    ],
    chapters: [{
      id: "Physics:Current Electricity",
      subject: "Physics",
      chapter: "Current Electricity",
      aliases: ["Electromagnetism"],
    }],
  });

  assert.equal(result.chapters[0].total, 2);
  assert.equal(result.chapters[0].correct, 1);
  assert.deepEqual(result.chapters[1], {
    subject: "Chemistry",
    category: "Other",
    chapter: "Unknown Chapter",
    id: '["unmapped","Chemistry","Unknown Chapter"]',
    correct: 1,
    total: 1,
    accuracy: 1,
    strength: "strong",
  });
  assert.equal(result.subjects.reduce((sum, subject) => sum + subject.total, 0), 3);
});
