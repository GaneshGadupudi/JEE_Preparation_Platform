"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import Link from "next/link";
import StudyTask from "@/components/StudyTask";
import ChapterOverview from "@/components/ChapterOverview";
import DailyPracticeReport from "@/components/DailyPracticeReport";
import WeeklyChallenge from "@/components/WeeklyChallenge";
import MockTests from "@/components/MockTests";
import ThemeToggle, { applyTheme } from "@/components/ThemeToggle";
import { api } from "@/lib/client-api";
import { importLegacyStorage } from "@/lib/legacy-import";
import { getContests } from "@/lib/contest";
import NotificationBell from "@/components/NotificationBell";
import { dayKey, summarize, strengthMap, predictedScore, goalGap, dailyHeatmap } from "@/lib/progress";
import { buildPlan, dailyTaskLimit, daysUntil, FINAL_REVISION_DAYS, planMode, studyPlanProgress, todayKey, weightLabel } from "@/lib/plan";
import { NOTES_BY_CHAPTER } from "@/lib/resources";
import { MARKS } from "@/lib/contest";
import { getMockTests } from "@/lib/mock";
import { evaluateDailyPractice, restoreDailyPracticeResponses } from "@/lib/daily-practice-evaluation.mjs";
import PyqQuestionCard from "@/components/PyqQuestionCard";
import QuestionRichText from "@/components/QuestionRichText";
import StudyCircle from "@/components/StudyCircle";
import AiTutor from "@/components/AiTutor";
import RequestWrittenSolutionButton from "@/components/mentor/RequestWrittenSolutionButton";
import StudentWrittenSolutions from "@/components/student/StudentWrittenSolutions";
import ResponsiveSelect from "@/components/ResponsiveSelect";
import LoadingExperience from "@/components/LoadingExperience";
import {
  BookOpen, BrainCircuit, Check, ChevronRight, CircleHelp, Clock3,
  Flame, Home, LayoutDashboard, ListChecks, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Play, 
  BookMarked, PenTool, Sparkles, Target, Trophy, UserRound, Users, X, Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

type DashboardNavItem = [id: string, label: string, icon: LucideIcon];
type StudentProfile = {
  name: string;
  email: string;
  target: string;
  date: string;
  hours: string;
  stage: string;
  exams: string[];
  strengths: string[];
  focus: string[];
  goal: string;
  goalPercentile: number | null;
};
type PyqTopic = { id: string | number; name: string };
type PyqChapter = {
  id: string | number;
  name: string;
  category?: string;
  slug: string;
  aliases?: string[];
  topics: PyqTopic[];
  publishedPyqCount?: number;
  publishedDailyCount?: number;
  jeeMainExpectedQuestions?: number;
  jeeAdvancedExpectedQuestions?: number;
  eamcetExpectedQuestions?: number;
};
type PyqSubject = { id: string | number; name: string; slug: string; chapters: PyqChapter[] };
type PyqCategory = { subject: string; category?: string; chapters: PyqChapter[] };

const navGroups: Array<{ label: string; items: DashboardNavItem[] }> = [
  { label: "Start here", items: [["overview", "Overview", Home], ["study-plan", "Study plan", ListChecks]] },
  { label: "Practice", items: [
    ["practice", "Daily practice", BrainCircuit], ["pyq", "Practice Questions", BookMarked],
    ["pyq-practice", "PYQ Practice", BookMarked],
    ["mock-tests", "Mock tests", Clock3], ["mistakes", "Mistake book", BookOpen],
  ] },
  { label: "Get support", items: [["aiTutor", "AI Tutor", Sparkles], ["mentor-solutions", "Mentor Solutions", PenTool]] },
  { label: "Community", items: [
    ["study-circle", "Study circle", Users], ["challenge", "Weekly challenge", Trophy],
    ["live-sessions", "Live sessions", CircleHelp],
  ] },
  { label: "Your progress", items: [["progress", "Progress", LayoutDashboard], ["profile", "My profile", UserRound]] },
];
const navItems = navGroups.flatMap(({ items }) => items);

const mistakeReasons = ["Calculation mistake", "Concept not clear", "Read the question incorrectly", "Guess"];
const reasonLabels = { "Calculation mistake": "Calculation mistake", "Concept not clear": "Conceptual mistake", "Read the question incorrectly": "Misread question", Guess: "Guessed answer" };
const planHash = (value) => {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  }
  return (hash >>> 0).toString(36);
};

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children"> & {
  children?: ReactNode;
  variant?: "primary" | "ghost" | "soft";
  className?: string;
};

function Button({ children, variant = "primary", className = "", ...props }: ButtonProps) {
  const style = variant === "ghost"
    ? "border border-[#dfe3ef] bg-white text-[#34405b] hover:bg-[#f3f1ff]"
    : variant === "soft"
      ? "bg-[#f0edff] text-[#5e4bc1] hover:bg-[#e5e0ff]"
      : "bg-[#7564ed] text-white shadow-[0_8px_20px_rgba(117,100,237,.2)] hover:bg-[#6655df]";
  return <button {...props} className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition ${style} ${className}`}>{children}</button>;
}

type CardProps = HTMLAttributes<HTMLElement> & { children?: ReactNode };

function Card({ children, className = "", ...props }: CardProps) {
  return <section {...props} className={`rounded-2xl border border-[#e4e8f1] bg-white p-5 ${className}`}>{children}</section>;
}

function Metric({ icon: Icon, label, value, hint, tone }: { icon: LucideIcon; label: string; value: ReactNode; hint: ReactNode; tone: string }) {
  return <div className="flex items-center gap-3 rounded-2xl border border-[#e4e8f1] bg-white p-4"><span className={`grid h-10 w-10 place-items-center rounded-xl ${tone}`}><Icon size={18} /></span><span><small className="block text-xs font-semibold text-[#7b879e]">{label}</small><strong className="block text-xl text-[#202a45]">{value}</strong><small className="text-[11px] text-[#8994aa]">{hint}</small></span></div>;
}

function DashboardApp() {
  const [view, setView] = useState("overview");
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [completed, setCompleted] = useState([]);
  const [mistakes, setMistakes] = useState([]);
  const [registered, setRegistered] = useState(false);
  const [mentorRequested, setMentorRequested] = useState(false);
  const [profile, setProfile] = useState<StudentProfile>({
    name: "",
    email: "",
    target: "",
    date: "",
    hours: "",
    stage: "",
    exams: [],
    strengths: [],
    focus: [],
    goal: "",
    goalPercentile: null,
  });
  const [profileMessage, setProfileMessage] = useState("");
  const [practiceIndex, setPracticeIndex] = useState(0);
  const [practiceCompleted, setPracticeCompleted] = useState(false);
  const [practiceReviewing, setPracticeReviewing] = useState(false);
  const [practiceSessionAnswers, setPracticeSessionAnswers] = useState({});
  const practiceTimerRef = useRef({ questionId: null, startedAt: null, elapsedByQuestion: {} });
  const [practiceAnswer, setPracticeAnswer] = useState(null);
  const [practiceResult, setPracticeResult] = useState(null);
  const [practiceSolutionImageFailed, setPracticeSolutionImageFailed] = useState(false);
  const [practiceQuestions, setPracticeQuestions] = useState([]);
  const [practiceAvailability, setPracticeAvailability] = useState([]);
  const [practiceDate, setPracticeDate] = useState("");
  const [practiceLoading, setPracticeLoading] = useState(false);
  const [practiceError, setPracticeError] = useState("");
  const [practiceSubmitting, setPracticeSubmitting] = useState(false);
  const [mistakeReason, setMistakeReason] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [planTasks, setPlanTasks] = useState([]);
  const [missedTasks, setMissedTasks] = useState([]);
  const [chapterHistory, setChapterHistory] = useState([]);
  const [scores, setScores] = useState({});
  const [activeTaskId, setActiveTaskId] = useState(null);
  const [activeOverviewTask, setActiveOverviewTask] = useState(null);
  const [activeOverviewContent, setActiveOverviewContent] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [strengthAnswers, setStrengthAnswers] = useState([]);
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const [doneLog, setDoneLog] = useState([]);
  const [timeLog, setTimeLog] = useState([]);
  const [pyqSubject, setPyqSubject] = useState("");
  const [pyqChapter, setPyqChapter] = useState("all");
  const [pyqTopic, setPyqTopic] = useState("all");
  const [pyqPage, setPyqPage] = useState(1);
  const [pyqQuestionIndex, setPyqQuestionIndex] = useState(0);
  const [pyqTaxonomy, setPyqTaxonomy] = useState<PyqSubject[]>([]);
  const [pyqData, setPyqData] = useState({ questions: [], total: 0, loading: false, error: "" });
  const allChapters = useMemo(() => pyqTaxonomy.flatMap((subject) => subject.chapters.map((chapter) => ({
    id: `${subject.name}:${chapter.name}`,
    subject: subject.name,
    subjectId: subject.id,
    taxonomyId: chapter.id,
    category: chapter.category,
    chapter: chapter.name,
    aliases: chapter.aliases,
    publishedPyqCount: chapter.publishedPyqCount || 0,
    publishedDailyCount: chapter.publishedDailyCount || 0,
    jeeMainExpectedQuestions: chapter.jeeMainExpectedQuestions,
    jeeAdvancedExpectedQuestions: chapter.jeeAdvancedExpectedQuestions,
    eamcetExpectedQuestions: chapter.eamcetExpectedQuestions,
    file: NOTES_BY_CHAPTER[`${subject.slug}:${chapter.slug}`],
  }))), [pyqTaxonomy]);
  useEffect(() => {
    let active = true;
    const loadTaxonomy = async () => {
      try {
        const response = await fetch("/api/pyq/taxonomy", { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load chapter data.");
        if (active) setPyqTaxonomy(data.subjects || []);
      } catch (error) {
        console.error("PYQ taxonomy refresh failed:", error);
      }
    };
    loadTaxonomy();
    window.addEventListener("focus", loadTaxonomy);
    return () => {
      active = false;
      window.removeEventListener("focus", loadTaxonomy);
    };
  }, []);
  useEffect(() => {
    if (view !== "pyq" && view !== "pyq-practice") return;
    if (!pyqSubject) {
      setPyqData({ questions: [], total: 0, loading: false, error: "" });
      return;
    }
    let active = true;
    const params = new URLSearchParams();
    if (pyqSubject !== "all") params.set("subject", pyqSubject);
    if (pyqChapter !== "all") params.set("chapter", pyqChapter);
    if (pyqTopic !== "all") params.set("topic", pyqTopic);
    params.set("page", String(pyqPage));
    setPyqData((current) => ({ ...current, loading: true, error: "" }));
    const questionsUrl = view === "pyq-practice" ? "/api/pyq/questions" : "/api/practice/questions";
    fetch(`${questionsUrl}?${params}`).then((r) => r.json().then((d) => ({ ok: r.ok, d }))).then(({ ok, d }) => {
      if (active) setPyqData(ok ? { questions: d.questions, total: d.total, loading: false, error: "" } : { questions: [], total: 0, loading: false, error: d.error || "Unable to load questions." });
    }).catch(() => { if (active) setPyqData({ questions: [], total: 0, loading: false, error: "Unable to load questions." }); });
    return () => { active = false; };
  }, [view, pyqSubject, pyqChapter, pyqTopic, pyqPage]);
  useEffect(() => {
    if (view !== "practice" || !loaded) return;
    let active = true;
    setPracticeCompleted(false);
    setPracticeReviewing(false);
    setPracticeSessionAnswers({});
    practiceTimerRef.current = { questionId: null, startedAt: null, elapsedByQuestion: {} };
    setPracticeLoading(true);
    setPracticeError("");
    fetch("/api/daily-practice/questions")
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load daily practice.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        setPracticeQuestions(result.questions || []);
        setPracticeAvailability(result.availability || []);
        setPracticeDate(result.practiceDate || "");
        const restored = restoreDailyPracticeResponses({
          questions: result.questions || [],
          answers: answersRef.current,
          practiceDate: result.practiceDate || "",
        });
        setPracticeSessionAnswers(restored.responses);
        setPracticeCompleted(restored.complete);
        setPracticeIndex(0);
        setPracticeAnswer(null);
        setPracticeResult(null);
      })
      .catch((error) => {
        if (active) setPracticeError(error.message || "Unable to load daily practice.");
      })
      .finally(() => { if (active) setPracticeLoading(false); });
    return () => { active = false; };
  }, [view, loaded]);

  const contestKey = useMemo(() => getContests(new Date()).upcoming.id, []);
  const [serverPlan, setServerPlan] = useState(null);
  const [histories, setHistories] = useState({ contest: [], mock: [] });
  const [activeTests, setActiveTests] = useState({ contest: null, mock: null });
  const [notificationReads, setNotificationReads] = useState({});
  const [groupInvites, setGroupInvites] = useState([]);
  const [mentorInfo, setMentorInfo] = useState(null);
  const [writtenSolutions, setWrittenSolutions] = useState([]);
  const [weeklySummaryStatus, setWeeklySummaryStatus] = useState(null);

  useEffect(() => {
    let active = true;
    async function loadDashboard() {
      try {
        const authResponse = await fetch("/api/auth/session");
        const authData = await authResponse.json();
        if (!active) return;
        const user = authData.user;
        const preferencesResponse = await fetch("/api/preferences");
        const preferencesData = preferencesResponse.ok ? await preferencesResponse.json() : {};
        const saved = preferencesData.preferences || {};
        setProfile({
          name: user?.name || "",
          email: user?.email || "",
          target: saved.target || "",
          date: saved.date || "",
          hours: saved.hours || "",
          stage: saved.stage || "",
          exams: Array.isArray(saved.exams) ? saved.exams : [],
          strengths: Array.isArray(saved.strengths) ? saved.strengths : [],
          focus: Array.isArray(saved.focus) ? saved.focus : [],
          goal: saved.goal || "",
          goalPercentile: saved.goalPercentile ?? null,
        });
        if (user) {
          await importLegacyStorage(contestKey); // one-time move of anything an older version kept in this browser
          const stateResponse = await fetch(`/api/me/state?today=${todayKey()}&contest=${contestKey}`);
          if (stateResponse.ok && active) {
            const state = await stateResponse.json();
            setCompleted(state.completed);
            setMistakes(state.mistakes);
            setRegistered(state.registered);
            setChapterHistory(state.chapterHistory);
            setMissedTasks(state.missedTasks || []);
            setScores(state.scores);
            setAnswers(state.answers);
            setStrengthAnswers(state.strengthAnswers || state.answers);
            setDoneLog(state.doneLog);
            setTimeLog(state.timeLog);
            setServerPlan(state.plan);
            setHistories(state.histories);
            setActiveTests(state.active);
            setNotificationReads(state.notificationReads);
            setMentorInfo(state.mentor);
            setMentorRequested(!!state.mentor && state.mentor.status !== "Closed");
            fetch("/api/me/written-solutions").then((r) => (r.ok ? r.json() : null)).then((d) => {
              if (active && d?.requests) setWrittenSolutions(d.requests);
            }).catch(() => {});
            const shown = document.documentElement.dataset.theme;
            if (state.theme && state.theme !== shown) applyTheme(state.theme);
            else if (!state.theme && shown === "dark") api("PUT", "/api/me/settings", { theme: "dark" }); // first time on accounts: keep the student's current choice
          }
        }
      } catch { /* the dashboard still opens, with empty data, if loading fails */ }
      if (active) setLoaded(true);
    }
    loadDashboard();
    return () => { active = false; };
  }, []);

  // Group invitations arrive from other students, so check for new ones every minute and whenever the tab is shown again.
  useEffect(() => {
    let active = true;
    const check = () => fetch("/api/me/circle?invites=1").then((r) => (r.ok ? r.json() : null)).then((data) => { if (active && data?.invites) setGroupInvites(data.invites); }).catch(() => {});
    check();
    const timer = setInterval(check, 60000);
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { active = false; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, []);

  const go = (next) => { setView(next); setMenuOpen(false); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const openPlanTask = (task) => {
    if (task.topicId) {
      const chapter = allChapters.find((item) => item.id === task.chapterId);
      if (!chapter) return;
      setPyqSubject(String(chapter.subjectId));
      setPyqChapter(String(chapter.taxonomyId));
      setPyqTopic(String(task.topicId));
      setPyqPage(1);
      setPyqQuestionIndex(0);
      go(task.id.startsWith("pyq:") ? "pyq-practice" : "pyq");
      return;
    }
    if (task.type === "chapter" || task.id.startsWith("revision:chapter:")) {
      setActiveTaskId(task.id);
      return;
    }
    if (task.id.startsWith("daily:")) { go("practice"); return; }
    if (task.id.startsWith("mock:")) { go("mock-tests"); return; }
    if (task.id.startsWith("mistakes:")) { go("mistakes"); return; }
    const practicePrefix = task.id.startsWith("practice:chapter:") ? "practice:chapter:" : null;
    const pyqPrefix = task.id.startsWith("pyq:chapter:") ? "pyq:chapter:" : null;
    if (practicePrefix || pyqPrefix) {
      const chapterKey = task.id.slice((practicePrefix || pyqPrefix).length);
      const chapter = allChapters.find((item) => item.id === chapterKey);
      if (!chapter) return;
      setPyqSubject(String(chapter.subjectId));
      setPyqChapter(String(chapter.taxonomyId));
      setPyqTopic("all");
      setPyqPage(1);
      setPyqQuestionIndex(0);
      go(pyqPrefix ? "pyq-practice" : "pyq");
      return;
    }
    if (task.id.startsWith("pyq:subject:")) {
      const subject = pyqTaxonomy.find((item) => item.name === task.id.slice("pyq:subject:".length));
      if (!subject) return;
      setPyqSubject(String(subject.id));
      setPyqChapter("all");
      setPyqTopic("all");
      setPyqPage(1);
      setPyqQuestionIndex(0);
      go("pyq-practice");
    }
  };
  const startPlanTask = (task) => {
    const practicePrefix = task.id.startsWith("practice:chapter:") ? "practice:chapter:" : null;
    const pyqPrefix = task.id.startsWith("pyq:chapter:") ? "pyq:chapter:" : null;
    const chapterKey = practicePrefix || pyqPrefix
      ? task.id.slice((practicePrefix || pyqPrefix).length)
      : task.chapterId;
    const needsOverview = task.type === "chapter"
      || task.id.startsWith("revision:chapter:")
      || Boolean(practicePrefix || pyqPrefix || task.topicId);
    if (!needsOverview) {
      openPlanTask(task);
      return;
    }

    const chapter = allChapters.find((item) => item.id === chapterKey);
    setActiveOverviewContent(null);
    setActiveOverviewTask({
      task,
      chapterId: chapter?.taxonomyId || task.taxonomyId || null,
      topicId: task.topicId || null,
    });
  };
  useEffect(() => {
    if (!activeOverviewTask || activeOverviewTask.chapterId) return;
    const { task } = activeOverviewTask;
    const chapterKey = task.id.startsWith("practice:chapter:")
      ? task.id.slice("practice:chapter:".length)
      : task.id.startsWith("pyq:chapter:")
        ? task.id.slice("pyq:chapter:".length)
        : task.chapterId;
    const chapter = allChapters.find((item) => item.id === chapterKey);
    if (chapter) {
      setActiveOverviewTask((current) => current?.task.id === task.id
        ? { ...current, chapterId: chapter.taxonomyId }
        : current);
    }
  }, [activeOverviewTask, allChapters]);
  const logOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/";
  };
  const markDone = (id) => { const today = dayKey(); if (!doneLog.some((entry) => entry.d === today && entry.id === id)) setDoneLog([...doneLog, { d: today, id, m: planTasks.find((task) => task.id === id)?.minutes || 0 }]); };
  const toggleTask = (id) => {
    const finishing = !completed.includes(id);
    setCompleted(finishing ? [...completed, id] : completed.filter((item) => item !== id));
    api("PATCH", "/api/me/plan", { date: todayKey(), taskKey: id, completed: finishing });
    if (finishing) markDone(id); else setDoneLog(doneLog.filter((entry) => !(entry.d === dayKey() && entry.id === id)));
  };
  const logAnswers = (list) => {
    setAnswers((current) => [...current, ...list]);
    setStrengthAnswers((current) => [...current, ...list]);
    api("POST", "/api/me/practice", { answers: list });
  };
  const logStrengthAttempt = (answer) => setStrengthAnswers((current) => [...current, answer]);
  const logTest = ({ questions: paper, answers: given, timeTaken, source }) => {
    logAnswers(paper.flatMap((question, index) => {
      const answer = given[index];
      return answer === null || answer === undefined
        ? []
        : [{ d: dayKey(), src: source, s: question.subject, c: question.chapter, q: question.text, ok: answer === question.answer }];
    }));
    setTimeLog([...timeLog, { d: dayKey(), m: Math.max(1, Math.round(timeTaken / 60000)) }]); // the server works out the same figure from the submitted attempt
  };
  const setMistakeReasonFor = (text, reason) => { setMistakes(mistakes.map((item) => item.text === text ? { ...item, reason } : item)); api("PATCH", "/api/me/mistakes", { text, reason }); };
  const toggleRevisited = (text) => { const revisited = !mistakes.find((item) => item.text === text)?.revisited; setMistakes(mistakes.map((item) => item.text === text ? { ...item, revisited } : item)); api("PATCH", "/api/me/mistakes", { text, revisited }); };
  const removeMistake = (text) => { setMistakes(mistakes.filter((item) => item.text !== text)); api("DELETE", `/api/me/mistakes?text=${encodeURIComponent(text)}`); };
  const addMistakes = (list) => { const fresh = list.filter((question) => !mistakes.some((item) => item.text === question.text)); if (fresh.length) { setMistakes([...mistakes, ...fresh]); api("POST", "/api/me/mistakes", { items: fresh }); } };
  const addMistake = (question) => addMistakes([question]);
  const markNotificationsRead = (reads) => { setNotificationReads((current) => ({ ...current, ...Object.fromEntries(reads.map(({ id, readAt }) => [id, { readAt }])) })); api("PUT", "/api/me/notifications", { reads }); };
  const sendWeeklySummary = async () => {
    if (!profile.email) { setWeeklySummaryStatus("error"); return; }
    setWeeklySummaryStatus("sending");
    const response = await fetch("/api/me/weekly-summary", { method: "POST" });
    setWeeklySummaryStatus(response.ok ? "sent" : "error");
  };
  const requestMentor = async () => {
    setMentorRequested(true);
    const response = await api("POST", "/api/me/mentor-requests", { context: currentQuestion?.text });
    if (response?.ok) setMentorInfo(await response.json());
  };
  const finishTask = (task, result) => {
    if (!completed.includes(task.id)) setCompleted([...completed, task.id]);
    markDone(task.id);
    if (task.chapterId && !chapterHistory.includes(task.chapterId)) setChapterHistory([...chapterHistory, task.chapterId]);
    setScores({ ...scores, [task.id]: result });
    api("PATCH", "/api/me/plan", { date: todayKey(), taskKey: task.id, completed: true, score: result, chapterKey: task.chapterId });
    setActiveTaskId(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const questions = practiceQuestions;
  const currentQuestion = questions[practiceIndex] || null;
  const practiceReport = useMemo(
    () => evaluateDailyPractice({ questions, responses: practiceSessionAnswers, previousAnswers: answers, practiceDate }),
    [questions, practiceSessionAnswers, answers, practiceDate],
  );
  useEffect(() => {
    if (view !== "practice" || practiceLoading || practiceCompleted || !currentQuestion) return undefined;
    const timer = practiceTimerRef.current;
    const questionId = String(currentQuestion.id);
    timer.questionId = questionId;
    if (document.visibilityState === "visible" && timer.startedAt === null) timer.startedAt = Date.now();
    const pauseTimer = () => {
      if (timer.questionId !== questionId || timer.startedAt === null) return;
      timer.elapsedByQuestion[questionId] = (timer.elapsedByQuestion[questionId] || 0) + Math.max(0, Date.now() - timer.startedAt);
      timer.startedAt = null;
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") pauseTimer();
      else if (timer.questionId === questionId && timer.startedAt === null) timer.startedAt = Date.now();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      pauseTimer();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [view, practiceLoading, practiceCompleted, currentQuestion?.id]);
  const viewLabel = navItems.find(([id]) => id === view)?.[1] || "Dashboard";
  const examDate = profile.date ? new Date(`${profile.date}T00:00:00`) : null;
  const hasExamDate = Boolean(examDate && Number.isFinite(examDate.getTime()));
  const daysLeft = hasExamDate ? daysUntil(profile.date) : null;
  const examDays = daysLeft ?? "—";
  const examDateLabel = hasExamDate ? examDate.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "not set";
  const hasStudyPreferences = Boolean(profile.target && hasExamDate && profile.hours && profile.stage && profile.exams.length);
  const performanceSignature = answers.reduce((summary, answer) => {
    const key = `${answer.s}:${answer.c}`;
    const current = summary.get(key) || { correct: 0, total: 0 };
    current.total += 1;
    if (answer.ok) current.correct += 1;
    summary.set(key, current);
    return summary;
  }, new Map());
  const performanceKey = [...performanceSignature.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([chapter, result]) => `${chapter}:${result.correct}/${result.total}`)
    .join(",");
  const weightageKey = allChapters
    .map((chapter) => `${chapter.id}:${chapter.jeeMainExpectedQuestions ?? ""}/${chapter.jeeAdvancedExpectedQuestions ?? ""}/${chapter.eamcetExpectedQuestions ?? ""}`)
    .sort()
    .join(",");
  const planSignatureInput = [
    todayKey(), profile.target, profile.date, profile.hours, profile.stage, profile.exams.join(),
    profile.focus.join(), profile.strengths.join(), [...chapterHistory].sort().join(),
    performanceKey, weightageKey,
    doneLog.slice(-100).map((entry) => `${entry.d}:${entry.id}`).join(","),
    missedTasks.map((task) => task.id).join(","),
    "adaptive-study-plan-v3",
  ].join("|");
  const planSignature = planHash(planSignatureInput);
  // Build today's plan once per day (or when the exam date / hours / subject preferences change), then keep it stable.
  useEffect(() => {
    if (!loaded) return;
    if (!hasStudyPreferences) {
      setPlanTasks([]);
      setActiveTaskId(null);
      return;
    }
    if (!allChapters.length) return;
    const today = todayKey();
    const saved = serverPlan;
    if (saved && saved.date === today && saved.signature === planSignature) { setPlanTasks(saved.tasks); return; }
    const sameDay = saved && saved.date === today;
    const keep = sameDay ? saved.tasks.filter((task) => completed.includes(task.id)) : [];
    const tasks = buildPlan({
      profile,
      daysLeft: daysUntil(profile.date),
      chapters: allChapters,
      doneChapters: chapterHistory,
      answers,
      doneLog,
      missedTasks,
      keep,
    });
    const plan = { date: today, signature: planSignature, tasks };
    api("PUT", "/api/me/plan", plan); // tasks that stay in the plan keep their completion on the server
    setServerPlan(plan);
    setPlanTasks(tasks);
  }, [loaded, planSignature, hasStudyPreferences, allChapters]);
  const planDone = planTasks.filter((task) => completed.includes(task.id)).length;
  const planTotal = planTasks.length || 1;
  const mode = daysLeft === null ? null : planMode(daysLeft);
  const stats = summarize({ answers, done: doneLog, timeLog, mockHistory: histories.mock, hoursPerDay: profile.hours, dailySetSize: questions.length, curriculumChapters: allChapters });

  const mockPapers = getMockTests();
  const maxScore = mockPapers[0]?.questions.length * MARKS.correct || 60;
  const strength = strengthMap({ answers: strengthAnswers, chapters: allChapters }) as {
    subjects: Array<{ subject: string; correct: number; total: number }>;
    chapters: Array<{ subject: string; category?: string; chapter: string; id: string; correct: number; total: number; accuracy: number | null; strength: string }>;
  };
  const syllabus = daysLeft === null ? null : studyPlanProgress({
    chapters: allChapters,
    doneChapters: chapterHistory,
    profile,
    daysLeft,
  });
  const prediction = predictedScore({ mocks: histories.mock, maxScore });
  const goal = goalGap({ targetPercentile: profile.goalPercentile, recentAvgPct: prediction.available ? (prediction.avg / maxScore) * 100 : null, maxScore });
  const heatmap = dailyHeatmap({ answers, done: doneLog, timeLog });
  const weekHours = (stats.weekMinutes / 60).toFixed(1);

  // ---------------- Month-by-month consistency calendar (for profile section) ----------------
  const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  // Build month groups for the last 12 months
  const endDate = new Date();
  const startDate = new Date(endDate.getFullYear(), endDate.getMonth() - 11, 1);

  const monthGroups = [];
  let cursor = new Date(startDate);
  while (cursor <= endDate) {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
    const totalCells = startOffset + lastDay.getDate();

    // Map heatmap cells by date string for quick lookup
    const dayMap = {};
    for (const cell of heatmap) {
      dayMap[cell.date] = cell;
    }

    const weeks = [];
    for (let weekStart = 0; weekStart < totalCells; weekStart += 7) {
      const weekDays = [];
      for (let i = 0; i < 7; i++) {
        const cellIndex = weekStart + i;
        if (cellIndex < startOffset || cellIndex >= startOffset + lastDay.getDate()) {
          weekDays.push(null); // padding outside this month
        } else {
          const dayOfMonth = cellIndex - startOffset + 1;
          const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(dayOfMonth).padStart(2, "0")}`;
          const cell = dayMap[dateStr] || { date: dateStr, count: 0, correct: 0, accuracy: null, level: 0 };
          weekDays.push(cell);
        }
      }
      weeks.push(weekDays);
    }

    monthGroups.push({
      key: `${year}-${month}`,
      label: `${MONTH_NAMES[month]} ${year}`,
      weeks,
    });

    cursor = new Date(year, month + 1, 1);
  }

  const weekTargetHours = Math.round(stats.weekTarget / 60);
  const todayLabel = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const choosePracticeAnswer = async (index) => {
    if (practiceAnswer !== null || !currentQuestion || practiceSubmitting) return;
    const questionId = String(currentQuestion.id);
    const timer = practiceTimerRef.current;
    if (timer.questionId === questionId && timer.startedAt !== null) {
      timer.elapsedByQuestion[questionId] = (timer.elapsedByQuestion[questionId] || 0) + Math.max(0, Date.now() - timer.startedAt);
      timer.startedAt = null;
    }
    const timeSpentMs = timer.elapsedByQuestion[questionId] || 0;
    setPracticeAnswer(index);
    setPracticeSubmitting(true);
    setPracticeError("");
    try {
      const response = await fetch("/api/daily-practice/attempt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: currentQuestion.id, selectedOption: index, source: currentQuestion.source }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to check your answer.");
      setPracticeResult(result);
      setPracticeSolutionImageFailed(false);
      setPracticeSessionAnswers((current) => ({
        ...current,
        [questionId]: {
          correct: Boolean(result.isCorrect),
          timeSpentMs,
        },
      }));
      logAnswers([{ d: dayKey(), src: "daily", s: currentQuestion.subject, c: currentQuestion.chapter, q: currentQuestion.text, ok: result.isCorrect }]);
      if (!result.isCorrect && !mistakes.some((item) => item.text === currentQuestion.text)) {
        addMistake({ ...currentQuestion, answer: result.correctOption, reason: "" });
      }
    } catch (error) {
      setPracticeAnswer(null);
      if (timer.questionId === questionId && timer.startedAt === null && document.visibilityState === "visible") {
        timer.startedAt = Date.now();
      }
      setPracticeError(error.message || "Unable to check your answer.");
    } finally {
      setPracticeSubmitting(false);
    }
  };
  const nextPracticeQuestion = () => {
    if (practiceIndex < questions.length - 1) {
      setPracticeIndex((index) => index + 1);
      setPracticeAnswer(null);
      setPracticeResult(null);
      setMistakeReason("");
    }
  };
  const switchPracticeSubject = (subject) => {
    if (practiceSubmitting || currentQuestion?.subject === subject) return;
    const firstQuestionIndex = questions.findIndex((question) => question.subject === subject);
    if (firstQuestionIndex < 0) return;
    setPracticeIndex(firstQuestionIndex);
    setPracticeAnswer(null);
    setPracticeResult(null);
    setPracticeError("");
    setMistakeReason("");
  };
  const selectedPyqSubject = pyqTaxonomy.find((subject) => String(subject.id) === pyqSubject);
  const pyqChapters = selectedPyqSubject
    ? selectedPyqSubject.chapters.map((chapter) => ({ ...chapter, subject: selectedPyqSubject.name }))
    : pyqTaxonomy.flatMap((subject) => subject.chapters.map((chapter) => ({ ...chapter, subject: subject.name })));
  const pyqCategories: PyqCategory[] = [];
  for (const chapter of pyqChapters) {
    const category = pyqCategories.find((group) => group.subject === chapter.subject && group.category === chapter.category);
    if (category) category.chapters.push(chapter);
    else pyqCategories.push({ subject: chapter.subject, category: chapter.category, chapters: [chapter] });
  }
  const filteredPyqs = pyqData.questions;
  const nextPyqQuestion = () => {
    if (pyqQuestionIndex < filteredPyqs.length - 1) setPyqQuestionIndex((index) => index + 1);
    else if (pyqPage * 20 < pyqData.total) {
      setPyqQuestionIndex(0);
      setPyqPage((page) => page + 1);
    }
  };
  const previousPyqQuestion = () => {
    if (pyqQuestionIndex > 0) setPyqQuestionIndex((index) => index - 1);
    else if (pyqPage > 1) {
      setPyqQuestionIndex(19);
      setPyqPage((page) => page - 1);
    }
  };
  const pyqQuestionNumber = (pyqPage - 1) * 20 + pyqQuestionIndex + 1;
  const overview = <div className="space-y-4"><section className="flex flex-wrap items-center justify-between gap-5 overflow-hidden rounded-2xl border border-[#dcd8fb] bg-gradient-to-r from-[#f1efff] to-[#fbfbff] p-5"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#e7e1ff] text-[#7564ed]"><Clock3 size={18} /></span><div><p className="text-[10px] font-extrabold tracking-[.16em] text-[#8993ac]">YOUR NEXT EXAM</p><h2 className="mt-1 text-sm font-extrabold text-[#27314c]">{profile.target}</h2><p className="mt-1 text-[10px] text-[#7d879e]">Your {profile.target} target date is {examDateLabel}.</p></div></div><div className="flex items-center gap-3"><div className="text-right"><strong className="block text-3xl font-extrabold text-[#282354]">{examDays}</strong><span className="text-[10px] text-[#7d879e]">days to go</span></div><button onClick={() => go("profile")} className="grid h-8 w-8 place-items-center rounded-lg border border-[#dcd8fb] bg-white text-[#7564ed]" aria-label="Edit exam date"><ChevronRight size={15} /></button></div></section><div className="grid gap-4"><Card><div className="flex items-start justify-between"><div><p className="text-[10px] font-extrabold tracking-[.16em] text-[#8993ac]">BUILD YOUR RHYTHM</p><h2 className="mt-1 text-sm font-extrabold text-[#27314c]">Daily consistency</h2></div><span className="grid h-8 w-8 place-items-center rounded-lg bg-[#f0edff] text-[#7564ed]"><Flame size={15} /></span></div><div className="mt-4 flex items-end gap-2"><strong className="text-2xl text-[#202944]">{stats.streak}</strong><span className="mb-1 text-[10px] text-[#7d879e]">day streak</span></div><p className="mt-2 text-[10px] leading-5 text-[#7d879e]">Show up for one focused session today. Small steps compound.</p><div className="mt-4 flex justify-between text-[9px] font-bold text-[#9aa3b5]">{stats.week.map((day) => <span key={day.key} title={day.key} className={`grid h-6 w-6 place-items-center rounded-full ${day.active ? "bg-[#7564ed] text-white" : "bg-[#f1f3f7]"} ${day.today ? "ring-1 ring-[#b9adff] ring-offset-1" : ""}`}>{day.label}</span>)}</div></Card></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric icon={Check} label="Plan completed" value={`${Math.round((planDone / planTotal) * 100)}%`} hint={`${planDone} of ${planTotal} tasks`} tone="bg-[#eeeaff] text-[#6855d0]" /><Metric icon={BrainCircuit} label="Questions today" value={stats.todayCount} hint="Start your daily practice" tone="bg-[#e4f8f5] text-[#278f82}" /><Metric icon={Flame} label="Study streak" value={`${stats.streak} day${stats.streak === 1 ? "" : "s"}`} hint="One day at a time" tone="bg-[#fff3dc] text-[#b67821]" /><Metric icon={BookOpen} label="Mistakes to revisit" value={mistakes.length} hint="Your personal revision list" tone="bg-[#ffe8eb] text-[#c7586d]" /></div><div className="grid gap-4 xl:grid-cols-[1.25fr_.75fr]"><Card><div className="flex items-center justify-between"><div><p className="text-[10px] font-extrabold tracking-[.16em] text-[#8993ac]">YOUR PERSONAL PLAN</p><h2 className="mt-1 text-sm font-extrabold text-[#27314c]">Today&apos;s study plan</h2></div><button onClick={() => go("study-plan")} className="text-[10px] font-extrabold text-[#6958d2]">See all →</button></div><div className="mt-4 space-y-1">{planTasks.slice(0, 4).map((task) => <button key={task.id} onClick={() => go("study-plan")} className="flex w-full items-center gap-3 border-b border-[#edf0f5] py-3 text-left last:border-0"><span className={`grid h-5 w-5 place-items-center rounded-md border text-[10px] ${completed.includes(task.id) ? "border-[#9ad7c9] bg-[#ddf6ed] text-[#2c967b]" : "border-[#cdd4e2] bg-white text-transparent"}`}><Check size={12} /></span><span className={`flex-1 text-xs font-bold ${completed.includes(task.id) ? "text-[#8d96a8] line-through" : "text-[#46516c]"}`}>{task.title}<small className="mt-1 block text-[9px] font-normal text-[#9aa3b5]">{task.type === "chapter" ? `${task.subject} · ${task.chapter}` : task.type === "mistakes" ? "Revision · Mistake book review" : "Study routine · Daily commitment"}</small></span><span className="text-[9px] text-[#8994aa]">{task.minutes} min</span></button>)}</div><div className="mt-3 h-1.5 rounded-full bg-[#edf0f6]"><div className="h-full rounded-full bg-[#7564ed]" style={{ width: `${Math.round((planDone / planTotal) * 100)}%` }} /></div><p className="mt-2 text-right text-[9px] text-[#8994aa]">{planDone} of {planTotal} complete</p></Card><Card className="border-[#dcd8fb] bg-gradient-to-br from-[#f4f1ff] to-white"><div className="flex items-center justify-between"><div><p className="text-[10px] font-extrabold tracking-[.16em] text-[#8175bd]">DAILY PRACTICE</p><h2 className="mt-1 text-sm font-extrabold text-[#29274e]">Problems of the day</h2></div><span className="text-[9px] font-extrabold text-[#4bbd99]">TODAY</span></div><p className="mt-4 text-xs leading-5 text-[#707b94]">A focused set across Physics, Chemistry and Mathematics, with explanations to learn from every answer.</p><div className="mt-4 flex flex-wrap gap-2 text-[10px]"><span className="rounded-lg border border-[#dce8f6] bg-white px-2 py-1 text-[#5f82ac]">Physics 3</span><span className="rounded-lg border border-[#eadff8] bg-white px-2 py-1 text-[#8465b6]">Chemistry 3</span><span className="rounded-lg border border-[#f0e4c9] bg-white px-2 py-1 text-[#b0833b]">Maths 3</span></div><p className="mt-4 text-[9px] text-[#8994aa]">9 questions · About 15 min</p><Button className="mt-4 w-full" onClick={() => go("practice")}>Start daily practice <ChevronRight size={14} /></Button></Card></div><div className="grid gap-4 xl:grid-cols-[1.25fr_.75fr]"><Card><div className="flex items-center justify-between"><div><p className="text-[10px] font-extrabold tracking-[.16em] text-[#8993ac]">WEEKLY CHALLENGE</p><h2 className="mt-1 text-sm font-extrabold text-[#27314c]">Your weekend checkpoint</h2></div><Trophy size={16} className="text-[#d29a3a]" /></div><p className="mt-3 text-[10px] leading-5 text-[#7d879e]">A common, timed challenge for participating students. Your score, rank and percentile appear here after a challenge opens.</p><div className="mt-3 rounded-xl border border-[#e4e8f1] bg-[#fafbfe] p-3 text-[10px] text-[#69758d]"><div className="flex justify-between py-1"><span>Physics</span><b>25</b></div><div className="flex justify-between py-1"><span>Chemistry</span><b>25</b></div><div className="flex justify-between py-1"><span>Maths</span><b>25</b></div><div className="mt-1 flex justify-between border-t border-[#e4e8f1] pt-2"><span>Total</span><b>75 questions</b></div></div><button onClick={() => go("challenge")} className="mt-3 w-full rounded-xl border border-[#dfe3ef] px-3 py-2 text-[10px] font-extrabold text-[#34405b]">Explore challenge →</button></Card><Card><p className="text-[10px] font-extrabold tracking-[.16em] text-[#8993ac]">YOUR NEXT STEP</p><h2 className="mt-1 text-sm font-extrabold text-[#27314c]">Keep your momentum</h2><p className="mt-4 text-sm font-bold text-[#46516c]">&quot;Consistent beats long, random hours.&quot;</p><p className="mt-3 text-[10px] leading-5 text-[#7d879e]">Complete a study task or try today&apos;s practice to start building a picture of your progress.</p><button onClick={() => go("progress")} className="mt-4 text-[10px] font-extrabold text-[#6958d2]">View my progress →</button></Card></div><Card className="flex flex-wrap items-center justify-between gap-4 border-[#dcd8fb] bg-gradient-to-r from-[#f4f1ff] to-white"><div><p className="text-[10px] font-extrabold tracking-[.16em] text-[#8175bd]">YOUR ON-DEMAND COMPANION</p><h2 className="mt-1 text-sm font-extrabold text-[#29274e]">A little help goes a long way</h2></div><div className="flex items-center gap-3"><Button onClick={() => go("practice")}>Open AI tutor →</Button></div></Card></div>;

  const activePlanTask = planTasks.find((task) => task.id === activeTaskId);
  const taskMeta = (task) => [
    task.subject,
    task.category,
    task.type === "chapter" ? weightLabel(task.weight) : null,
    `${task.minutes} min`,
  ].filter(Boolean).join(" · ");
  const taskActionLabel = (task) => {
    if (task.type === "chapter") return completed.includes(task.id) ? "Review" : "Start";
    if (task.id.startsWith("revision:chapter:")) return "Review";
    if (task.id.startsWith("daily:")) return "Start practice";
    if (task.id.startsWith("mock:")) return "Open mock tests";
    if (task.id.startsWith("mistakes:")) return "Open book";
    if (task.id.startsWith("practice:")) return "Practice";
    if (task.id.startsWith("pyq:")) return "Solve PYQs";
    return "";
  };
  const upcomingChapter = planTasks.find((task) => task.type === "chapter" && !completed.includes(task.id));
  const syllabusDeadline = examDate ? new Date(examDate.getTime() - FINAL_REVISION_DAYS * 86400000) : null;
  const syllabusDeadlineLabel = syllabusDeadline
    ? syllabusDeadline.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    : "";
  const plan = activeOverviewTask
    ? <ChapterOverview key={activeOverviewTask.task.id} task={activeOverviewTask.task} chapterId={activeOverviewTask.chapterId} topicId={activeOverviewTask.topicId} onBack={() => { setActiveOverviewTask(null); setActiveOverviewContent(null); }} onPractice={(overviewContent) => { setActiveOverviewContent(overviewContent); setActiveOverviewTask(null); openPlanTask(activeOverviewTask.task); }} />
    : activePlanTask
    ? <StudyTask key={activePlanTask.id} task={activePlanTask} initialStage="practice" overviewData={activeOverviewContent} nextTitle={planTasks[planTasks.indexOf(activePlanTask) + 1]?.title} onBack={() => { setActiveTaskId(null); setActiveOverviewContent(null); }} onAnswer={(a) => logAnswers([{ d: dayKey(), src: "plan", s: a.subject, c: a.chapter, q: a.text, ok: a.correct }])} onWrong={addMistake} onReason={setMistakeReasonFor} onComplete={(result) => { setActiveOverviewContent(null); finishTask(activePlanTask, result); }} />
    : !hasStudyPreferences
      ? <Card className="max-w-2xl"><h1 className="text-xl font-extrabold text-[#27314c]">Complete your profile to build a study plan</h1><p className="mt-2 text-sm text-[#73809b]">Your plan uses the exam and study preferences saved to your account.</p><Button className="mt-4" onClick={() => go("profile")}>Set my preferences</Button></Card>
    : <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-[10px] font-extrabold tracking-[.18em] text-[#8993ac]">PLAN YOUR PREPARATION</p>
          <h1 className="text-3xl font-extrabold text-[#18223c]">Today&apos;s study plan</h1>
          <p className="mt-2 text-sm text-[#73809b]">Built around your exam date, {profile.hours} available study hours, published questions, and recent performance.</p>
        </div>
        <span className="text-xs text-[#8994aa]">{todayLabel}</span>
      </div>
      <Card className="border-[#dcd8fb] bg-gradient-to-r from-[#f4f1ff] to-white">
        <p className="text-sm text-[#59647d]"><strong>{examDays} days to your exam · {mode.label}.</strong> {mode.note}</p>
        {daysLeft > FINAL_REVISION_DAYS && syllabus.remaining > 0 && (
          <p className={`mt-2 text-xs ${syllabus.canFinishBeforeRevision ? "text-[#59647d]" : "font-semibold text-[#9a6b00]"}`}>
            {syllabus.canFinishBeforeRevision
              ? `Target: finish the syllabus by ${syllabusDeadlineLabel} (${syllabus.syllabusDays} days available).`
              : `At ${profile.hours} per day, covering ${syllabus.remaining} chapters before ${syllabusDeadlineLabel} may be tight. The plan prioritizes high-yield chapters; consider adding study hours.`}
          </p>
        )}
        {daysLeft <= FINAL_REVISION_DAYS && syllabus.remaining > 0 && (
          <p className="mt-2 text-xs text-[#9a6b00]">{syllabus.remaining} chapters remain; the plan adds at most one catch-up chapter while keeping revision and timed practice in focus.</p>
        )}
      </Card>
      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <p className="text-[10px] font-extrabold tracking-wide text-[#8993ac]">SYLLABUS COVERAGE</p>
          <p className="mt-2 text-2xl font-extrabold text-[#27314c]">{syllabus.percent}%</p>
          <p className="text-xs text-[#73809b]">{syllabus.completed} of {syllabus.total} chapters completed</p>
          <div className="mt-3 h-1.5 rounded-full bg-[#edf0f6]"><div className="h-full rounded-full bg-[#4bbd99]" style={{ width: `${syllabus.percent}%` }} /></div>
        </Card>
        <Card>
          <p className="text-[10px] font-extrabold tracking-wide text-[#8993ac]">UPCOMING TARGET</p>
          <p className="mt-2 text-sm font-extrabold text-[#27314c]">{upcomingChapter?.chapter || (syllabus.remaining ? "Revision and question practice" : "Syllabus covered")}</p>
          <p className="text-xs text-[#73809b]">{upcomingChapter ? `${upcomingChapter.subject} · ${upcomingChapter.category}` : "The plan will continue adapting to your results."}</p>
        </Card>
      </div>
      <Card>
        <div className="mb-4 flex justify-between">
          <div><p className="text-[10px] font-extrabold tracking-[.16em] text-[#8993ac]">DAILY TASKS</p><h2 className="mt-1 text-lg font-extrabold text-[#27314c]">Focus for today</h2></div>
          <span className="text-xs text-[#8994aa]">{planTasks.length} / {dailyTaskLimit(profile.hours, mode.key)} max tasks</span>
        </div>
        {planTasks.map((task, index) => {
          const unlocked = index === 0 || completed.includes(planTasks[index - 1].id);
          const done = completed.includes(task.id);
          const score = scores[task.id];
          const actionLabel = taskActionLabel(task);
          return <div key={task.id} className="flex flex-wrap items-start gap-x-3 gap-y-3 border-t border-[#edf0f5] py-4">
            {task.type === "chapter"
              ? <span className={`mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-md border ${done ? "border-[#9ad7c9] bg-[#ddf6ed] text-[#2c967b]" : "border-[#cdd4e2] bg-white text-transparent"}`}><Check size={12} /></span>
              : <input type="checkbox" checked={done} disabled={!unlocked} onChange={() => toggleTask(task.id)} className="mt-1 h-5 w-5 shrink-0 accent-[#7564ed] disabled:opacity-50" aria-label={`${done ? "Complete" : "Not started"}: ${task.title}`} />}
            <span className={`min-w-0 flex-1 basis-[calc(100%-2rem)] text-sm font-bold sm:basis-0 ${done ? "text-[#2c967b] line-through" : "text-[#46516c]"}`}>
              {task.title}
              <small className="mt-1 block break-words text-[10px] font-normal leading-4 text-[#8994aa]">{taskMeta(task)}</small>
              {task.recommendation && <small className="mt-1 block break-words text-[10px] font-normal leading-4 text-[#73809b]">{task.recommendation}</small>}
            </span>
            <div className="flex w-full items-center justify-between gap-3 pl-8 sm:w-auto sm:pl-0">
              <span className={`text-[10px] leading-4 sm:w-44 sm:text-right ${unlocked ? "text-[#8994aa]" : "text-[#aeb5c2]"}`}>
                {done ? (score?.total ? `Completed · ${score.correct}/${score.total} correct` : "Completed") : unlocked ? "Not started" : "Complete the previous task first"}
              </span>
              <span className="flex w-32 shrink-0 justify-end">
                {actionLabel && <button disabled={!unlocked} onClick={() => startPlanTask(task)} className="rounded-lg bg-[#f0edff] px-3 py-2 text-center text-xs font-extrabold text-[#5e4bc1] hover:bg-[#e5e0ff] disabled:cursor-not-allowed disabled:opacity-40">{actionLabel}</button>}
              </span>
            </div>
          </div>;
        })}
        <div className="mt-3 h-1.5 rounded-full bg-[#edf0f6]"><div className="h-full rounded-full bg-[#7564ed]" style={{ width: `${Math.round((planDone / planTotal) * 100)}%` }} /></div>
        <p className="mt-2 text-right text-[10px] text-[#8994aa]">{planDone} of {planTasks.length} complete</p>
      </Card>
      <Card className="max-w-2xl border-[#dcd8fb] bg-gradient-to-r from-[#f4f1ff] to-white">
        <p className="text-sm text-[#59647d]"><strong>Your plan adapts daily.</strong> Completion, question accuracy, published PYQ frequency, and available time shape the next set of tasks. Missed practice tasks are carried forward selectively so they do not overload a later day.</p>
        <button onClick={() => go("profile")} className="mt-3 text-xs font-extrabold text-[#6958d2]">Edit preferences →</button>
      </Card>
    </div>;

  const aiTutorBlock = (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-[10px] font-extrabold tracking-[.18em] text-[#8993ac]">INTERACTIVE DOUBT ASSISTANT</p>
        <h1 className="text-3xl font-extrabold text-[#18223c]">AI Tutor</h1>
        <p className="mt-2 text-sm text-[#73809b]">Ask your own questions, continue with follow-ups, or attach a photo of a question.</p>
      </div>
      <Card className="max-w-3xl bg-gradient-to-b from-[#f4f1ff] to-white">
        <AiTutor key="standalone" />
      </Card>
    </div>
  );
  const rotationLimitedSubjects = practiceAvailability.filter((entry) => entry.available <= entry.required);
  const practice = practiceCompleted && !practiceReviewing
    ? <DailyPracticeReport report={practiceReport} practiceDate={practiceDate} onReturn={() => go("overview")} onViewQuestions={() => setPracticeReviewing(true)} />
    : practiceReviewing
      ? <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="mb-2 text-[10px] font-extrabold tracking-[.18em] text-[#8993ac]">DAILY PRACTICE · REVIEW</p>
            <h1 className="text-3xl font-extrabold text-[#18223c]">Review your questions</h1>
            <p className="mt-2 text-sm text-[#73809b]">{practiceDate ? `Question set for ${practiceDate}.` : "Review the questions in your daily set."}</p>
          </div>
          <Button variant="ghost" onClick={() => setPracticeReviewing(false)}>Back to result</Button>
        </div>
        {questions.map((question, index) => (
          <Card key={question.id}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#7564ed]">{question.subject.toUpperCase()}</span>
              <span className="text-xs text-[#8994aa]">Question {index + 1} of {questions.length}</span>
            </div>
            <p className="mt-4 text-xs font-bold text-[#7564ed]">{question.category ? `${question.category} · ` : ""}{question.chapter}{question.topic ? ` · ${question.topic}` : ""}{question.subtopic ? ` · ${question.subtopic}` : ""}</p>
            <h2 className="mt-3 whitespace-pre-wrap text-xl font-extrabold leading-8 text-[#25304b]"><QuestionRichText>{question.text}</QuestionRichText></h2>
            {question.imageUrl && <img src={question.imageUrl} alt="Question figure" className="mt-3 max-h-64 rounded-lg border border-[#e4e8f1]" />}
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {question.options.map((option, optionIndex) => (
                <div key={option} className="min-h-14 rounded-xl border border-[#e4e8f1] bg-[#fafbfe] p-4 text-sm font-semibold leading-6 text-[#46516c]">
                  {String.fromCharCode(65 + optionIndex)}. <QuestionRichText>{option}</QuestionRichText>
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>
    : (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-[10px] font-extrabold tracking-[.18em] text-[#8993ac]">BUILD YOUR DAILY HABIT</p>
        <h1 className="text-3xl font-extrabold text-[#18223c]">Daily practice</h1>
        <p className="mt-2 text-sm text-[#73809b]">A date-stable set of 9 published questions: three each from Physics, Chemistry, and Mathematics.</p>
      </div>
      {practiceDate && <p className="text-xs font-semibold text-[#73809b]">Question set for {practiceDate} · changes daily</p>}
      {questions.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Choose a Daily Practice subject">
          {["Physics", "Chemistry", "Mathematics"].map((subject) => {
            const count = questions.filter((question) => question.subject === subject).length;
            const selected = currentQuestion?.subject === subject;
            return (
              <button
                key={subject}
                type="button"
                aria-pressed={selected}
                disabled={count === 0 || practiceSubmitting}
                onClick={() => switchPracticeSubject(subject)}
                className={`rounded-lg px-3 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${selected ? "bg-[#6366f1] text-white" : "border border-[#dfe5ef] bg-white text-[#59647d] hover:bg-[#f4f6fb]"}`}
              >
                {subject} ({count})
              </button>
            );
          })}
        </div>
      )}
      {practiceAvailability.some((entry) => entry.count < entry.required || entry.available <= entry.required) && (
        <Card className="border-[#f0d9a8] bg-[#fff9eb] text-sm text-[#8a671f]">
          {practiceAvailability.map((entry) => `${entry.subject}: ${entry.count}/${entry.required} today (${entry.available} published)`).join(" · ")}.
          {practiceAvailability.some((entry) => entry.count < entry.required) && " Review and publish more questions to complete the 9-question set."}
          {rotationLimitedSubjects.length > 0 && ` To rotate a different three-question set, publish ${rotationLimitedSubjects.map((entry) => `${entry.required + 1 - entry.available} more unique ${entry.subject} question${entry.required + 1 - entry.available === 1 ? "" : "s"}`).join(" and ")}.`}
        </Card>
      )}
      {practiceLoading || !loaded ? <LoadingExperience variant="practice" compact /> : practiceError && !currentQuestion ? <Card role="alert" className="text-sm text-[#bd4a5a]">{practiceError}</Card> : !currentQuestion ? <Card className="text-sm text-[#73809b]">No Daily Practice questions are published yet. Please check back soon.</Card> : <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_290px]">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#7564ed]">{currentQuestion.subject.toUpperCase()}</span>
            <span className="text-xs text-[#8994aa]">Question {practiceIndex + 1} of {questions.length}</span>
          </div>
          <p className="mt-4 text-xs font-bold text-[#7564ed]">{currentQuestion.category ? `${currentQuestion.category} · ` : ""}{currentQuestion.chapter}{currentQuestion.topic ? ` · ${currentQuestion.topic}` : ""}{currentQuestion.subtopic ? ` · ${currentQuestion.subtopic}` : ""}</p>
          <p className="mt-2 text-[10px] font-bold text-[#8994aa]">{["", "Easy", "Medium", "Hard"][currentQuestion.difficulty]}</p>
          <h2 className="mt-3 whitespace-pre-wrap text-xl font-extrabold leading-8 text-[#25304b]"><QuestionRichText>{currentQuestion.text}</QuestionRichText></h2>
          {currentQuestion.imageUrl && <img src={currentQuestion.imageUrl} alt="Question figure" className="mt-3 max-h-64 rounded-lg border border-[#e4e8f1]" />}
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {currentQuestion.options.map((option, index) => (
              <button
                key={option}
                disabled={practiceAnswer !== null || practiceSubmitting}
                onClick={() => choosePracticeAnswer(index)}
                className={`min-h-14 rounded-xl border p-4 text-left text-sm font-semibold leading-6 transition ${practiceResult?.correctOption === index ? "border-[#7ac7ad] bg-[#e4f8f5]" : practiceAnswer === index ? "border-[#8273df] bg-[#f1efff]" : "border-[#e4e8f1] bg-[#fafbfe] hover:border-[#bcb2f0]"}`}
              >
                {String.fromCharCode(65 + index)}. <QuestionRichText>{option}</QuestionRichText>
              </button>
            ))}
          </div>
          {practiceError && <p role="alert" className="mt-4 text-sm text-[#bd4a5a]">{practiceError}</p>}
          {practiceSubmitting && <p className="mt-4 text-sm text-[#73809b]">Checking your answer...</p>}
          {practiceResult && (
            <div className={`mt-5 rounded-xl p-4 text-sm leading-6 ${practiceResult.isCorrect ? "bg-[#e4f8f5] text-[#247b70]" : "bg-[#fff1f1] text-[#a34e5c]"}`}>
              {practiceResult.isCorrect ? (
                "Correct! Great work."
              ) : (
                <>
                  <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
                    <span className="min-w-0 break-words">Added to your mistake book. Tell us what went wrong so we can target it.</span>
                    <div className="relative w-full min-w-0 sm:w-auto sm:max-w-[15rem]">
                      <ResponsiveSelect
                        value={mistakeReason}
                        placeholder="Why was it wrong?"
                        ariaLabel="Why was the answer wrong?"
                        className="rounded-lg border-[#efc3c3] bg-white p-2 text-xs text-[#59647d]"
                        options={mistakeReasons.map((reason) => ({ value: reason, label: reason }))}
                        onChange={(reason) => {
                          setMistakeReason(reason);
                          setMistakeReasonFor(currentQuestion.text, reason);
                        }}
                      />
                    </div>
                  </div>
                </>
              )}
              {practiceResult.solutionImageUrl && !practiceSolutionImageFailed
                ? <>
                  <img src={practiceResult.solutionImageUrl} alt="Handwritten solution for this question" onError={() => setPracticeSolutionImageFailed(true)} className="mt-3 max-h-[42rem] max-w-full rounded-lg border border-[#e4e8f1] object-contain" />
                  <details className="mt-3 text-xs text-[#59647d]">
                    <summary className="cursor-pointer font-bold">Read text version</summary>
                    <p className="mt-2 whitespace-pre-wrap leading-6"><QuestionRichText>{practiceResult.explanation}</QuestionRichText></p>
                  </details>
                </>
                : <p className="mt-3 whitespace-pre-wrap"><QuestionRichText>{practiceResult.explanation}</QuestionRichText></p>}
              {!practiceResult.isCorrect && currentQuestion.options[practiceResult.correctOption] && <p className="mt-2 font-bold">Correct answer: {String.fromCharCode(65 + practiceResult.correctOption)}. <QuestionRichText>{currentQuestion.options[practiceResult.correctOption]}</QuestionRichText></p>}
              {practiceResult.optionExplanations?.[practiceAnswer] && <p className="mt-2 whitespace-pre-wrap"><QuestionRichText>{practiceResult.optionExplanations[practiceAnswer]}</QuestionRichText></p>}
            </div>
          )}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#edf0f5] pt-5">
            <span className="text-xs text-[#8994aa]">
              {practiceAnswer === null ? "Choose an answer to continue" : !practiceResult ? "Checking your answer..." : practiceResult.isCorrect ? "Answer checked" : "Tell us why it was wrong to continue"}
            </span>
            <Button
              disabled={!practiceResult || (!practiceResult.isCorrect && !mistakeReason)}
              onClick={practiceIndex === questions.length - 1 ? () => setPracticeCompleted(true) : nextPracticeQuestion}
              className="w-full sm:w-auto"
            >
              {practiceIndex === questions.length - 1 ? "Practice complete" : "Next question"} <ChevronRight size={16} />
            </Button>
          </div>
        </Card>
        <Card className="h-fit bg-gradient-to-b from-[#f4f1ff] to-white">
          <AiTutor
            key={`${currentQuestion.source}:${currentQuestion.id}`}
            answered={practiceResult !== null}
            context={{
              subject: currentQuestion.subject,
              chapter: currentQuestion.chapter,
              text: currentQuestion.text,
              hint: currentQuestion.hint,
              options: currentQuestion.options,
              answer: practiceResult !== null ? practiceResult.correctOption : undefined,
            }}
          >
            <div className="mt-4 border-t border-[#e6e1f7] pt-4">
              <p className="text-xs font-bold text-[#59647d] mb-2">Still unclear?</p>
              <RequestWrittenSolutionButton
                question={currentQuestion?.text || ""}
                subject={currentQuestion?.subject || ""}
                chapter={currentQuestion?.chapter || ""}
                options={currentQuestion?.options || []}
                writtenSolutions={writtenSolutions}
                onSolutionRequested={(newReq) => setWrittenSolutions((prev) => [newReq, ...prev])}
                onViewSolutions={() => go("mentor-solutions")}
              />
            </div>
          </AiTutor>
        </Card>
      </div>}
    </div>
  );

  const mockTests = <MockTests daysLeft={daysLeft} ready={loaded} history={histories.mock} activeSession={activeTests.mock} onHistory={(next) => setHistories((current) => ({ ...current, mock: next }))} onActive={(next) => setActiveTests((current) => ({ ...current, mock: next }))} onAddMistakes={addMistakes} onFinish={logTest} onReason={setMistakeReasonFor} onExit={() => go("overview")} />;


  const challenge = <WeeklyChallenge ready={loaded} history={histories.contest} activeSession={activeTests.contest} onHistory={(next) => setHistories((current) => ({ ...current, contest: next }))} onActive={(next) => setActiveTests((current) => ({ ...current, contest: next }))} onFinish={logTest} registered={registered} setRegistered={(value) => { setRegistered(value); api("PUT", "/api/me/contest-registration", { contestKey, registered: value }); }} onAddMistakes={addMistakes} onReason={setMistakeReasonFor} onExit={() => go("overview")} />;

  const progress = <div className="space-y-5">
    <div><p className="mb-2 text-[10px] font-extrabold tracking-[.18em] text-[#8993ac]">YOUR PREPARATION, OVER TIME</p><h1 className="text-3xl font-extrabold text-[#18223c]">Progress &amp; insights</h1><p className="mt-2 text-sm text-[#73809b]">A useful picture built from your real practice, tests and study-task activity.</p></div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
      <Metric icon={BrainCircuit} label="Questions answered" value={stats.total} hint={`${stats.todayCount} today`} tone="bg-[#e4f8f5] text-[#278f82]" />
      <Metric icon={Target} label="Practice accuracy" value={stats.accuracy === null ? "–" : `${stats.accuracy}%`} hint={stats.total ? `${stats.correct} of ${stats.total} correct` : "Answer a question to see this"} tone="bg-[#eeeaff] text-[#6855d0]" />
      <Metric icon={Check} label="Study tasks done" value={stats.tasksDone} hint="All time" tone="bg-[#fff3dc] text-[#b67821]" />
      <Metric icon={Flame} label="Study streak" value={`${stats.streak} day${stats.streak === 1 ? "" : "s"}`} hint="Days in a row with activity" tone="bg-[#ffe8eb] text-[#c7586d]" />
      <Metric icon={Clock3} label="Study time this week" value={`${weekHours} hrs`} hint={`Target ${weekTargetHours} hrs`} tone="bg-[#e8f0ff] text-[#4c74c7]" />
    </div>
    <Card>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-extrabold tracking-[.16em] text-[#8993ac]">STRENGTH MAP</p>
          <h2 className="mt-1 text-lg font-extrabold text-[#27314c]">Strong and weak areas</h2>
          <p className="mt-1 text-sm text-[#73809b]">Each chapter is coloured by your practice accuracy — green is strong, amber is moderate, red is weak, grey is not attempted yet.</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#46516c] sm:shrink-0 sm:justify-end">
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-[#4bbd99]"></span> Strong</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-[#fcd34d]"></span> Moderate</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-[#e0788a]"></span> Weak</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-[#f1f3f8] border border-[#dfe3ef]"></span> Not attempted</span>
        </div>
      </div>
      <div className="mt-4 space-y-4">
        {strength.subjects.map((subject) => (
          <div key={subject.subject}>
            <div className="flex justify-between gap-x-3 text-sm mb-2">
              <span className="font-bold text-[#46516c]">{subject.subject}</span>
              <span className="text-xs text-[#73809b]">{subject.total ? `${Math.round((subject.correct / subject.total) * 100)}% · ${subject.correct}/${subject.total}` : "No answers yet"}</span>
            </div>
            <div className="space-y-3">
              {[...new Set(strength.chapters.filter((chapter) => chapter.subject === subject.subject).map((chapter) => chapter.category || "Other"))].map((category) => <div key={category}>
                <p className="mb-2 text-[10px] font-extrabold uppercase tracking-wide text-[#8993ac]">{category}</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {strength.chapters.filter((chapter) => chapter.subject === subject.subject && (chapter.category || "Other") === category).map((chapter) => {
                const fill = chapter.strength === "strong" ? "bg-[#4bbd99]" : chapter.strength === "moderate" ? "bg-[#fcd34d]" : chapter.strength === "weak" ? "bg-[#e0788a]" : "bg-[#f1f3f8]";
                return (
                  <div key={chapter.id} className="rounded-lg border border-[#e4e8f1] bg-white p-2.5 text-center">
                    <span className={`block rounded-full h-2.5 w-2.5 mx-auto ${fill} mb-1.5`}></span>
                    <p className="text-xs font-bold text-[#46516c] leading-tight">{chapter.chapter}</p>
                    {chapter.total && chapter.total > 0 ? <p className="text-xs text-[#8994aa]">{Math.round(chapter.accuracy * 100)}%</p> : <p className="text-xs text-[#a0a8b9]">–</p>}
                  </div>
                );
              })}
                </div>
              </div>)}
            </div>
          </div>
        ))}
      </div>
    </Card>
    {stats.total ? <div className="grid gap-4 lg:grid-cols-2">
      <Card><p className="text-[10px] font-extrabold tracking-[.16em] text-[#8993ac]">SUBJECT BREAKDOWN</p><div className="mt-4 space-y-4">{["Physics", "Chemistry", "Mathematics"].map((name) => { const row = stats.subjects.find((item) => item.subject === name) || { correct: 0, total: 0 }; return <div key={name}><div className="flex justify-between text-sm"><span className="font-bold text-[#46516c]">{name}</span><span className="text-xs text-[#73809b]">{row.total ? `${Math.round((row.correct / row.total) * 100)}% · ${row.correct}/${row.total}` : "No answers yet"}</span></div><div className="mt-2 h-1.5 rounded-full bg-[#edf0f6]"><div className="h-full rounded-full bg-[#7564ed]" style={{ width: `${row.total ? (row.correct / row.total) * 100 : 0}%` }} /></div></div>; })}</div></Card>
      <Card><p className="text-[10px] font-extrabold tracking-[.16em] text-[#8993ac]">TOPICS TO REVISIT</p>{stats.revisit.length ? <div className="mt-4 space-y-3">{stats.revisit.map((row) => <div key={row.subject + row.chapter} className="flex items-center justify-between gap-3 border-b border-[#edf0f5] pb-3 last:border-0 last:pb-0"><span className="text-sm font-bold text-[#46516c]">{row.chapter}<small className="block text-xs font-normal text-[#8994aa]">{row.subject}</small></span><span className="text-xs font-bold text-[#c7586d]">{Math.round((row.correct / row.total) * 100)}% · {row.correct}/{row.total}</span></div>)}</div> : <p className="mt-3 text-sm text-[#73809b]">Nothing to revisit. Every answer so far was correct.</p>}</Card>
    </div> : <Card><p className="text-[10px] font-extrabold tracking-[.16em] text-[#8993ac]">A NOTE ON YOUR DATA</p><h2 className="mt-2 text-xl font-extrabold text-[#27314c]">Your first insight starts with your first answer.</h2><p className="mt-2 text-sm leading-6 text-[#73809b]">Complete some daily practice, a study task or a test to reveal your accuracy, subject breakdown and topics to revisit. We only show insights based on your real answers.</p></Card>}
    {goal && (
      <Card>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-extrabold tracking-[.16em] text-[#8993ac]">GOAL TRACKING</p>
            <h2 className="mt-1 text-lg font-extrabold text-[#27314c]">Your target percentile</h2>
          </div>
        </div>
        <div className="mt-4 space-y-3">
          <div className="flex justify-between gap-x-3 text-sm">
            <span className="font-bold text-[#46516c]">Target {goal.targetPercentile} percentile</span>
            <span className="text-xs text-[#73809b]">about {goal.targetPct}% of the maximum marks</span>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-[#edf0f6]"><div className={`h-full rounded-full bg-[#7564ed]`} style={{ width: `${Math.min(100, Math.max(0, goal.targetPct))}%` }} /></div>
          {goal.gapMarks != null ? (
            <div className="flex items-center justify-between gap-3 mt-3">
              <span className="text-sm text-[#73809b]">Recent mocks average about {goal.recentMarks} / {maxScore}</span>
              <span className={`text-sm font-bold ${goal.gapMarks > 0 ? "text-[#c7586d]" : "text-[#2c967b]"}`}>{goal.gapMarks > 0 ? `Close a gap of ${goal.gapMarks} marks` : `About ${-goal.gapMarks} marks above the estimate`}</span>
            </div>
          ) : (
            <p className="mt-3 text-sm text-[#73809b]">Sit at least two mock tests to see the gap against your target.</p>
          )}
        </div>
      </Card>
    )}
    {!goal && profile.goalPercentile && (
      <Card>
        <p className="text-[10px] font-extrabold tracking-[.16em] text-[#8993ac]">GOAL TRACKING</p>
        <p className="mt-3 text-sm text-[#73809b]">Target {profile.goalPercentile} percentile saved. Take a couple of mock tests to see your gap.</p>
      </Card>
    )}
    <div className="mt-4 flex items-center justify-between gap-3">
      <p className="text-xs font-semibold text-[#46516b]">Weekly summary</p>
      <div className="flex items-center gap-2">
        <button
          onClick={sendWeeklySummary}
          disabled={weeklySummaryStatus === "sending"}
          className={`rounded-lg px-3 py-2 text-xs font-bold text-[#6958d2] disabled:opacity-40 ${weeklySummaryStatus === "sending" ? "opacity-60" : ""}`}
        >
          {weeklySummaryStatus === "sending" ? "Sending…" : "Send weekly summary to my email"}
        </button>
        {weeklySummaryStatus === "sent" && <span className="text-[10px] font-bold text-[#2c967b]">Sent to {profile.email || "your email"}.</span>}
        {weeklySummaryStatus === "error" && <span className="text-[10px] font-bold text-[#c7586d]">Couldn't send (SMTP may not be configured).</span>}
      </div>
    </div>
    <Card>
      <div className="mt-3 flex items-center gap-4 text-xs text-[#73809b]">
        <span><span className="w-3 h-3 rounded-full bg-[#7564ed] mr-1 ring-2 ring-[#7564ed]"></span> Today</span>
        <span className="font-bold text-[#27314c]">Current streak: {stats.streak} day{stats.streak === 1 ? "" : "s"}</span>
      </div>
    </Card>
    <Card><div className="flex items-start justify-between"><div><p className="text-[10px] font-extrabold tracking-[.16em] text-[#8993ac]">MILESTONES THAT MEAN SOMETHING</p><h2 className="mt-2 text-xl font-extrabold text-[#27314c]">Your achievements</h2></div><Sparkles className="text-[#7564ed]" /></div><div className="mt-5 space-y-2">{(stats.achievements as Array<[string, string, boolean]>).map(([title, detail, unlocked]) => <div key={title} className="flex items-center gap-3 border-t border-[#edf0f5] py-3"><span className={`grid h-8 w-8 place-items-center rounded-lg ${unlocked ? "bg-[#ddf6ed] text-[#2c967b]" : "bg-[#f1f3f8] text-[#8994aa]"}`}>{unlocked ? <Check size={14} /> : <Target size={14} />}</span><span className="flex-1"><strong className={`block text-sm ${unlocked ? "text-[#27314c]" : "text-[#46516c]"}`}>{title}</strong><small className="text-xs text-[#8994aa]">{detail}</small></span><span className={`text-[10px] font-extrabold ${unlocked ? "text-[#2c967b]" : "text-[#a0a8b9]"}`}>{unlocked ? "UNLOCKED" : "LOCKED"}</span></div>)}</div></Card>
    <p className="text-xs text-[#8994aa]">Your practice history is stored locally in this browser on this device; it isn&apos;t synced to your account.</p>
  </div>;

  const mistakesView = <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="mb-2 text-[10px] font-extrabold tracking-[.18em] text-[#8993ac]">TURN WRONG ANSWERS INTO LEARNING</p>
        <h1 className="text-4xl font-extrabold tracking-tight text-[#18223c]">Your mistake book</h1>
        <p className="mt-3 text-sm text-[#73809b]">Questions you miss in daily practice are saved here for another look.</p>
      </div>
      <p className="text-sm text-[#8994aa]"><span className="text-2xl font-extrabold text-[#c9ceda]">{mistakes.length}</span> saved</p>
    </div>
    {mistakes.length ? <div className="space-y-4">{mistakes.map((item) => <section key={item.text} className={`rounded-3xl border border-[#e4e8f1] bg-white p-6 ${item.revisited ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <p className="text-[11px] font-extrabold tracking-[.14em] text-[#5e4bc1]">{(reasonLabels[item.reason] || "Reason not selected").toUpperCase()}</p>
        <p className="text-xs text-[#73809b]">{item.subject} · {item.chapter}</p>
      </div>
      <h2 className="mt-4 whitespace-pre-wrap text-base font-bold leading-7 text-[#25304b]"><QuestionRichText>{item.text}</QuestionRichText></h2>
      {item.options && <p className="mt-4 text-sm text-[#2c967b]">Correct answer: <span className="font-medium"><QuestionRichText>{item.options[item.answer]}</QuestionRichText></span></p>}
      {item.explanation && <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-[#59647d]"><QuestionRichText>{item.explanation}</QuestionRichText></p>}
      <div className="mt-5 flex flex-wrap items-center gap-5 text-xs font-bold">
        <button onClick={() => toggleRevisited(item.text)} className="text-[#5e4bc1] hover:underline">{item.revisited ? "Revisited ✓ (undo)" : "Mark as revisited"}</button>
        <button onClick={() => removeMistake(item.text)} className="text-[#bd4a5a] hover:underline">Remove from book</button>
      </div>
    </section>)}</div> : <Card><p className="text-sm text-[#73809b]">Your mistake book is empty. Wrong answers from practice and study tasks appear here automatically.</p></Card>}
  </div>;

  const isPyqPractice = view === "pyq-practice";
  const pyqSubjectOptions = pyqTaxonomy.map((subject) => ({ value: String(subject.id), label: subject.name }));
  const pyqChapterOptions = [
    { value: "all", label: "All chapters" },
    ...pyqCategories.flatMap((group) => group.chapters.map((chapter) => ({
      value: String(chapter.id),
      label: chapter.name,
      group: `${group.subject} · ${group.category}`,
    }))),
  ];
  const pyqTopicOptions = [
    { value: "all", label: "All topics" },
    ...pyqChapters.filter((chapter) => pyqChapter === "all" || String(chapter.id) === pyqChapter)
      .flatMap((chapter) => chapter.topics.map((topic) => ({
        value: String(topic.id),
        label: topic.name,
        group: `${chapter.category ? `${chapter.category} · ` : ""}${chapter.name}`,
      }))),
  ];
  const pyqView = (
    <div className="space-y-4 sm:space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="mb-1.5 text-[10px] font-extrabold tracking-[.18em] text-[#8993ac]">
            {isPyqPractice ? "PREVIOUS YEAR QUESTIONS" : "ADMIN-VERIFIED QUESTION BANK"}
          </p>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#18223c] sm:text-3xl">
            {isPyqPractice ? "PYQ Practice" : "Practice Questions"}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-[#73809b]">
            {isPyqPractice
              ? "Practice published JEE Main and JEE Advanced previous-year questions, one question at a time."
              : "Choose a subject, chapter, and topic. Only questions published by an admin are available here."}
          </p>
        </div>
      </header>

      <Card className="p-4 sm:p-5">
        <div className="mb-4">
          <h2 className="text-sm font-extrabold text-[#27314c]">Find a question</h2>
          <p className="mt-1 text-xs text-[#8994aa]">Narrow your practice by subject, chapter, and topic.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
          <label className="min-w-0 text-xs font-bold text-[#46516b]">
            Subject
            <ResponsiveSelect
              value={pyqSubject}
              onChange={(value) => { setPyqSubject(value); setPyqChapter("all"); setPyqTopic("all"); setPyqPage(1); setPyqQuestionIndex(0); }}
              className="mt-1.5 w-full"
              ariaLabel="Subject"
              placeholder="Select a subject"
              options={pyqSubjectOptions}
            />
          </label>
          <label className="min-w-0 text-xs font-bold text-[#46516b]">
            Chapter
            <ResponsiveSelect
              value={pyqChapter}
              onChange={(value) => { setPyqChapter(value); setPyqTopic("all"); setPyqPage(1); setPyqQuestionIndex(0); }}
              className="mt-1.5 w-full"
              ariaLabel="Chapter"
              placeholder="Select a subject first"
              options={pyqChapterOptions}
              disabled={!pyqSubject}
            />
          </label>
          <label className="min-w-0 text-xs font-bold text-[#46516b]">
            Topic
            <ResponsiveSelect
              value={pyqTopic}
              onChange={(value) => { setPyqTopic(value); setPyqPage(1); setPyqQuestionIndex(0); }}
              className="mt-1.5 w-full"
              ariaLabel="Topic"
              placeholder="Select a subject first"
              options={pyqTopicOptions}
              disabled={!pyqSubject}
            />
          </label>
        </div>
        <div className="mt-4 flex flex-col gap-2 border-t border-[#edf0f5] pt-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-[#73809b]">
            {pyqSubject
              ? <><strong className="text-[#27314c]">{pyqData.total}</strong> question{pyqData.total === 1 ? "" : "s"} match your selection.</>
              : "Select a subject to load questions."}
          </p>
          <span className="w-fit rounded-full bg-[#f0edff] px-3 py-1 text-[10px] font-extrabold tracking-wide text-[#6958d2]">
            {isPyqPractice ? "PYQ DATABASE" : "JEE MAIN + ADVANCED"}
          </span>
        </div>
      </Card>

      <div className="space-y-4">
        {!pyqSubject && <Card className="p-4 sm:p-5"><p className="text-sm text-[#73809b]">Choose a subject above to view practice questions.</p></Card>}
        {pyqData.error && <Card role="alert" className="p-4 text-sm text-[#bd4a5a] sm:p-5">{pyqData.error}</Card>}
        {pyqData.loading && <LoadingExperience variant="practice" compact />}
        {pyqSubject && !pyqData.error && !pyqData.loading && !filteredPyqs.length && (
          <Card className="p-4 sm:p-5"><p className="text-sm text-[#73809b]">No questions are available for this selection yet.</p></Card>
        )}
        {!pyqData.loading && filteredPyqs.map((question, index) => (
          <div key={`${question.source}-${question.id}`} className={index === pyqQuestionIndex ? "" : "hidden"}>
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
              <PyqQuestionCard
                question={question}
                index={(pyqPage - 1) * 20 + index}
                onAttempt={(attempt) => logStrengthAttempt({
                  d: dayKey(),
                  src: question.source,
                  s: question.subject,
                  c: question.chapter,
                  q: question.text,
                  ok: attempt.isCorrect,
                })}
              />
              {index === pyqQuestionIndex && (
                <Card className="h-fit bg-gradient-to-b from-[#f4f1ff] to-white">
                  <AiTutor
                    key={`${question.source}:${question.id}`}
                    context={{
                      subject: question.subject,
                      chapter: question.chapter,
                      text: question.text,
                      hint: question.hint,
                      options: question.options,
                    }}
                  >
                    <div className="mt-4 border-t border-[#e6e1f7] pt-4">
                      <p className="mb-2 text-xs font-bold text-[#59647d]">Still unclear?</p>
                      <RequestWrittenSolutionButton
                        question={question.text || ""}
                        subject={question.subject || ""}
                        chapter={question.chapter || ""}
                        options={question.options || []}
                        writtenSolutions={writtenSolutions}
                        onSolutionRequested={(newReq) => setWrittenSolutions((prev) => [newReq, ...prev])}
                        onViewSolutions={() => go("mentor-solutions")}
                      />
                    </div>
                  </AiTutor>
                </Card>
              )}
            </div>
          </div>
        ))}
      </div>

      {pyqData.total > 1 && (
        <div className="rounded-2xl border border-[#e4e8f1] bg-white p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-3 text-xs font-bold text-[#73809b]">
            <span>Question {pyqQuestionNumber} of {pyqData.total}</span>
            <span>{Math.round((pyqQuestionNumber / pyqData.total) * 100)}% complete</span>
          </div>
          <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-[#edf0f6]">
            <div className="h-full rounded-full bg-[#7564ed] transition-all" style={{ width: `${(pyqQuestionNumber / pyqData.total) * 100}%` }} />
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-between sm:gap-3">
            <Button className="w-full sm:w-auto" variant="ghost" disabled={pyqQuestionNumber <= 1 || pyqData.loading} onClick={previousPyqQuestion}>Previous question</Button>
            <Button className="w-full sm:w-auto" disabled={pyqQuestionNumber >= pyqData.total || pyqData.loading} onClick={nextPyqQuestion}>Next question <ChevronRight size={15} /></Button>
          </div>
        </div>
      )}
    </div>
  );

  const preferenceGroups: Array<{ key: "exams" | "strengths" | "focus"; legend: string; options: string[] }> = [
    { key: "exams", legend: "Which exams would you like to prepare for?", options: ["JEE Main", "JEE Advanced", "EAMCET"] },
    { key: "strengths", legend: "Which subjects feel strongest?", options: ["Physics", "Chemistry", "Mathematics"] },
    { key: "focus", legend: "Which subjects would you like to work on?", options: ["Physics", "Chemistry", "Mathematics"] },
  ];
  const profileView = <div className="space-y-5">
    <div>
      <p className="mb-2 text-[10px] font-extrabold tracking-[.18em] text-[#8993ac]">MAKE THIS SPACE YOURS</p>
      <h1 className="text-3xl font-extrabold tracking-tight text-[#18223c]">Your student profile</h1>
      <p className="mt-2 text-sm text-[#73809b]">A few details help shape a preparation plan that fits your real day.</p>
    </div>
    <Card className="max-w-[900px]">
      {/* Minimal consistency heatmap at top of profile */}
      <div className="mb-5">
        <p className="mb-3 text-xs font-extrabold tracking-[.16em] text-[#8993ac]">STUDY CONSISTENCY</p>
        <div className="flex flex-wrap gap-x-4 gap-y-3">
          {monthGroups.map((month) => (
            <div key={month.key} className="flex flex-col gap-1.5">
              <span className="text-[10px] font-bold text-[#8994aa]">{month.label}</span>
              <div className="flex gap-1">
                {month.weeks.map((week, wi) => (
                  <div key={wi} className="flex flex-col gap-1">
                    {week.map((cell, di) => {
                      if (!cell) return <div key={di} className="h-3 w-3" />;
                      const bg = ["bg-[#ebedf0]", "bg-[#9be9a8]", "bg-[#40c463]", "bg-[#30a14e]", "bg-[#216e39]"][cell.level] || "bg-[#ebedf0]";
                      const [y, m, d] = cell.date.split("-").map(Number);
                      const dateLabel = new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
                      return (
                        <div key={di} className={`h-3 w-3 rounded-[3px] ${bg}`} title={cell.count ? `${cell.count} question${cell.count === 1 ? "" : "s"} on ${dateLabel}` : `No activity on ${dateLabel}`} />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-end gap-1 text-[10px] text-[#8994aa]">
          <span className="mr-1">Less</span>
          {["bg-[#ebedf0]", "bg-[#9be9a8]", "bg-[#40c463]", "bg-[#30a14e]", "bg-[#216e39]"].map((bg) => <span key={bg} className={`h-3 w-3 rounded-[3px] ${bg}`} />)}
          <span className="ml-1">More</span>
        </div>
      </div>

      <div className="flex items-center gap-3 border-b border-[#e4e8f1] pb-5">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#2e2855] font-extrabold text-white">{profile.name.charAt(0).toUpperCase()}</span>
        <div><p className="text-sm font-extrabold text-[#27314c]">{profile.name || "Student"}</p><p className="mt-1 text-[11px] text-[#73809b]">{profile.email}</p></div>
      </div>
      <div className="mt-7 grid gap-5 sm:grid-cols-2">
        <label className="text-xs font-semibold text-[#46516b]">Target examination
          <ResponsiveSelect value={profile.target} onChange={(value) => setProfile({ ...profile, target: value })} className="mt-2 w-full" ariaLabel="Target examination" placeholder="Choose a target exam" options={[
            { value: "", label: "Choose a target exam" }, ...["JEE Main", "JEE Advanced", "EAMCET"].map((option) => ({ value: option, label: option })),
          ]} />
        </label>
        <label className="text-xs font-semibold text-[#46516b]">Target percentile (optional)
          <input type="number" min="50" max="99" value={profile.goalPercentile == null ? "" : profile.goalPercentile} onChange={(event) => setProfile({ ...profile, goalPercentile: event.target.value === "" ? null : Number(event.target.value) })} className="mt-2 w-full rounded-xl border border-[#dfe5ef] bg-[#fafbfe] p-3 text-sm font-normal" />
          <span className="mt-2 block text-[10px] font-normal text-[#73809b]">Estimates the marks needed for that percentile and shows the gap against your recent mocks.</span>
        </label>
        <label className="text-xs font-semibold text-[#46516b]">Target exam date
          <input type="date" value={profile.date} onChange={(event) => setProfile({ ...profile, date: event.target.value })} className="mt-2 w-full rounded-xl border border-[#dfe5ef] bg-[#fafbfe] p-3 text-sm font-normal" />
          <span className="mt-2 block text-[10px] font-normal text-[#73809b]">We&apos;ll use this date for your countdown and study plan.</span>
        </label>
        <label className="text-xs font-semibold text-[#46516b]">Preparation stage
          <ResponsiveSelect value={profile.stage} onChange={(value) => setProfile({ ...profile, stage: value })} className="mt-2 w-full" ariaLabel="Preparation stage" placeholder="Choose your stage" options={[
            { value: "", label: "Choose your stage" }, ...["Class 11", "Class 12", "Dropper", "Other"].map((option) => ({ value: option, label: option })),
          ]} />
        </label>
        <label className="text-xs font-semibold text-[#46516b]">Study hours available per day
          <ResponsiveSelect value={profile.hours} onChange={(value) => setProfile({ ...profile, hours: value })} className="mt-2 w-full" ariaLabel="Study hours available per day" placeholder="Choose study hours" options={[
            { value: "", label: "Choose study hours" }, ...["2 hours", "4 hours", "6+ hours"].map((option) => ({ value: option, label: option })),
          ]} />
        </label>
      </div>
      {preferenceGroups.map(({ key, legend, options }) => <fieldset key={key} className="mt-5 rounded-xl border border-[#dfe5ef] px-4 pb-3 pt-1"><legend className="px-1 text-xs text-[#46516b]">{legend}</legend><div className="flex flex-wrap gap-x-6 gap-y-3 pt-2">{options.map((option) => <label key={option} className="flex items-center gap-2 text-xs text-[#46516b]"><input type="checkbox" checked={profile[key].includes(option)} onChange={() => setProfile({ ...profile, [key]: profile[key].includes(option) ? profile[key].filter((item) => item !== option) : [...profile[key], option] })} className="h-4 w-4 accent-[#7564ed]" />{option}</label>)}</div></fieldset>)}
      <label className="mt-7 block text-xs font-semibold text-[#46516b]">One goal you are working towards
        <input value={profile.goal} onChange={(event) => setProfile({ ...profile, goal: event.target.value })} placeholder="e.g. Finish electrostatics revision this month" className="mt-2 w-full rounded-xl border border-[#dfe5ef] bg-[#fafbfe] p-3 text-sm font-normal" />
      </label>
      <div className="mt-7 flex items-center gap-4">
        <Button onClick={async () => {
          setProfileMessage("");
          const response = await fetch("/api/preferences", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(profile) });
          const result = await response.json();
          if (!response.ok) setProfileMessage(result.error || "Unable to save preferences.");
          else setProfileMessage("Preferences saved successfully.");
        }}>Save my preferences</Button>
        {profileMessage && <p role="status" className="text-xs font-bold text-[#2c967b]">{profileMessage}</p>}
      </div>
    </Card>
  </div>;

  const liveSessions = <div className="space-y-5"><div className="flex items-start justify-between"><div><p className="mb-2 text-[10px] font-extrabold tracking-[.18em] text-[#8993ac]">LEARN FROM STUDENTS WHO&apos;VE BEEN THERE</p><h1 className="text-3xl font-extrabold text-[#18223c]">Live sessions</h1><p className="mt-2 text-sm text-[#73809b]">Online conversations and Q&amp;A with students from IITs, NITs and IIITs are being planned.</p></div><span className="rounded-full bg-[#fff3dc] px-3 py-1.5 text-[10px] font-extrabold tracking-widest text-[#b67821]">IN PLANNING</span></div><Card className="max-w-2xl"><CircleHelp size={22} className="text-[#7564ed]" /><p className="mt-4 text-[10px] font-extrabold tracking-[.16em] text-[#8993ac]">COMING SOON</p><h2 className="mt-2 text-xl font-extrabold text-[#27314c]">Real experiences. Practical guidance.</h2><p className="mt-2 text-sm leading-6 text-[#73809b]">We&apos;re working towards live online sessions where current students from IITs, NITs and IIITs can share their experiences and answer your questions about preparation and campus life.</p><p className="mt-3 text-sm leading-6 text-[#73809b]">Session dates, speakers and joining details will be shared once confirmed.</p></Card></div>;
  const content = {
    overview,
    "study-plan": plan,
    practice,
    pyq: pyqView,
    "pyq-practice": pyqView,
    "mock-tests": mockTests,
    challenge,
    "live-sessions": liveSessions,
    "mentor-solutions": (
      <StudentWrittenSolutions
        onUpdated={() => {
          fetch("/api/me/written-solutions")
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => d?.requests && setWrittenSolutions(d.requests))
            .catch(() => {});
        }}
      />
    ),
    aiTutor: aiTutorBlock,
    mistakes: mistakesView,
    "study-circle": <StudyCircle onInvitesChange={setGroupInvites} />,
    progress,
    profile: profileView,
  }[view] || overview;
  const siteLinks: Array<[string, string]> = [["/", "Home"], ["/dashboard", "My dashboard"], ["/about", "About"], ["/features", "Features"], ["/resources", "Resources"], ["/faq", "FAQ"]];
  const collapsed = sidebarCollapsed;
  const bell = (
    <NotificationBell
      ready={loaded}
      onOpenView={go}
      readRecords={notificationReads}
      onMarkRead={markNotificationsRead}
      contestHistory={histories.contest}
      mockHistory={histories.mock}
      groupInvites={groupInvites}
      writtenSolutions={writtenSolutions}
      registered={registered}
      planTasks={planTasks}
      completed={completed}
      mistakes={mistakes}
      streak={stats.streak}
      todayCount={stats.todayCount}
      examDays={examDays}
    />
  );
  const brand = (hideLabel) => <Link href="/" className="flex min-w-0 items-center gap-3" aria-label="JEE Compass home">
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#a897ff] to-[#6edcdb] font-extrabold text-[#1c2140]">J</span>
    <span className={`text-base font-extrabold tracking-tight text-[#1d2945] ${hideLabel ? "lg:hidden" : ""}`}>JEE<span className="ml-0.5 block text-[8px] tracking-[.25em] text-[#808aa8]">COMPASS</span></span>
  </Link>;

  return <div className="dashboard-theme min-h-screen overflow-x-clip bg-[#f7f8fc]">
    <header className={`fixed inset-x-0 top-0 z-30 flex h-16 items-center gap-2 border-b border-[#e4e8f1] bg-white/95 px-3 backdrop-blur transition-[left] duration-200 sm:gap-3 sm:px-5 lg:px-8 ${collapsed ? "lg:left-16" : "lg:left-64"}`}>
      <button onClick={() => setMenuOpen(true)} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-[#34405b] hover:bg-[#f4f5fb] lg:hidden" aria-label="Open navigation"><Menu size={22} /></button>
      <div className="min-w-0 lg:hidden">{brand(false)}</div>
      <nav aria-label="Main navigation" className="hidden items-center gap-1 lg:ml-auto lg:flex">
        {siteLinks.map(([href, label]) => <Link key={href} href={href} className={`whitespace-nowrap rounded-lg px-2 py-2 text-sm font-semibold ${href === "/dashboard" ? "bg-[#eef0ff] text-[#263252]" : "text-[#64728d] hover:bg-[#f4f5fb]"}`}>{label}</Link>)}
      </nav>
      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-3">
        <span className="hidden text-xs text-[#8994aa] xl:block">{new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</span>
        <ThemeToggle className="!rounded-lg !border-[#e4e8f1]" />
        {bell}
        <button onClick={() => go("profile")} className="flex h-10 items-center gap-2 rounded-lg px-2 text-sm font-bold text-[#34405b] hover:bg-[#f4f5fb]" aria-label="My profile"><UserRound size={18} /><span className="hidden max-w-[9rem] truncate sm:inline lg:hidden xl:inline">{profile.name}</span></button>
      </div>
    </header>

    <aside aria-label="Workspace navigation" className={`fixed inset-y-0 left-0 z-40 flex h-[100dvh] w-[min(18rem,calc(100vw-1rem))] flex-col border-r border-[#e4e8f1] bg-white transition-all duration-200 lg:translate-x-0 ${collapsed ? "lg:w-16" : "lg:w-64"} ${menuOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"}`}>
      <div className={`flex h-16 shrink-0 items-center justify-between gap-2 border-b border-[#edf0f5] px-4 ${collapsed ? "lg:justify-center lg:px-0" : ""}`}>
        {brand(collapsed)}
        <button onClick={() => setMenuOpen(false)} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[#6d7891] hover:bg-[#f4f5fb] lg:hidden" aria-label="Close navigation"><X size={20} /></button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4">
        <div className="lg:hidden">
          <p className="px-3 text-[10px] font-extrabold tracking-[.18em] text-[#a0a8b9]">MAIN NAVIGATION</p>
          <nav aria-label="Main navigation" className="mb-5 mt-2 space-y-1">
            {siteLinks.map(([href, label]) => <Link key={href} href={href} onClick={() => setMenuOpen(false)} className={`block rounded-xl px-3 py-2.5 text-sm font-semibold ${href === "/dashboard" ? "bg-[#eef0ff] text-[#263252]" : "text-[#6d7891] hover:bg-[#f7f8fc]"}`}>{label}</Link>)}
          </nav>
        </div>
        <p className={`px-3 text-[10px] font-extrabold tracking-[.18em] text-[#a0a8b9] ${collapsed ? "lg:hidden" : ""}`}>YOUR WORKSPACE</p>
        <nav aria-label="Workspace" className="mt-2 space-y-4">
          {navGroups.map((group) => <section key={group.label}>
            <p className={`mb-1 px-3 text-[10px] font-extrabold tracking-[.14em] text-[#a0a8b9] ${collapsed ? "lg:hidden" : ""}`}>{group.label}</p>
            <div className="space-y-1">
              {group.items.map(([id, label, Icon]) => <button key={id} onClick={() => go(id)} title={label} aria-current={view === id ? "page" : undefined} className={`flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-bold ${collapsed ? "lg:justify-center lg:px-0" : ""} ${view === id ? "bg-[#f0edff] text-[#5e4bc1]" : "text-[#6d7891] hover:bg-[#f7f8fc]"}`}>
                <Icon className="shrink-0" size={18} />
                <span className={`min-w-0 flex-1 truncate ${collapsed ? "lg:hidden" : ""}`}>{label}</span>
                {id === "live-sessions" && <small className={`shrink-0 whitespace-nowrap text-[9px] font-extrabold text-[#a0a8b9] ${collapsed ? "lg:hidden" : ""}`}>PLANNING</small>}
              </button>)}
            </div>
          </section>)}
        </nav>
      </div>

      <div className="shrink-0 space-y-1 border-t border-[#edf0f5] p-3">
        <button onClick={() => setSidebarCollapsed((value) => !value)} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} className={`hidden w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold text-[#6d7891] hover:bg-[#f0edff] lg:flex ${collapsed ? "lg:justify-center lg:px-0" : ""}`}>
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}<span className={collapsed ? "lg:hidden" : ""}>Collapse</span>
        </button>
        <button onClick={logOut} title="Log out" className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold text-[#7b879e] hover:text-[#bd5050] ${collapsed ? "lg:justify-center lg:px-0" : ""}`}>
          <LogOut size={18} className="shrink-0" /><span className={collapsed ? "lg:hidden" : ""}>Log out</span>
        </button>
      </div>
    </aside>
    {menuOpen && <button aria-label="Close menu overlay" onClick={() => setMenuOpen(false)} className="fixed inset-0 z-[35] bg-[#18223c]/30 lg:hidden" />}

    <main className={`min-h-screen min-w-0 pt-16 transition-[padding] duration-200 ${collapsed ? "lg:pl-16" : "lg:pl-64"}`}>
      <nav aria-label="Dashboard navigation" className="sticky top-16 z-20 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-b border-[#e4e8f1] bg-white px-3 py-2 sm:px-5 lg:hidden">
        {navItems.map(([id, label, Icon]) => <button key={id} onClick={() => go(id)} aria-current={view === id ? "page" : undefined} className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-bold ${view === id ? "bg-[#f0edff] text-[#5e4bc1]" : "text-[#6d7891]"}`}><Icon size={15} />{label}</button>)}
      </nav>
      <div className="mx-auto min-w-0 max-w-[1180px] px-4 py-6 sm:px-5 lg:mx-0 lg:max-w-none lg:px-8 lg:py-7">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-[#7c879e]">Your focused preparation workspace</p><span className="rounded-full bg-[#f0edff] px-3 py-1 text-xs font-bold text-[#6553c4]">{viewLabel}</span></div>
        {loaded && !hasStudyPreferences && view !== "profile" && view !== "study-plan" && <Card className="mb-5 flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-[#59647d]">Add your exam and study preferences to personalize your study plan.</p><Button variant="soft" onClick={() => go("profile")}>Complete profile</Button></Card>}
        {content}
      </div>
    </main>
  </div>;
}

export default function Dashboard() { return <DashboardApp />; }
