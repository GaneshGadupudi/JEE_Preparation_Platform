"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import QuestionRichText from "@/components/QuestionRichText";

type PyqQuestion = {
  id: string | number;
  source: "daily" | "pyq";
  type: "NUMERIC" | "MCQ" | "MULTI";
  subject: string;
  category?: string;
  chapter: string;
  topic?: string;
  exam?: string;
  year?: string | number;
  shift?: string;
  text: string;
  imageUrl?: string;
  options: string[];
};

type AttemptResult = {
  answer: number | number[];
  correct: number[];
  numericAnswer: number | null;
  isCorrect: boolean;
  explanation: string;
};

type QuestionNavigation = {
  current: number;
  total: number;
  previousDisabled: boolean;
  nextDisabled: boolean;
  onPrevious: () => void;
  onNext: () => void;
};

// The correct answer is withheld until the student submits an answer.
export default function PyqQuestionCard({
  question,
  index,
  onAttempt,
  className = "",
  navigation,
}: {
  question: PyqQuestion;
  index: number;
  onAttempt?: (result: AttemptResult) => void;
  className?: string;
  navigation?: QuestionNavigation;
}) {
  const [draft, setDraft] = useState<string | number[]>(question.type === "NUMERIC" ? "" : []);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(answer: number | number[]) {
    setBusy(true);
    setError("");
    try {
      const isDailyQuestion = question.source === "daily";
      const response = await fetch(isDailyQuestion ? "/api/daily-practice/attempt" : "/api/pyq/attempt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isDailyQuestion
          ? { questionId: question.id, selectedOption: Number(answer), source: "daily" }
          : { questionId: question.id, answer }),
      });
      const data = await response.json();
      if (!response.ok) setError(data.error || "Unable to record your answer.");
      else {
        const attemptResult = isDailyQuestion
          ? { ...data, correct: [data.correctOption], numericAnswer: null, answer }
          : { ...data, answer };
        setResult(attemptResult);
        onAttempt?.(attemptResult);
      }
    } catch {
      setError("Unable to record your answer.");
    } finally {
      setBusy(false);
    }
  }

  const chosen = result ? [result.answer].flat().map(Number) : Array.isArray(draft) ? draft : [];
  const pick = (optionIndex: number) => question.type === "MCQ"
    ? submit(optionIndex)
    : setDraft((current) => Array.isArray(current)
      ? current.includes(optionIndex) ? current.filter((x) => x !== optionIndex) : [...current, optionIndex]
      : current);

  return <section className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[#e4e8f1] bg-white p-4 sm:p-5 lg:p-[25px] ${className}`}>
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-[10px] font-extrabold tracking-wide text-[#8994aa]">
        <span className="rounded-full bg-[#f0edff] px-2.5 py-1 text-[#6958d2]">{question.subject}</span>
        <span className="min-w-0 flex-1 break-words">{question.category ? `${question.category} · ` : ""}{question.chapter}{question.topic ? ` · ${question.topic}` : ""}</span>
        <span className="shrink-0">{question.exam || "Practice"}{question.year ? ` · ${question.year}` : ""}{question.shift ? ` · ${question.shift}` : ""}</span>
      </div>
      <p className="mt-4 whitespace-pre-wrap break-words text-sm font-bold leading-6 text-[#27314c] lg:text-[17.5px] lg:leading-[30px]"><QuestionRichText>{`${index + 1}. ${question.text}`}</QuestionRichText></p>
      {question.imageUrl && <img src={question.imageUrl} alt="Question figure" className="mt-3 max-h-64 max-w-full rounded-lg border border-[#e4e8f1] object-contain" />}
      {question.type === "NUMERIC"
        ? <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <input type="number" step="any" disabled={!!result} value={typeof draft === "string" ? draft : ""} onChange={(event) => setDraft(event.target.value)} placeholder="Enter your answer" className="w-full rounded-xl border border-[#dfe5ef] bg-[#fafbfe] p-3 text-sm sm:w-48" />
          {!result && <button type="button" disabled={busy || draft === ""} onClick={() => submit(Number(draft))} className="w-full rounded-xl bg-[#6366f1] px-4 py-3 text-xs font-bold text-white disabled:opacity-50 sm:w-auto">Submit</button>}
        </div>
        : <div className="mt-4 grid min-w-0 gap-2 sm:grid-cols-2">{question.options.map((option, optionIndex) => {
          const isCorrect = result?.correct.includes(optionIndex);
          const isWrongPick = result && !isCorrect && chosen.includes(optionIndex);
          const tone = isCorrect ? "border-[#66b99d] bg-[#e9f8f1] text-[#287e65]" : isWrongPick ? "border-[#dc8792] bg-[#fff0f2] text-[#bd4a5a]" : !result && chosen.includes(optionIndex) ? "border-[#a89bea] bg-[#f0edff] text-[#46516b]" : "border-[#e4e8f1] text-[#46516b] hover:border-[#a89bea] hover:bg-[#faf9ff]";
          return <button key={optionIndex} type="button" disabled={!!result || busy} onClick={() => pick(optionIndex)} className={`min-w-0 rounded-xl border p-3 text-left text-xs font-semibold transition lg:p-[15px] lg:text-[15px] ${tone}`}><span className="mr-2 text-[#8994aa]">{String.fromCharCode(65 + optionIndex)}.</span><QuestionRichText>{option}</QuestionRichText></button>;
        })}</div>}
      {question.type === "MULTI" && !result && <button type="button" disabled={busy || !Array.isArray(draft) || !draft.length} onClick={() => submit(Array.isArray(draft) ? draft : [])} className="mt-3 w-full rounded-xl bg-[#6366f1] px-4 py-2 text-xs font-bold text-white disabled:opacity-50 sm:w-auto">Submit (more than one option may be correct)</button>}
      {error && <p className="mt-3 text-xs text-[#bd4a5a]">{error}</p>}
      {result && <p className={`mt-4 whitespace-pre-wrap rounded-xl p-3 text-xs leading-5 ${result.isCorrect ? "bg-[#e9f8f1] text-[#287e65]" : "bg-[#fff0f2] text-[#bd4a5a]"}`}><strong>{result.isCorrect ? "Correct. " : "Not quite. "}</strong>{question.type === "NUMERIC" && !result.isCorrect ? `The answer is ${result.numericAnswer}. ` : ""}<QuestionRichText>{result.explanation}</QuestionRichText></p>}
    </div>
    {navigation && navigation.total > 1 && <div className="mt-4 shrink-0 border-t border-[#edf0f5] pt-3">
      <div className="mb-2 flex items-center justify-between gap-3 text-[11px] font-bold text-[#73809b]">
        <span>Question {navigation.current} of {navigation.total}</span>
        <span>{Math.round((navigation.current / navigation.total) * 100)}% complete</span>
      </div>
      <div className="mb-3 h-1 overflow-hidden rounded-full bg-[#edf0f6]">
        <div className="h-full rounded-full bg-[#7564ed] transition-all" style={{ width: `${(navigation.current / navigation.total) * 100}%` }} />
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={navigation.previousDisabled} onClick={navigation.onPrevious} className="min-w-0 flex-1 rounded-xl border border-[#dfe3ef] bg-white px-2 py-2 text-xs font-bold text-[#34405b] transition hover:bg-[#f3f1ff] disabled:opacity-50">Previous</button>
        <button type="button" disabled={navigation.nextDisabled} onClick={navigation.onNext} className="inline-flex min-w-0 flex-1 items-center justify-center gap-1 rounded-xl bg-[#7564ed] px-2 py-2 text-xs font-bold text-white transition hover:bg-[#6655df] disabled:opacity-50">Next question <ChevronRight size={14} /></button>
      </div>
    </div>}
  </section>;
}
