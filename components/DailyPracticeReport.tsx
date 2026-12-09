"use client";

import { ArrowLeft, Award, BookOpen, Check, Clock3, Gauge, Target, TrendingUp, X } from "lucide-react";

const card = "rounded-2xl border border-[#e4e8f1] bg-white p-5";
const SUBJECT_COLORS = {
  Physics: { bar: "bg-[#4b8ee8]", text: "text-[#3f75bd]" },
  Chemistry: { bar: "bg-[#8b6fe8]", text: "text-[#7055c7]" },
  Mathematics: { bar: "bg-[#25a58b]", text: "text-[#228b78]" },
};

function displayPercent(value) {
  return value === null ? "—" : `${value}%`;
}

function displayTime(milliseconds) {
  if (milliseconds === null || milliseconds === undefined) return "—";
  const seconds = Math.round(milliseconds / 1000);
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
}

function displayMarks(value) {
  return value < 0 ? `−${Math.abs(value)}` : String(value);
}

function SubjectBreakdown({ subject }) {
  const colors = SUBJECT_COLORS[subject.subject];
  const correctWidth = subject.total ? (subject.correct / subject.total) * 100 : 0;
  const wrongWidth = subject.total ? (subject.wrong / subject.total) * 100 : 0;
  const unansweredWidth = subject.total ? (subject.unanswered / subject.total) * 100 : 0;

  return <div className="space-y-2">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <span className={`font-bold ${colors.text}`}>{subject.subject}</span>
      <span className="text-sm font-extrabold text-[#27314c]">{displayMarks(subject.marks)} / {subject.maximumMarks} marks</span>
    </div>
    <div className="flex h-3 overflow-hidden rounded-full bg-[#edf0f6]" role="img" aria-label={`${subject.subject}: ${subject.correct} correct, ${subject.wrong} incorrect, ${subject.unanswered} unanswered`}>
      {correctWidth > 0 && <span className="bg-[#2eaa86]" style={{ width: `${correctWidth}%` }} />}
      {wrongWidth > 0 && <span className="bg-[#e16a78]" style={{ width: `${wrongWidth}%` }} />}
      {unansweredWidth > 0 && <span className="bg-[#cbd2df]" style={{ width: `${unansweredWidth}%` }} />}
    </div>
    <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-[11px] text-[#73809b]">
      <span>{subject.correct} correct · {subject.wrong} incorrect · {subject.unanswered} unanswered</span>
      <span>{displayPercent(subject.accuracy)} observed accuracy</span>
    </div>
  </div>;
}

export default function DailyPracticeReport({ report, practiceDate, onReturn, onViewQuestions }) {
  return <div className="space-y-5">
    <button onClick={onReturn} className="inline-flex items-center gap-2 text-sm font-bold text-[#6958d2]"><ArrowLeft size={16} /> Back to dashboard</button>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="mb-2 text-[10px] font-extrabold tracking-[.18em] text-[#8993ac]">DAILY PRACTICE · PERFORMANCE</p>
        <h1 className="text-3xl font-extrabold text-[#18223c]">Your performance report</h1>
        <p className="mt-2 text-sm text-[#73809b]">{practiceDate ? `Question set for ${practiceDate}. ` : ""}JEE Main marking: +4 correct, −1 incorrect, 0 unanswered.</p>
      </div>
      <button onClick={onViewQuestions} className="inline-flex items-center gap-2 rounded-xl border border-[#dfe3ef] bg-white px-4 py-2.5 text-sm font-bold text-[#34405b] hover:bg-[#f3f1ff]"><BookOpen size={16} /> View Questions</button>
    </div>

    <section className="grid gap-4 rounded-2xl border border-[#dcd8fb] bg-gradient-to-r from-[#f2efff] via-white to-[#f4fbff] p-5 sm:grid-cols-[1fr_auto] sm:items-center">
      <div>
        <p className="text-[10px] font-extrabold tracking-[.16em] text-[#8175bd]">TOTAL JEE MAIN MARKS</p>
        <div className="mt-1 flex items-baseline gap-2"><strong className="text-5xl font-extrabold text-[#282354]">{displayMarks(report.marks)}</strong><span className="text-lg font-bold text-[#8994aa]">/ {report.maximumMarks}</span></div>
        <p className="mt-2 text-xs text-[#73809b]">{report.attempted} attempted of {report.total} questions · marks are calculated only from recorded answers.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:min-w-64">
        <div className="rounded-xl bg-white/80 p-3"><span className="flex items-center gap-1.5 text-[10px] font-bold text-[#2e987c]"><Check size={13} /> CORRECT</span><strong className="mt-1 block text-2xl text-[#27314c]">{report.correct}</strong></div>
        <div className="rounded-xl bg-white/80 p-3"><span className="flex items-center gap-1.5 text-[10px] font-bold text-[#c7586d]"><X size={13} /> INCORRECT</span><strong className="mt-1 block text-2xl text-[#27314c]">{report.wrong}</strong></div>
        <div className="rounded-xl bg-white/80 p-3"><span className="text-[10px] font-bold text-[#73809b]">UNANSWERED</span><strong className="mt-1 block text-2xl text-[#27314c]">{report.unanswered}</strong></div>
        <div className="rounded-xl bg-white/80 p-3"><span className="text-[10px] font-bold text-[#73809b]">ACCURACY</span><strong className="mt-1 block text-2xl text-[#27314c]">{displayPercent(report.accuracy)}</strong></div>
      </div>
    </section>

    <div className="grid gap-4 lg:grid-cols-2">
      <section className={card}>
        <div className="flex items-center gap-2"><Award size={17} className="text-[#7564ed]" /><h2 className="text-sm font-extrabold text-[#27314c]">Subject-wise score</h2></div>
        <div className="mt-5 space-y-5">{report.subjectResults.map((subject) => <SubjectBreakdown key={subject.subject} subject={subject} />)}</div>
        <div className="mt-5 flex flex-wrap gap-4 border-t border-[#edf0f5] pt-4 text-[10px] font-semibold text-[#73809b]">
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-[#2eaa86]" /> Correct</span>
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-[#e16a78]" /> Incorrect</span>
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-[#cbd2df]" /> Unanswered</span>
        </div>
      </section>

      <section className={card}>
        <div className="flex items-center gap-2"><Target size={17} className="text-[#7564ed]" /><h2 className="text-sm font-extrabold text-[#27314c]">Subject strength index</h2></div>
        <p className="mt-1 text-xs leading-5 text-[#8994aa]">Observed accuracy in this set only—not a prediction of overall subject ability.</p>
        <div className="mt-5 space-y-4">{report.subjectResults.map((subject) => {
          const colors = SUBJECT_COLORS[subject.subject];
          return <div key={subject.subject}>
            <div className="mb-1.5 flex justify-between text-xs"><span className="font-bold text-[#46516c]">{subject.subject}</span><span className="font-semibold text-[#73809b]">{displayPercent(subject.accuracy)} · {subject.attempted}/{subject.total} attempted</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-[#edf0f6]"><div className={`h-full rounded-full ${colors.bar}`} style={{ width: `${subject.accuracy ?? 0}%` }} /></div>
          </div>;
        })}</div>
        <div className="mt-5 grid gap-3 border-t border-[#edf0f5] pt-4 sm:grid-cols-2">
          <div className="rounded-xl bg-[#f7f6ff] p-3"><span className="text-[10px] font-bold text-[#8993ac]">HIGHEST OBSERVED</span><strong className="mt-1 block text-sm text-[#46516c]">{report.subjectStrength.highest ? `${report.subjectStrength.highest.subject} · ${report.subjectStrength.highest.accuracy}%` : "Not enough answers"}</strong></div>
          <div className="rounded-xl bg-[#fff7f2] p-3"><span className="text-[10px] font-bold text-[#8993ac]">LOWEST OBSERVED</span><strong className="mt-1 block text-sm text-[#46516c]">{report.subjectStrength.lowest ? `${report.subjectStrength.lowest.subject} · ${report.subjectStrength.lowest.accuracy}%` : report.subjectStrength.tied ? "Subjects are tied" : "Not enough comparison data"}</strong></div>
        </div>
      </section>
    </div>

    <div className="grid gap-4 lg:grid-cols-3">
      <section className={card}>
        <div className="flex items-center gap-2"><Gauge size={17} className="text-[#7564ed]" /><h2 className="text-sm font-extrabold text-[#27314c]">Consistency score</h2></div>
        <strong className="mt-3 block text-3xl text-[#27314c]">{report.consistencyScore === null ? "—" : `${report.consistencyScore}%`}</strong>
        <p className="mt-1 text-xs leading-5 text-[#8994aa]">{report.consistencyScore === null ? "Answer at least one question in each subject to compare subject balance." : "Higher means observed subject accuracies were more even. It does not measure overall correctness."}</p>
      </section>
      <section className={card}>
        <div className="flex items-center gap-2"><Clock3 size={17} className="text-[#7564ed]" /><h2 className="text-sm font-extrabold text-[#27314c]">Time efficiency</h2></div>
        <strong className="mt-3 block text-3xl text-[#27314c]">{displayTime(report.averageTimeMs)}</strong>
        <p className="mt-1 text-xs leading-5 text-[#8994aa]">Average active time per answered question · {report.timedQuestions} timed</p>
      </section>
      <section className={card}>
        <div className="flex items-center gap-2"><TrendingUp size={17} className="text-[#7564ed]" /><h2 className="text-sm font-extrabold text-[#27314c]">Speed vs. accuracy</h2></div>
        {report.correctAverageTimeMs !== null && report.wrongAverageTimeMs !== null
          ? <div className="mt-3 space-y-2 text-sm"><p className="flex justify-between"><span className="text-[#73809b]">Correct answers</span><strong className="text-[#27314c]">{displayTime(report.correctAverageTimeMs)} avg.</strong></p><p className="flex justify-between"><span className="text-[#73809b]">Incorrect answers</span><strong className="text-[#27314c]">{displayTime(report.wrongAverageTimeMs)} avg.</strong></p></div>
          : <p className="mt-3 text-xs leading-5 text-[#8994aa]">Not enough timed correct and incorrect answers to compare speed with accuracy yet.</p>}
      </section>
    </div>

    <div className="grid gap-4 lg:grid-cols-2">
      <section className={card}>
        <div className="flex items-center gap-2"><BookOpen size={17} className="text-[#7564ed]" /><h2 className="text-sm font-extrabold text-[#27314c]">Concepts to review</h2></div>
        {report.conceptsToReview.length
          ? <div className="mt-4 space-y-3">{report.conceptsToReview.slice(0, 5).map((item) => <div key={`${item.subject}:${item.chapter}:${item.concept}`} className="flex items-center justify-between gap-3 rounded-xl bg-[#fff7f2] p-3"><span className="min-w-0"><strong className="block truncate text-xs text-[#46516c]">{item.concept}</strong><small className="text-[10px] text-[#8994aa]">{item.subject} · {item.chapter}</small></span><span className="shrink-0 text-[10px] font-bold text-[#bd5d69]">{item.wrong} wrong · {item.unanswered} skipped</span></div>)}</div>
          : <p className="mt-3 text-sm leading-6 text-[#73809b]">No incorrect or unanswered concepts in this set. A nine-question sample is not enough to conclude mastery.</p>}
      </section>
      <section className={card}>
        <div className="flex items-center gap-2"><TrendingUp size={17} className="text-[#7564ed]" /><h2 className="text-sm font-extrabold text-[#27314c]">Progress tracker</h2></div>
        {report.previousSessions.length
          ? <>
            <div className="mt-4 flex h-28 items-end justify-around gap-3 border-b border-[#e4e8f1] px-2">
              {[...report.previousSessions].reverse().map((session) => <div key={session.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span className="text-[10px] font-bold text-[#59647d]">{displayPercent(session.accuracy)}</span>
                <div className="w-full max-w-10 rounded-t-md bg-[#b7aef4]" style={{ height: `${Math.max(4, session.accuracy || 0)}%` }} title={`${session.attempted} recorded answers`} />
                <span className="mb-[-18px] mt-1 text-[9px] text-[#8994aa]">{session.date.slice(5)}</span>
              </div>)}
              <div className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span className="text-[10px] font-extrabold text-[#59647d]">{displayPercent(report.accuracy)}</span>
                <div className="w-full max-w-10 rounded-t-md bg-[#7564ed]" style={{ height: `${Math.max(4, report.accuracy || 0)}%` }} title={`${report.attempted} answers in this set`} />
                <span className="mb-[-18px] mt-1 text-[9px] font-bold text-[#6958d2]">Today</span>
              </div>
            </div>
            <p className="mt-7 text-xs text-[#73809b]">
              {report.accuracyChange === null ? "Current accuracy is shown alongside earlier recorded practice dates." : `${report.accuracyChange >= 0 ? "+" : "−"}${Math.abs(report.accuracyChange)} percentage points vs. the previous recorded practice date.`}
            </p>
            <p className="mt-1 text-[10px] leading-5 text-[#8994aa]">History counts distinct answered questions by date. Past unanswered questions were not recorded.</p>
          </>
          : <p className="mt-3 text-sm leading-6 text-[#73809b]">This is your first recorded Daily Practice session. Future reports will show your observed accuracy trend.</p>}
      </section>
    </div>

    <section className="rounded-2xl border border-[#dce9e5] bg-[#f3fbf8] p-5">
      <p className="text-[10px] font-extrabold tracking-[.16em] text-[#438c79]">PERSONALIZED NEXT STEPS</p>
      <ul className="mt-3 space-y-2">{report.recommendations.map((recommendation) => <li key={recommendation} className="flex gap-2 text-sm leading-6 text-[#46516c]"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2eaa86]" />{recommendation}</li>)}</ul>
      <p className="mt-3 border-t border-[#deeee8] pt-3 text-[10px] leading-5 text-[#72877f]">All insights describe this practice set and recorded answer history only; they are not predictions of exam performance.</p>
    </section>

    <div className="flex justify-end"><button onClick={onReturn} className="inline-flex items-center gap-2 rounded-xl bg-[#7564ed] px-5 py-3 text-sm font-bold text-white hover:bg-[#6655df]">Done <ArrowLeft size={16} className="rotate-180" /></button></div>
  </div>;
}
