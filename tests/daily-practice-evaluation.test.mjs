import test from "node:test";
import assert from "node:assert/strict";
import { evaluateDailyPractice, restoreDailyPracticeResponses } from "../lib/daily-practice-evaluation.mjs";

const questions = [
  { id: 1, subject: "Physics", chapter: "Mechanics", topic: "Motion" },
  { id: 2, subject: "Physics", chapter: "Mechanics", topic: "Motion" },
  { id: 3, subject: "Physics", chapter: "Mechanics", topic: "Motion" },
  { id: 4, subject: "Chemistry", chapter: "Kinetics", topic: "Rate law" },
  { id: 5, subject: "Chemistry", chapter: "Kinetics", topic: "Rate law" },
  { id: 6, subject: "Chemistry", chapter: "Kinetics", topic: "Rate law" },
  { id: 7, subject: "Mathematics", chapter: "Algebra", topic: "Sequences" },
  { id: 8, subject: "Mathematics", chapter: "Algebra", topic: "Sequences" },
  { id: 9, subject: "Mathematics", chapter: "Algebra", topic: "Sequences" },
];

test("calculates JEE Main marks and unanswered counts from recorded answers", () => {
  const report = evaluateDailyPractice({
    questions,
    practiceDate: "2026-12-07",
    responses: {
      1: { correct: true, timeSpentMs: 20000 },
      2: { correct: false, timeSpentMs: 40000 },
      4: { correct: true, timeSpentMs: 30000 },
      7: { correct: true, timeSpentMs: 10000 },
      8: { correct: true, timeSpentMs: 30000 },
    },
  });

  assert.equal(report.correct, 4);
  assert.equal(report.wrong, 1);
  assert.equal(report.unanswered, 4);
  assert.equal(report.marks, 15);
  assert.equal(report.maximumMarks, 36);
  assert.equal(report.accuracy, 80);
  assert.deepEqual(report.subjectResults.map(({ subject, marks }) => [subject, marks]), [
    ["Physics", 3],
    ["Chemistry", 4],
    ["Mathematics", 8],
  ]);
  assert.equal(report.consistencyScore, 50);
  assert.equal(report.averageTimeMs, 26000);
  assert.ok(report.conceptsToReview.some((item) => item.concept === "Rate law"));
});

test("compares distinct historical daily answers without counting reattempts twice", () => {
  const report = evaluateDailyPractice({
    questions,
    practiceDate: "2026-12-07",
    responses: { 1: { correct: true } },
    previousAnswers: [
      { d: "2026-12-06", src: "daily", s: "Physics", q: "Q1", ok: false },
      { d: "2026-12-06", src: "daily", s: "Physics", q: "Q1", ok: true },
      { d: "2026-12-06", src: "daily", s: "Chemistry", q: "Q2", ok: false },
      { d: "2026-12-05", src: "plan", s: "Physics", q: "Q3", ok: true },
    ],
  });

  assert.equal(report.previousSessions.length, 1);
  assert.equal(report.previousSessions[0].attempted, 2);
  assert.equal(report.previousSessions[0].correct, 1);
  assert.equal(report.previousSessions[0].marks, 3);
  assert.equal(report.accuracyChange, 50);
});

test("does not claim observed strength or accuracy without answered questions", () => {
  const report = evaluateDailyPractice({ questions, responses: {} });

  assert.equal(report.accuracy, null);
  assert.equal(report.subjectStrength.highest, null);
  assert.equal(report.consistencyScore, null);
  assert.equal(report.unanswered, 9);
});

test("restores completion and recorded correctness only for the current daily question set", () => {
  const currentQuestions = [
    { id: 1, subject: "Physics", chapter: "Mechanics", text: "Q1" },
    { id: 2, subject: "Chemistry", chapter: "Kinetics", text: "Q2" },
  ];
  const restored = restoreDailyPracticeResponses({
    questions: currentQuestions,
    practiceDate: "2026-12-07",
    answers: [
      { d: "2026-12-07", src: "daily", s: "Physics", c: "Mechanics", q: "Q1", ok: true },
      { d: "2026-12-07", src: "daily", s: "Chemistry", c: "Kinetics", q: "Q2", ok: false },
      { d: "2026-12-06", src: "daily", s: "Physics", c: "Mechanics", q: "Q1", ok: false },
      { d: "2026-12-07", src: "plan", s: "Chemistry", c: "Kinetics", q: "Q2", ok: true },
    ],
  });

  assert.equal(restored.complete, true);
  assert.deepEqual(restored.responses, {
    1: { correct: true },
    2: { correct: false },
  });
  assert.equal(restoreDailyPracticeResponses({
    questions: currentQuestions,
    practiceDate: "2026-12-07",
    answers: [{ d: "2026-12-07", src: "daily", s: "Physics", c: "Mechanics", q: "Q1", ok: true }],
  }).complete, false);
});
