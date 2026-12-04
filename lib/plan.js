import { chapterContent } from "./chapters";

export const weightLabel = (weight) => weight >= 2.5 ? "High weightage" : weight >= 1.5 ? "Medium weightage" : "Low weightage";

export const todayKey = () => new Date().toLocaleDateString("en-CA");

export const daysUntil = (date) => Math.max(0, Math.ceil((new Date(`${date}T00:00:00`) - new Date()) / 86400000));

// How the plan is prioritised depends on how much time is left before the exam.
export function planMode(daysLeft) {
  if (daysLeft <= 60) return { key: "urgent", label: "Exam is close", note: "Your plan puts the highest-weightage chapters first." };
  if (daysLeft <= 180) return { key: "balanced", label: "Building up", note: "Your plan balances high-weightage chapters across all subjects." };
  return { key: "foundation", label: "Plenty of time", note: "Your plan spreads across subjects to build strong foundations." };
}

const MODES = {
  urgent: { weightFactor: 1, spreadPenalty: 0.75 },
  balanced: { weightFactor: 1, spreadPenalty: 1.5 },
  foundation: { weightFactor: 0.5, spreadPenalty: 2.5 },
};
const FOCUS_BONUS = 1.5;
const STRENGTH_PENALTY = 0.25;
// Small nudge towards chapters that already have overview + questions; remove once all chapters have content.
const CONTENT_BONUS = 0.5;

const chapterSlots = (hours) => { const n = parseInt(hours, 10); return n >= 6 ? 4 : n >= 4 ? 3 : 2; };

export function buildPlan({ profile, daysLeft, chapters = [], doneChapters = [], keep = [] }) {
  const { weightFactor, spreadPenalty } = MODES[planMode(daysLeft).key];
  const focus = profile.focus || [];
  const strengths = profile.strengths || [];
  const resolveChapter = (key) => chapters.find((chapter) =>
    chapter.id === key || (chapter.aliases || []).some((alias) => `${chapter.subject}:${alias}` === key));
  const normalizedDone = new Set(doneChapters.map((key) => resolveChapter(key)?.id).filter(Boolean));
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
      weight: chapter.weight || 1.5,
      title: `Revise ${chapter.chapter}`,
    };
  }).filter(Boolean);
  const keptIds = normalizedKeep.map((task) => task.chapterId);
  let pool = chapters.filter((chapter) => !normalizedDone.has(chapter.id) && !keptIds.includes(chapter.id));
  if (!pool.length) pool = chapters.filter((chapter) => !keptIds.includes(chapter.id));
  const picked = [];
  const slots = Math.max(0, chapterSlots(profile.hours) - normalizedKeep.length);
  while (picked.length < slots && pool.length) {
    const score = (chapter) => (chapter.weight || 1.5) * weightFactor
      + (focus.includes(chapter.subject) ? FOCUS_BONUS : 0)
      - (strengths.includes(chapter.subject) ? STRENGTH_PENALTY : 0)
      + (chapterContent[chapter.id] ? CONTENT_BONUS : 0)
      - spreadPenalty * (picked.filter((item) => item.subject === chapter.subject).length
        + normalizedKeep.filter((item) => item.subject === chapter.subject).length);
    const best = pool.reduce((a, b) => (score(b) > score(a) ? b : a));
    picked.push(best);
    pool = pool.filter((chapter) => chapter.id !== best.id);
  }
  const toTask = (chapter) => ({
    id: `study:${chapter.id}`,
    type: "chapter",
    chapterId: chapter.id,
    subject: chapter.subject,
    category: chapter.category,
    chapter: chapter.chapter,
    weight: chapter.weight || 1.5,
    file: chapter.file,
    minutes: 40,
    title: `Revise ${chapter.chapter}`,
  });
  return [
    ...normalizedKeep,
    ...picked.map(toTask),
    { id: "mistakes", type: "mistakes", title: "Review a question you got wrong", minutes: 20 },
    { id: "block", type: "routine", title: "Plan one focused study block", minutes: 15 },
  ];
}
