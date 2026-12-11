"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, BookOpen, ChevronRight, Sigma } from "lucide-react";
import QuestionRichText from "@/components/QuestionRichText";
import LoadingExperience from "@/components/LoadingExperience";

const card = "rounded-2xl border border-[#e4e8f1] bg-white p-5";
const primary = "inline-flex items-center justify-center gap-2 rounded-xl bg-[#7564ed] px-5 py-3 text-sm font-bold text-white shadow-[0_8px_20px_rgba(117,100,237,.2)] hover:bg-[#6655df] disabled:cursor-not-allowed disabled:opacity-40";

export default function ChapterOverview({ task, chapterId, topicId, onBack, onPractice }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const targetId = topicId || chapterId;
    const targetType = topicId ? "topicId" : "chapterId";
    if (!Number.isInteger(Number(targetId)) || Number(targetId) <= 0) {
      setError("The chapter or topic could not be matched to the study database.");
      setLoading(false);
      return () => controller.abort();
    }

    setLoading(true);
    setError("");
    fetch(`/api/study-overviews?${targetType}=${encodeURIComponent(targetId)}${topicId && chapterId ? `&chapterId=${encodeURIComponent(chapterId)}` : ""}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load the chapter overview.");
        setData(result);
      })
      .catch((fetchError) => {
        if (fetchError.name !== "AbortError") setError(fetchError.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [chapterId, topicId]);

  return <div className="space-y-5">
    <button onClick={onBack} className="inline-flex items-center gap-2 text-sm font-bold text-[#6958d2]"><ArrowLeft size={16} /> Back to today&apos;s plan</button>
    <div>
      <p className="mb-2 text-[10px] font-extrabold tracking-[.18em] text-[#8993ac]">{task.subject?.toUpperCase()}{task.category ? ` · ${task.category.toUpperCase()}` : ""}</p>
      <h1 className="text-3xl font-extrabold text-[#18223c]">{task.chapter}</h1>
      {(task.topic || data?.topic) && <p className="mt-1 text-sm font-semibold text-[#73809b]">{task.topic || data.topic}</p>}
    </div>

    {loading && <LoadingExperience variant="resources" compact title="Building your chapter overview" description="Organizing key concepts, formulas, and revision points." />}
    {!loading && error && <section className={card} role="alert"><BookOpen className="text-[#7564ed]" /><h2 className="mt-3 text-lg font-extrabold text-[#27314c]">Overview unavailable</h2><p className="mt-2 text-sm leading-6 text-[#73809b]">{error}</p></section>}
    {data && <>
      <section className={card}><p className="text-[10px] font-extrabold tracking-[.16em] text-[#8993ac]">CHAPTER OVERVIEW</p><p className="mt-3 text-sm leading-7 text-[#46516c]"><QuestionRichText>{data.overview.overview}</QuestionRichText></p></section>
      <section className={card}><p className="text-[10px] font-extrabold tracking-[.16em] text-[#8993ac]">IMPORTANT CONCEPTS</p><ul className="mt-3 space-y-3">{data.overview.concepts.map((item) => <li key={item} className="flex gap-3 text-sm leading-6 text-[#46516c]"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#7564ed]" /><QuestionRichText>{item}</QuestionRichText></li>)}</ul></section>
      <section className={card}><div className="flex items-center gap-2"><Sigma size={16} className="text-[#7564ed]" /><p className="text-[10px] font-extrabold tracking-[.16em] text-[#8993ac]">KEY FORMULAS</p></div>
        {data.overview.formulas.length
          ? <div className="mt-3 divide-y divide-[#edf0f5]">{data.overview.formulas.map(({ name, expression }) => <div key={`${name}:${expression}`} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6"><span className="text-xs font-bold text-[#73809b]">{name}</span><QuestionRichText className="rounded-lg bg-[#f6f5ff] px-3 py-1.5 text-sm font-semibold text-[#34405b]">{expression}</QuestionRichText></div>)}</div>
          : <p className="mt-3 text-sm text-[#73809b]">No formulas are needed for this topic.</p>}
      </section>
      <section className={card}><p className="text-[10px] font-extrabold tracking-[.16em] text-[#8993ac]">POINTS TO REMEMBER</p><ul className="mt-3 space-y-3">{data.overview.keyPoints.map((item) => <li key={item} className="flex gap-3 text-sm leading-6 text-[#46516c]"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#7564ed]" /><QuestionRichText>{item}</QuestionRichText></li>)}</ul></section>
      <div className="flex justify-end border-t border-[#e4e8f1] pt-5"><button onClick={() => onPractice(data.overview)} className={primary}>Practice <ChevronRight size={17} /></button></div>
    </>}
  </div>;
}
