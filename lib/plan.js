export const FINAL_REVISION_DAYS = 30;
const SUBJECTS = ["Physics", "Chemistry", "Mathematics"];
const DAY_MS = 86400000;

export const weightLabel = (weight) => weight >= 2.5 ? "High weightage" : weight >= 1.5 ? "Medium weightage" : "Low weightage";

export const todayKey = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

export function daysUntil(date, now = new Date()) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return 0;
  const [year, month, day] = date.split("-").map(Number);
  const target = Date.UTC(year, month - 1, day);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.ceil((target - today) / DAY_MS));
}

export function planMode(daysLeft) {
  if (daysLeft <= FINAL_REVISION_DAYS) {
    return { key: "final", label: "Final revision phase", note: "The plan emphasizes revision, PYQs, timed mocks, and your weaker chapters." };
  }
  if (daysLeft <= 60) {
    return { key: "sprint", label: "Focused catch-up", note: "The short runway prioritizes high-yield chapters and more question practice." };
  }
  return { key: "foundation", label: "Syllabus coverage", note: "The plan balances concept study, practice, and spaced revision across all subjects." };
}

function availableHours(value) {
  const parsed = Number.parseInt(String(value || "").match(/\d+/)?.[0] || "2", 10);
  return Number.isFinite(parsed) ? Math.max(1, parsed) : 2;
}

export function dailyTaskLimit(hours, phase) {
  const studyHours = availableHours(hours);
  if (phase === "foundation") return studyHours >= 4 ? 5 : 3;
  return studyHours >= 6 ? 10 : studyHours >= 4 ? 8 : 5;
}

function chapterResolver(chapters) {
  const byKey = new Map();
  for (const chapter of chapters) {
    byKey.set(chapter.id, chapter);
    for (const alias of chapter.aliases || []) byKey.set(`${chapter.subject}:${alias}`, chapter);
  }
  return (key) => byKey.get(key);
}

function pyqWeight(chapter, chapters) {
  const count = Number(chapter.publishedPyqCount) || 0;
  const counts = chapters.map((item) => Number(item.publishedPyqCount) || 0).filter((value) => value > 0);
  if (!count || !counts.length) return 1.5;
  const rank = counts.filter((value) => value <= count).length / counts.length;
  return Math.min(3, 1.5 + rank * 1.5);
}

function expectedQuestionsField(exam) {
  const normalized = String(exam || "").trim().toLowerCase();
  if (normalized.includes("advanced")) return "jeeAdvancedExpectedQuestions";
  if (normalized.includes("eamcet") || normalized.includes("eapcet")) return "eamcetExpectedQuestions";
  if (normalized.includes("main")) return "jeeMainExpectedQuestions";
  return null;
}

function expectedQuestionCount(chapter, exam) {
  const field = expectedQuestionsField(exam);
  const value = field ? chapter[field] : null;
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function chapterWeight(chapter, chapters, exam) {
  const expected = expectedQuestionCount(chapter, exam);
  if (expected === null) return pyqWeight(chapter, chapters);
  const peerCounts = chapters.map((item) => expectedQuestionCount(item, exam))
    .filter((value) => value !== null);
  const maximum = Math.max(...peerCounts);
  return maximum > 0 ? 1 + (expected / maximum) * 2 : 1;
}

function answerPerformance(answers, resolveChapter, date) {
  const metrics = new Map();
  for (const answer of answers) {
    if (typeof answer.d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(answer.d)) continue;
    const age = dayNumber(date) - dayNumber(answer.d);
    if (!Number.isFinite(age) || age < 0 || age >= 30) continue;
    const chapter = resolveChapter(`${answer.s}:${answer.c}`);
    if (!chapter) continue;
    const row = metrics.get(chapter.id) || { correct: 0, total: 0 };
    row.total += 1;
    if (answer.ok) row.correct += 1;
    metrics.set(chapter.id, row);
  }
  return metrics;
}

function priorityScore(chapter, chapters, performance, profile, selectedBySubject) {
  const result = performance.get(chapter.id);
  let score = chapterWeight(chapter, chapters, profile.target);
  if ((profile.focus || []).includes(chapter.subject)) score += 0.35;
  if ((profile.strengths || []).includes(chapter.subject)) score -= 0.2;
  if (result?.total >= 3) {
    const accuracy = result.correct / result.total;
    if (accuracy < 0.5) score += 1.5;
    else if (accuracy < 0.65) score += 0.8;
    else if (accuracy >= 0.85 && result.total >= 5) score -= 0.75;
  }
  score -= (selectedBySubject.get(chapter.subject) || 0) * 0.5;
  return score;
}

function chapterRecommendation(chapter, chapters, performance, remainingDays, syllabusDays, targetExam) {
  const result = performance.get(chapter.id);
  if (result?.total >= 3 && result.correct / result.total < 0.65) {
    return `Your accuracy is ${Math.round((result.correct / result.total) * 100)}% across ${result.total} logged questions, so this chapter needs focused work.`;
  }
  const expected = chapterWeight(chapter, chapters, targetExam);
  const expectedCount = expectedQuestionCount(chapter, targetExam);
  if (expectedCount !== null) {
    return `Available ${targetExam} papers average about ${expectedCount.toFixed(2)} questions from this chapter; ${remainingDays} days remain.`;
  }
  const pyqCount = Number(chapter.publishedPyqCount) || 0;
  if (pyqCount > 0 && expected >= 2.5) {
    return `High yield in your published PYQ bank (${pyqCount} questions). ${remainingDays} days remain; syllabus coverage is targeted within ${syllabusDays} days.`;
  }
  return `${remainingDays} days remain. This uncompleted chapter is scheduled toward the syllabus target, leaving the final ${FINAL_REVISION_DAYS} days for revision.`;
}

function dayNumber(date) {
  const [year, month, day] = date.split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);
}

export function studyPlanProgress({ chapters, doneChapters, profile, daysLeft }) {
  const resolveChapter = chapterResolver(chapters);
  const completed = new Set(doneChapters.map((key) => resolveChapter(key)?.id).filter(Boolean));
  const remaining = Math.max(0, chapters.length - completed.size);
  const syllabusDays = Math.max(0, daysLeft - FINAL_REVISION_DAYS);
  const hours = availableHours(profile.hours);
  const chapterCapacityPerDay = hours >= 6 ? 3 : hours >= 4 ? 2 : 1;
  const requiredPerDay = remaining ? Math.ceil(remaining / Math.max(1, syllabusDays)) : 0;
  return {
    completed: completed.size,
    total: chapters.length,
    remaining,
    percent: chapters.length ? Math.round((completed.size / chapters.length) * 100) : 0,
    syllabusDays,
    requiredPerDay,
    chapterCapacityPerDay,
    canFinishBeforeRevision: remaining === 0 || (syllabusDays > 0 && requiredPerDay <= chapterCapacityPerDay),
  };
}

export function buildPlan({
  profile,
  daysLeft,
  chapters = [],
  doneChapters = [],
  answers = [],
  doneLog = [],
  missedTasks = [],
  keep = [],
  date = todayKey(),
}) {
  const phase = planMode(daysLeft).key;
  const hours = availableHours(profile.hours);
  const taskLimit = dailyTaskLimit(hours, phase);
  const timeBudget = hours * 60;
  const syllabusDays = Math.max(1, daysLeft - FINAL_REVISION_DAYS);
  const resolveChapter = chapterResolver(chapters);
  const completedChapterIds = new Set(doneChapters.map((key) => resolveChapter(key)?.id).filter(Boolean));
  const performance = answerPerformance(answers, resolveChapter, date);
  const recentTaskIds = new Set(doneLog.filter((entry) => {
    const age = dayNumber(date) - dayNumber(entry.d);
    return age >= 0 && age < 7;
  }).map((entry) => entry.id));
  const normalizedKeep = keep.map((task) => {
    if (task.type !== "chapter") return task;
    const chapter = resolveChapter(task.chapterId || String(task.id).replace(/^study:/, ""));
    if (!chapter) return null;
    return {
      ...task,
      id: `study:${chapter.id}`,
      chapterId: chapter.id,
      subject: chapter.subject,
      category: chapter.category,
      chapter: chapter.chapter,
      file: chapter.file,
      weight: chapter.weight || chapterWeight(chapter, chapters, profile.target),
    };
  }).filter(Boolean);

  const tasks = [];
  const usedIds = new Set();
  let usedMinutes = 0;
  const addTask = (task, { allowOverBudget = false } = {}) => {
    if (!task || usedIds.has(task.id) || tasks.length >= taskLimit) return false;
    const minutes = Math.max(0, Number(task.minutes) || 0);
    if (!allowOverBudget && usedMinutes + minutes > timeBudget) return false;
    usedIds.add(task.id);
    usedMinutes += minutes;
    tasks.push(task);
    return true;
  };

  for (const task of normalizedKeep) addTask(task);

  const carryover = missedTasks.find((task) => task && !usedIds.has(task.id) && !task.id.startsWith("daily:") && !task.id.startsWith("mock:"));
  if (carryover) addTask({
    ...carryover,
    recommendation: `Carried forward from yesterday so it is not lost. Keep today's workload within your available time.`,
  });

  const pending = chapters.filter((chapter) => !completedChapterIds.has(chapter.id)
    && !normalizedKeep.some((task) => task.chapterId === chapter.id));
  const requiredChapterPace = Math.ceil(pending.length / syllabusDays);
  const maxNewChapters = phase === "final" ? (pending.length ? 1 : 0) : Math.min(
    hours >= 6 ? 3 : hours >= 4 ? 2 : 1,
    requiredChapterPace,
  );
  const selectedBySubject = new Map();
  const selectedChapters = [];
  const candidates = [...pending];
  const subjectRotation = [...SUBJECTS.slice(dayNumber(date) % SUBJECTS.length), ...SUBJECTS.slice(0, dayNumber(date) % SUBJECTS.length)];
  const subjectRotationRank = new Map(subjectRotation.map((subject, index) => [subject, index]));
  while (selectedChapters.length < maxNewChapters && candidates.length) {
    const eligible = candidates.filter((candidate) => !(selectedBySubject.get(candidate.subject) >= 1));
    if (!eligible.length) break;
    const next = eligible.reduce((best, candidate) => {
      if (!best) return candidate;
      const candidateScore = priorityScore(candidate, chapters, performance, profile, selectedBySubject);
      const bestScore = priorityScore(best, chapters, performance, profile, selectedBySubject);
      return candidateScore > bestScore || (candidateScore === bestScore
        && subjectRotationRank.get(candidate.subject) < subjectRotationRank.get(best.subject)) ? candidate : best;
    }, null);
    selectedChapters.push(next);
    selectedBySubject.set(next.subject, (selectedBySubject.get(next.subject) || 0) + 1);
    candidates.splice(candidates.indexOf(next), 1);
  }

  const remainingDays = Math.max(0, daysLeft);
  for (const chapter of selectedChapters) {
    const catchUp = phase === "final";
    addTask({
      id: `study:${chapter.id}`,
      type: "chapter",
      chapterId: chapter.id,
      subject: chapter.subject,
      category: chapter.category,
      chapter: chapter.chapter,
      weight: chapterWeight(chapter, chapters, profile.target),
      file: chapter.file,
      minutes: catchUp ? 30 : 40,
      title: catchUp ? `Catch up: ${chapter.chapter}` : `Learn and practice: ${chapter.chapter}`,
      recommendation: catchUp
        ? `This syllabus gap is being addressed because ${remainingDays} days remain; revisions and PYQs still have daily priority.`
        : chapterRecommendation(chapter, chapters, performance, remainingDays, Math.max(0, daysLeft - FINAL_REVISION_DAYS), profile.target),
    });
  }

  const recentAnswers = answers.filter((answer) => dayNumber(date) - dayNumber(answer.d) >= 0
    && dayNumber(date) - dayNumber(answer.d) < 14);
  const subjectAttempts = new Map(SUBJECTS.map((subject) => [
    subject,
    recentAnswers.filter((answer) => answer.s === subject).length,
  ]));
  const publishedBySubject = SUBJECTS.map((subject) => ({
    subject,
    count: chapters.filter((chapter) => chapter.subject === subject)
      .reduce((sum, chapter) => sum + (Number(chapter.publishedPyqCount) || 0), 0),
  }));
  const activeSubjects = publishedBySubject.filter((entry) => entry.count > 0);
  const cycleStart = dayNumber(date) % SUBJECTS.length;
  const rotatedSubjects = [...SUBJECTS.slice(cycleStart), ...SUBJECTS.slice(0, cycleStart)];
  const pyqSubject = activeSubjects
    .sort((a, b) => (subjectAttempts.get(a.subject) || 0) - (subjectAttempts.get(b.subject) || 0)
      || rotatedSubjects.indexOf(a.subject) - rotatedSubjects.indexOf(b.subject))[0];

  if (phase === "final") {
    const mockDay = daysLeft % 7 === 0;
    if (mockDay) addTask({
      id: `mock:timed:${date}`,
      type: "routine",
      title: "Take a timed mock test",
      minutes: 30,
      recommendation: "A weekly timed paper builds speed and exam discipline; analyze the result before the next mock.",
    });
  }

  if (!usedIds.has(`daily:practice:${date}`)) addTask({
    id: `daily:practice:${date}`,
    type: "routine",
    title: "Complete Daily Practice across all three subjects",
    minutes: 25,
    recommendation: "A short mixed set keeps Physics, Chemistry, and Mathematics active every day.",
  });

  const weakChapters = chapters.filter((chapter) => {
    const result = performance.get(chapter.id);
    return result?.total >= 3 && result.correct / result.total < 0.7;
  }).sort((a, b) => (performance.get(a.id).correct / performance.get(a.id).total)
    - (performance.get(b.id).correct / performance.get(b.id).total));
  const revisionCandidates = weakChapters.length
    ? weakChapters
    : chapters.filter((chapter) => completedChapterIds.has(chapter.id))
      .sort((a, b) => chapterWeight(b, chapters, profile.target) - chapterWeight(a, chapters, profile.target));
  const revisionChapter = revisionCandidates.find((chapter) =>
    !selectedChapters.some((item) => item.id === chapter.id)
    && !recentTaskIds.has(`revision:chapter:${chapter.id}`));
  if (revisionChapter) addTask({
    id: `revision:chapter:${revisionChapter.id}`,
    type: "routine",
    chapterId: revisionChapter.id,
    subject: revisionChapter.subject,
    category: revisionChapter.category,
    chapter: revisionChapter.chapter,
    weight: chapterWeight(revisionChapter, chapters, profile.target),
    file: revisionChapter.file,
    minutes: 20,
    title: `Revise ${revisionChapter.chapter}`,
    recommendation: weakChapters.length
      ? `Your recent accuracy is ${Math.round((performance.get(revisionChapter.id).correct / performance.get(revisionChapter.id).total) * 100)}%; revisit this chapter and reinforce recall.`
      : "Spaced revision of a completed chapter helps keep important concepts available.",
  });

  const practiceCandidates = [...chapters].filter((chapter) =>
    (Number(chapter.publishedPyqCount) || 0) + (Number(chapter.publishedDailyCount) || 0) > 0)
    .sort((a, b) => priorityScore(b, chapters, performance, profile, selectedBySubject)
      - priorityScore(a, chapters, performance, profile, selectedBySubject));
  const practiceChapter = practiceCandidates.find((chapter) =>
    !recentTaskIds.has(`practice:chapter:${chapter.id}`)
    && !usedIds.has(`practice:chapter:${chapter.id}`));
  if (practiceChapter) addTask({
    id: `practice:chapter:${practiceChapter.id}`,
    type: "routine",
    subject: practiceChapter.subject,
    chapter: practiceChapter.chapter,
    minutes: 25,
    title: `Practice published questions: ${practiceChapter.chapter}`,
    recommendation: `${(Number(practiceChapter.publishedPyqCount) || 0) + (Number(practiceChapter.publishedDailyCount) || 0)} published questions are available for this chapter.`,
  });

  if (pyqSubject && (phase !== "foundation" || daysLeft % 3 === 0)) {
    const id = `pyq:subject:${pyqSubject.subject}`;
    if (!recentTaskIds.has(id)) addTask({
      id,
      type: "routine",
      subject: pyqSubject.subject,
      minutes: 30,
      title: `Solve ${pyqSubject.subject} PYQs`,
      recommendation: `${pyqSubject.count} published PYQs are available across this subject; the rotation keeps all subjects in the plan.`,
    });
  }

  if (phase === "final" && daysLeft % 7 === 6) {
    addTask({
      id: `mock:analysis:${date}`,
      type: "routine",
      title: "Review your latest mock and log weak areas",
      minutes: 20,
      recommendation: "Use the mock result to choose the next revision target rather than repeating the same paper.",
    });
  }

  if (phase !== "final" && daysLeft % 7 === 0) {
    addTask({
      id: `mock:timed:${date}`,
      type: "routine",
      title: "Take a timed mock test",
      minutes: 30,
      recommendation: "A weekly checkpoint measures speed and helps recalibrate your next study week.",
    });
  }

  return tasks.slice(0, taskLimit);
}
