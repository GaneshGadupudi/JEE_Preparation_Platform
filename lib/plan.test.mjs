import test from "node:test";
import assert from "node:assert/strict";
import { buildPlan, dailyTaskLimit, daysUntil, studyPlanProgress } from "./plan.js";

const profile = { hours: "6+ hours", focus: [], strengths: [] };

function chaptersBySubject(countPerSubject = 1) {
  return ["Physics", "Chemistry", "Mathematics"].flatMap((subject) =>
    Array.from({ length: countPerSubject }, (_, index) => ({
      id: `${subject}:Chapter ${index + 1}`,
      subject,
      chapter: `Chapter ${index + 1}`,
      category: "Test category",
      file: "chapter.md",
      publishedPyqCount: index + 1,
      publishedDailyCount: 1,
    })));
}

test("daysUntil uses calendar days and clamps past dates to zero", () => {
  const now = new Date(2026, 0, 1, 23, 30);
  assert.equal(daysUntil("2026-01-03", now), 2);
  assert.equal(daysUntil("2025-12-31", now), 0);
  assert.equal(daysUntil("not-a-date", now), 0);
});

test("daily workload limits match available hours and phase", () => {
  assert.equal(dailyTaskLimit(2, "foundation"), 3);
  assert.equal(dailyTaskLimit(4, "foundation"), 5);
  assert.equal(dailyTaskLimit(6, "final"), 10);
  const tasks = buildPlan({
    profile,
    daysLeft: 20,
    chapters: chaptersBySubject(30),
    date: "2026-01-01",
  });
  assert.ok(tasks.length <= 10);
  assert.equal(new Set(tasks.map((task) => task.id)).size, tasks.length);
});

test("new syllabus chapters rotate across all three subjects", () => {
  const tasks = buildPlan({
    profile,
    daysLeft: 45,
    chapters: chaptersBySubject(30),
    date: "2026-01-01",
  });
  const subjects = tasks.filter((task) => task.type === "chapter").map((task) => task.subject);
  assert.equal(subjects.length, 3);
  assert.equal(new Set(subjects).size, 3);
});

test("single-chapter study days rotate ties across subjects", () => {
  const chapters = chaptersBySubject(1);
  const selectedSubjects = ["2026-01-01", "2026-01-02", "2026-01-03"].map((date) =>
    buildPlan({
      profile: { ...profile, hours: "2 hours" },
      daysLeft: 100,
      chapters,
      date,
    }).find((task) => task.type === "chapter")?.subject);
  assert.equal(new Set(selectedSubjects).size, 3);
});

test("weak chapter performance can move a chapter ahead of higher PYQ volume", () => {
  const chapters = [
    { id: "Physics:Low PYQ chapter", subject: "Physics", chapter: "Low PYQ chapter", publishedPyqCount: 1 },
    { id: "Physics:High PYQ chapter", subject: "Physics", chapter: "High PYQ chapter", publishedPyqCount: 20 },
  ];
  const tasks = buildPlan({
    profile: { ...profile, hours: "2 hours" },
    daysLeft: 100,
    chapters,
    answers: Array.from({ length: 3 }, (_, index) => ({
      d: "2026-01-01",
      s: "Physics",
      c: "Low PYQ chapter",
      q: `Question ${index}`,
      ok: false,
    })),
    date: "2026-01-01",
  });
  assert.equal(tasks.find((task) => task.type === "chapter")?.chapter, "Low PYQ chapter");
});

test("target exam expected questions change chapter priority", () => {
  const chapters = [
    {
      id: "Physics:Low Main high Advanced",
      subject: "Physics",
      chapter: "Low Main high Advanced",
      publishedPyqCount: 20,
      jeeMainExpectedQuestions: 1,
      jeeAdvancedExpectedQuestions: 8,
      eamcetExpectedQuestions: 2,
    },
    {
      id: "Physics:High Main low Advanced",
      subject: "Physics",
      chapter: "High Main low Advanced",
      publishedPyqCount: 1,
      jeeMainExpectedQuestions: 8,
      jeeAdvancedExpectedQuestions: 1,
      eamcetExpectedQuestions: 4,
    },
  ];
  const planFor = (target) => buildPlan({
    profile: { ...profile, target, hours: "2 hours" },
    daysLeft: 100,
    chapters,
    date: "2026-01-01",
  }).find((task) => task.type === "chapter")?.chapter;

  assert.equal(planFor("JEE Main"), "High Main low Advanced");
  assert.equal(planFor("JEE Advanced"), "Low Main high Advanced");
  assert.equal(planFor("EAMCET"), "High Main low Advanced");
});

test("performance older than 30 days does not control today's priority", () => {
  const chapters = [
    { id: "Physics:Low PYQ chapter", subject: "Physics", chapter: "Low PYQ chapter", publishedPyqCount: 1 },
    { id: "Physics:High PYQ chapter", subject: "Physics", chapter: "High PYQ chapter", publishedPyqCount: 20 },
  ];
  const tasks = buildPlan({
    profile: { ...profile, hours: "2 hours" },
    daysLeft: 100,
    chapters,
    answers: Array.from({ length: 3 }, (_, index) => ({
      d: "2026-01-01",
      s: "Physics",
      c: "Low PYQ chapter",
      q: `Question ${index}`,
      ok: false,
    })),
    date: "2026-03-01",
  });
  assert.equal(tasks.find((task) => task.type === "chapter")?.chapter, "High PYQ chapter");
});

test("a recently scheduled revision is not repeated on the next plan", () => {
  const chapters = chaptersBySubject(1);
  const chapter = chapters[0];
  const tasks = buildPlan({
    profile,
    daysLeft: 100,
    chapters,
    doneChapters: [chapter.id],
    answers: Array.from({ length: 3 }, (_, index) => ({
      d: "2026-01-01",
      s: chapter.subject,
      c: chapter.chapter,
      q: `Question ${index}`,
      ok: false,
    })),
    doneLog: [{ d: "2026-01-01", id: `revision:chapter:${chapter.id}` }],
    date: "2026-01-02",
  });
  assert.equal(tasks.some((task) => task.id === `revision:chapter:${chapter.id}`), false);
});

test("syllabus progress counts canonical completed chapters", () => {
  const chapters = chaptersBySubject(1);
  const result = studyPlanProgress({
    chapters,
    doneChapters: [chapters[0].id],
    profile,
    daysLeft: 60,
  });
  assert.equal(result.total, 3);
  assert.equal(result.completed, 1);
  assert.equal(result.percent, 33);
  assert.equal(result.syllabusDays, 30);
});
