"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AdminHeader from "@/components/AdminHeader";
import MentorHeader from "@/components/MentorHeader";
import LoadingExperience from "@/components/LoadingExperience";
import QuestionRichText from "@/components/QuestionRichText";
import ResponsiveSelect from "@/components/ResponsiveSelect";

const STATUSES = ["PendingReview", "Approved", "Published", "Rejected"];
const STATUS_LABELS = { PendingReview: "Pending review", Approved: "Approved", Published: "Published", Rejected: "Rejected" };
const MAX_GENERATION_COUNT = 10;
const field = "mt-1 w-full rounded-xl border border-[#dfe5ef] bg-[#fafbfe] p-2.5 text-sm";
const label = "block text-xs font-bold text-[#46516b]";
const button = "rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50";

function failureMessage(result, fallback) {
  return {
    error: true,
    text: typeof result?.error === "string" ? result.error : fallback,
    details: typeof result?.technicalExplanation === "string" ? result.technicalExplanation : "",
  };
}

export default function DailyPracticeManager({ mode = "admin" }: { mode?: "admin" | "mentor" }) {
  const isMentor = mode === "mentor";
  const apiBase = isMentor ? "/api/mentor/daily-practice" : "/api/admin/daily-practice";
  const [access, setAccess] = useState("loading");
  const [status, setStatus] = useState("PendingReview");
  const [data, setData] = useState({ questions: [], counts: {} as Record<string, number>, taxonomy: [], subtopics: [], total: 0, subject: "" });
  const [page, setPage] = useState(1);
  const [publishedChapterId, setPublishedChapterId] = useState("");
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<number[]>([]);
  const [editing, setEditing] = useState(null);
  const editorRef = useRef(null);
  const [topicId, setTopicId] = useState("");
  const [subtopic, setSubtopic] = useState("");
  const [count, setCount] = useState("5");
  const [difficulty, setDifficulty] = useState("any");
  const [targetExam, setTargetExam] = useState("JEE Main");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const countValue = /^\d+$/.test(count) ? Number(count) : NaN;
  const countError = !Number.isSafeInteger(countValue) || countValue < 1 || countValue > MAX_GENERATION_COUNT
    ? `Enter a positive whole number from 1 to ${MAX_GENERATION_COUNT}.`
    : "";

  const load = useCallback(async (nextStatus, nextPage = page) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 60000);
    try {
      const params = new URLSearchParams({ status: nextStatus, page: String(nextPage) });
      if (nextStatus === "Published" && !isMentor && publishedChapterId) params.set("chapterId", publishedChapterId);
      const response = await fetch(`${apiBase}?${params}`, { signal: controller.signal });
      if (response.status === 401 || response.status === 403) {
        setAccess("denied");
        return;
      }
      const result = await response.json();
      if (!response.ok) {
        setMessage(failureMessage(result, "Unable to load questions."));
        setAccess((current) => current === "ok" ? "ok" : "error");
        return;
      }
      setData(result);
      setMessage(null);
      setAccess("ok");
    } catch (error) {
      setMessage({
        error: true,
        text: error.name === "AbortError"
          ? "The Daily Practice request exceeded 60 seconds. The server may still be processing it; check the server logs before retrying."
          : "Unable to reach the Daily Practice service. Check the server and try again.",
      });
      setAccess((current) => current === "ok" ? "ok" : "error");
    } finally {
      clearTimeout(timeoutId);
    }
  }, [apiBase, isMentor, page, publishedChapterId]);

  useEffect(() => { load(status); }, [load, status, page]);
  useEffect(() => {
    if (editing?.id != null) editorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [editing?.id]);

  const topics = useMemo(() => data.taxonomy.flatMap((subject) =>
    subject.chapters.flatMap((chapter) => chapter.topics.map((topic) => ({
      ...topic,
      subject: subject.name,
      category: chapter.category,
      chapter: chapter.name,
      label: `${subject.name} › ${chapter.category} › ${chapter.name} › ${topic.name}`,
    })))), [data.taxonomy]);
  const chapters = useMemo(() => data.taxonomy.flatMap((subject) => subject.chapters.map((chapter) => ({
    id: chapter.id,
    label: `${subject.name} › ${chapter.category ? `${chapter.category} › ` : ""}${chapter.name}`,
  }))), [data.taxonomy]);

  async function runAction(url, method, body, successText) {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) {
        const failure = failureMessage(result, "Request failed.");
        failure.text = [failure.text, ...(result.problems || [])].join(" • ");
        setMessage(failure);
      } else {
        setEditing(null);
        setMessage({ text: successText });
        await load(status);
      }
    } catch {
      setMessage({ error: true, text: "Request failed. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  async function saveQuestion(question, solutionImage, clearSolutionImage) {
    setBusy(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append("question", JSON.stringify(question));
      if (solutionImage) formData.append("solutionImage", solutionImage);
      if (clearSolutionImage) formData.append("clearSolutionImage", "true");
      const response = await fetch(`${apiBase}/${question.id}`, {
        method: "PUT",
        body: formData,
      });
      const result = await response.json();
      if (!response.ok) {
        const failure = failureMessage(result, "Unable to save question.");
        failure.text = [failure.text, ...(result.problems || [])].join(" • ");
        setMessage(failure);
      } else {
        setEditing(null);
        setMessage({ text: "Saved for re-review." });
        await load(status);
      }
    } catch {
      setMessage({ error: true, text: "Request failed. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  async function publishApproved() {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(apiBase, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "publish-approved" }),
      });
      const result = await response.json();
      if (!response.ok) {
        setMessage(failureMessage(result, "Unable to publish approved questions."));
      } else {
        setEditing(null);
        setMessage({ text: `${result.publishedCount} approved question${result.publishedCount === 1 ? "" : "s"} published.` });
        await load(status);
      }
    } catch {
      setMessage({ error: true, text: "Request failed. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  async function deleteSelectedQuestions() {
    const ids = selectedQuestionIds;
    if (!ids.length || isMentor) return;
    const questionLabel = ids.length === 1 ? "this question" : `these ${ids.length} questions`;
    if (!window.confirm(`Permanently delete ${questionLabel}? Associated student attempt records will also be deleted. This cannot be undone.`)) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(apiBase, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const result = await response.json();
      if (!response.ok) {
        setMessage(failureMessage(result, "Unable to delete published questions."));
        return;
      }
      if (!Number.isSafeInteger(result?.deletedCount) || result.deletedCount !== ids.length) {
        await load(status);
        setMessage({ error: true, text: "The delete service returned an unexpected confirmation. Refresh the published list to verify the result." });
        return;
      }
      setSelectedQuestionIds([]);
      const remainingTotal = Math.max(0, data.total - result.deletedCount);
      const lastPage = Math.max(1, Math.ceil(remainingTotal / 50));
      const nextPage = Math.min(page, lastPage);
      if (nextPage !== page) setPage(nextPage);
      else await load(status, nextPage);
      setMessage({ text: `${result.deletedCount} published question${result.deletedCount === 1 ? "" : "s"} deleted.` });
    } catch {
      await load(status);
      setMessage({ error: true, text: "Could not confirm whether question deletion completed. Refresh the published list before retrying." });
    } finally {
      setBusy(false);
    }
  }

  async function generate() {
    if (!topicId) return setMessage({ error: true, text: "Choose a topic first." });
    if (countError) return setMessage({ error: true, text: countError });
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`${apiBase}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topicId: Number(topicId),
          subtopic,
          count: countValue,
          difficulty: difficulty === "any" ? null : Number(difficulty),
          targetExam,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!result || typeof result !== "object" || Array.isArray(result)) {
        setMessage({
          error: true,
          text: response.ok
            ? "The generation service returned an unexpected confirmation. Refresh Pending review to check for saved questions before retrying."
            : `Question generation failed (HTTP ${response.status}) and returned an unreadable error response.`,
        });
        return;
      }
      if (!response.ok) {
        setMessage(failureMessage(result, "Question generation failed."));
        return;
      }
      if (!Number.isSafeInteger(result.generated) || result.generated < 1 ||
        !Array.isArray(result.ids) || result.ids.length !== result.generated ||
        typeof result.generationBatchId !== "string" || !result.generationBatchId) {
        setMessage({
          error: true,
          text: "The generation service returned an unexpected confirmation. Refresh Pending review to check for saved questions before retrying.",
        });
        return;
      }
      setMessage({ text: `${result.generated} question${result.generated === 1 ? "" : "s"} generated as pending review.` });
      const filterChanged = page !== 1 || status !== "PendingReview";
      setPage(1);
      setStatus("PendingReview");
      if (!filterChanged) await load("PendingReview", 1);
    } catch {
      setMessage({
        error: true,
        text: "Could not confirm whether question generation completed. Refresh Pending review and check for saved questions before retrying.",
      });
    } finally {
      setBusy(false);
    }
  }

  if (access === "loading") return <LoadingExperience variant={isMentor ? "mentor" : "admin"} title="Loading daily practice management" description="Checking access and preparing the question review queue." />;
  if (access === "denied") return <main className="grid min-h-screen place-items-center bg-[#f7f8fc] p-6"><section className="max-w-md rounded-2xl border border-[#e4e8f1] bg-white p-8 text-center"><h1 className="text-2xl font-extrabold text-[#18223c]">{isMentor ? "Mentor access required" : "Admin only"}</h1><p className="mt-3 text-sm text-[#73809b]">{isMentor ? "Sign in with an approved mentor account with one assigned subject to manage its questions." : "Log in with the admin account to manage Daily Practice questions."}</p><Link href="/login" className="mt-6 inline-flex rounded-xl bg-[#6366f1] px-5 py-3 text-sm font-bold text-white">Go to login</Link></section></main>;
  if (access === "error") return (
    <main className="grid min-h-screen place-items-center bg-[#f7f8fc] p-6">
      <section className="max-w-md rounded-2xl border border-[#e4e8f1] bg-white p-8 text-center">
        <h1 className="text-2xl font-extrabold text-[#18223c]">Daily Practice did not load</h1>
        <div role="alert" className="mt-3 space-y-2 text-sm text-[#bd4a5a]">
          <p>{message?.text || "Unable to load questions."}</p>
          {message?.details && <p className="text-left text-xs leading-5">{message.details}</p>}
        </div>
        <button className="mt-6 rounded-xl bg-[#6366f1] px-5 py-3 text-sm font-bold text-white" onClick={() => { setMessage(null); setAccess("loading"); load(status); }}>Try again</button>
      </section>
    </main>
  );

  return (
    <div className="min-h-screen bg-[#f7f8fc] antialiased">
      {isMentor ? <MentorHeader currentTab="questions" /> : <AdminHeader currentTab="daily-practice" />}
      <main className="p-4 sm:p-8">
        <div className="mx-auto max-w-5xl space-y-5">
          <div>
            <p className="text-[10px] font-extrabold tracking-[.18em] text-[#8993ac]">AI QUESTION BANK</p>
            <h1 className="text-3xl font-extrabold text-[#18223c]">{isMentor ? "Generate and verify questions" : "Daily Practice review"}</h1>
            <p className="mt-1 text-sm text-[#73809b]">{isMentor
              ? `Generate questions only for ${data.subject || "your assigned subject"}, review and verify them, then publish for students.`
              : "Generated questions stay private until an admin reviews, approves, and publishes them. PYQs are managed separately."}</p>
          </div>

          <section className="space-y-4 rounded-2xl border border-[#dcd8fb] bg-white p-5">
            <h2 className="text-lg font-extrabold text-[#18223c]">Generate questions</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={label}>Curriculum topic
                <ResponsiveSelect
                  className={field}
                  value={topicId}
                  onChange={(value) => { setTopicId(value); setSubtopic(""); }}
                  placeholder="Select a topic"
                  ariaLabel="Curriculum topic"
                  options={[{ value: "", label: "Select a topic" }, ...topics.map((topic) => ({ value: String(topic.id), label: topic.label }))]}
                />
              </label>
              <label className={label}>Subtopic (optional)
                <ResponsiveSelect
                  className={field}
                  allowCustom
                  value={subtopic}
                  onChange={setSubtopic}
                  maxLength={150}
                  placeholder="e.g. Kirchhoff's laws"
                  ariaLabel="Subtopic (optional)"
                  options={data.subtopics.filter((item) => item.topicId === Number(topicId)).map((item) => ({ value: item.name, label: item.name }))}
                />
              </label>
              <label className={label}>Number of questions
                <input className={field} type="number" inputMode="numeric" min="1" max={MAX_GENERATION_COUNT} step="1"
                  value={count} onChange={(event) => setCount(event.target.value)} aria-invalid={Boolean(countError)}
                  aria-describedby="generation-count-help" />
                <span id="generation-count-help" className={`mt-1 block text-xs ${countError ? "text-[#bd4a5a]" : "text-[#73809b]"}`}>
                  {countError || `Enter any whole number from 1 to ${MAX_GENERATION_COUNT}.`}
                </span>
              </label>
              <label className={label}>Difficulty
                <ResponsiveSelect className={field} value={difficulty} onChange={setDifficulty} ariaLabel="Difficulty" options={[
                  { value: "any", label: "Mixed" }, { value: "1", label: "Easy" }, { value: "2", label: "Medium" }, { value: "3", label: "Hard" },
                ]} />
              </label>
              <label className={label}>Target exam
                <ResponsiveSelect className={field} value={targetExam} onChange={setTargetExam} ariaLabel="Target exam" options={[
                  { value: "JEE Main", label: "JEE Main" }, { value: "JEE Advanced", label: "JEE Advanced" },
                ]} />
              </label>
            </div>
            <button disabled={busy || !topicId || Boolean(countError)} className={`${button} bg-[#6366f1] text-white`} onClick={generate}>{busy ? "Working..." : "Generate as pending review"}</button>
          </section>

          {message && <div role={message.error ? "alert" : "status"} className={`space-y-1 rounded-xl p-3 text-sm ${message.error ? "bg-[#fff0f2] text-[#bd4a5a]" : "bg-[#e9f8f1] text-[#287e65]"}`}>
            <p>{message.text}</p>
            {message.details && <p className="text-xs leading-5">{message.details}</p>}
          </div>}

          <div className="flex flex-wrap gap-2">
            {STATUSES.map((item) => <button key={item} onClick={() => { setEditing(null); setSelectedQuestionIds([]); setPage(1); setStatus(item); }} className={`${button} ${status === item ? "bg-[#18223c] text-white" : "border border-[#dfe5ef] bg-white text-[#46516b]"}`}>{STATUS_LABELS[item]} ({data.counts[item] || 0})</button>)}
          </div>
          {!isMentor && status === "Published" && (
            <section className="flex flex-wrap items-end gap-3 rounded-xl border border-[#e4e8f1] bg-white p-4">
              <label className={`${label} min-w-[min(100%,20rem)] flex-1`}>Filter published questions by chapter
                <ResponsiveSelect
                  className={field}
                  value={publishedChapterId}
                  onChange={(value) => { setSelectedQuestionIds([]); setPage(1); setPublishedChapterId(value); }}
                  ariaLabel="Filter published questions by chapter"
                  options={[
                    { value: "", label: "All chapters" },
                    ...chapters.map((chapter) => ({ value: String(chapter.id), label: chapter.label })),
                  ]}
                />
              </label>
              <button
                disabled={busy || !selectedQuestionIds.length}
                className={`${button} bg-[#bd4a5a] text-white`}
                onClick={deleteSelectedQuestions}
              >
                {busy ? "Working..." : `Delete selected (${selectedQuestionIds.length})`}
              </button>
            </section>
          )}
          {status === "Approved" && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#c9e8dc] bg-[#f0faf5] p-4">
              <p className="text-sm text-[#46516b]">{data.counts.Approved || 0} approved question{data.counts.Approved === 1 ? "" : "s"} ready to publish.</p>
              <button
                disabled={busy || !data.counts.Approved}
                className={`${button} bg-[#287e65] text-white`}
                onClick={publishApproved}
              >
                {busy ? "Publishing..." : "Publish all approved"}
              </button>
            </div>
          )}

          {editing && (
            <div ref={editorRef}>
              <QuestionEditor
                key={editing.id}
                question={editing}
                topics={topics}
                subtopics={data.subtopics}
                busy={busy}
                onCancel={() => setEditing(null)}
                onSave={saveQuestion}
              />
            </div>
          )}

          <div className="space-y-3">
            {data.questions.map((question) => (
              <article key={question.id} className="space-y-3 rounded-2xl border border-[#e4e8f1] bg-white p-5">
                <div className="flex flex-wrap gap-2 text-[11px] font-bold text-[#6958d2]">
                  <span className="rounded-full bg-[#f0edff] px-2.5 py-1">{question.subject} › {question.category ? `${question.category} › ` : ""}{question.chapter} › {question.topic}{question.subtopic ? ` › ${question.subtopic}` : ""}</span>
                  <span className="rounded-full bg-[#f0edff] px-2.5 py-1">{["", "Easy", "Medium", "Hard"][question.difficulty]}</span>
                  {question.targetExam && <span className="rounded-full bg-[#f0edff] px-2.5 py-1">{question.targetExam}</span>}
                </div>
                <p className="whitespace-pre-wrap text-sm font-semibold text-[#18223c]"><QuestionRichText>{question.text}</QuestionRichText></p>
                <ol className="grid gap-2 text-sm sm:grid-cols-2">
                  {question.options.map((option, index) => <li key={index} className={option.isCorrect ? "font-bold text-[#287e65]" : "text-[#46516b]"}>
                    {String.fromCharCode(65 + index)}. <QuestionRichText>{option.text}</QuestionRichText>{option.isCorrect ? " ✓" : ""}
                    {option.explanation && <small className="mt-1 block whitespace-pre-wrap font-normal text-[#73809b]"><QuestionRichText>{option.explanation}</QuestionRichText></small>}
                  </li>)}
                </ol>
                <p className="whitespace-pre-wrap rounded-xl bg-[#f7f8fc] p-3 text-sm leading-6 text-[#46516b]"><strong>Correct explanation:</strong> <QuestionRichText>{question.explanation}</QuestionRichText></p>
                <p className="whitespace-pre-wrap rounded-xl bg-[#f4f1ff] p-3 text-sm leading-6 text-[#46516b]"><strong>Hint:</strong> <QuestionRichText>{question.hint || "Missing — add a hint before approval."}</QuestionRichText></p>
                <p className="text-xs text-[#73809b]">Generated by {question.aiModel || "AI"} · {question.status}</p>
                {question.status === "Rejected" && question.rejectionReason && <p className="text-xs text-[#bd4a5a]">Reason: {question.rejectionReason}</p>}
                <div className="flex flex-wrap gap-2">
                  {!isMentor && question.status === "Published" && <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#dfe5ef] px-3 py-2 text-sm font-bold text-[#46516b]">
                    <input
                      type="checkbox"
                      checked={selectedQuestionIds.includes(question.id)}
                      disabled={busy}
                      aria-label={`Select published question ${question.id} for deletion`}
                      onChange={() => setSelectedQuestionIds((current) => current.includes(question.id)
                        ? current.filter((id) => id !== question.id)
                        : [...current, question.id])}
                    />
                    Select
                  </label>}
                  <button
                    disabled={busy}
                    aria-pressed={editing?.id === question.id}
                    className={`${button} ${editing?.id === question.id ? "bg-[#f0edff] text-[#5e4bc1]" : "border border-[#dfe5ef] text-[#46516b]"}`}
                    onClick={() => setEditing(question)}
                  >
                    {editing?.id === question.id ? "Editing…" : "Edit"}
                  </button>
                  {question.status === "PendingReview" && <>
                    <button disabled={busy} className={`${button} bg-[#287e65] text-white`} onClick={() => runAction(`${apiBase}/${question.id}`, "POST", { action: "approve" }, "Approved. Publish it when ready.")}>Approve</button>
                    <button disabled={busy} className={`${button} border border-[#dc8792] text-[#bd4a5a]`} onClick={() => {
                      const reason = window.prompt("Optional rejection reason:");
                      if (reason !== null) runAction(`${apiBase}/${question.id}`, "POST", { action: "reject", rejectionReason: reason }, "Question rejected.");
                    }}>Reject</button>
                  </>}
                </div>
              </article>
            ))}
            {!data.questions.length && <p className="rounded-2xl border border-dashed border-[#dfe5ef] p-8 text-center text-sm text-[#73809b]">No {STATUS_LABELS[status].toLowerCase()} questions.</p>}
          </div>
          {data.total > 50 && <div className="flex items-center justify-between">
            <button disabled={page <= 1} className={`${button} border border-[#dfe5ef] bg-white text-[#46516b]`} onClick={() => { setSelectedQuestionIds([]); setPage((value) => value - 1); }}>Previous</button>
            <span className="text-xs text-[#73809b]">Page {page} of {Math.ceil(data.total / 50)}</span>
            <button disabled={page >= Math.ceil(data.total / 50)} className={`${button} border border-[#dfe5ef] bg-white text-[#46516b]`} onClick={() => { setSelectedQuestionIds([]); setPage((value) => value + 1); }}>Next</button>
          </div>}
        </div>
      </main>
    </div>
  );
}

function QuestionEditor({ question, topics, subtopics, busy, onCancel, onSave }) {
  const [draft, setDraft] = useState({
    ...question,
    difficulty: Number(question.difficulty),
    options: question.options.map((option) => ({ ...option })),
  });
  const [solutionImage, setSolutionImage] = useState(null);
  const [solutionImagePreview, setSolutionImagePreview] = useState(null);
  const [clearSolutionImage, setClearSolutionImage] = useState(false);
  const [solutionImageError, setSolutionImageError] = useState("");
  const update = (patch) => setDraft((current) => ({ ...current, ...patch }));
  const editOption = (index, patch) => update({ options: draft.options.map((option, optionIndex) => optionIndex === index ? { ...option, ...patch } : option) });
  useEffect(() => () => {
    if (solutionImagePreview?.startsWith("blob:")) URL.revokeObjectURL(solutionImagePreview);
  }, [solutionImagePreview]);

  const selectSolutionImage = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"].includes(file.type)) {
      setSolutionImageError("Upload a JPG, PNG, WEBP, GIF, HEIC, or HEIF image.");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setSolutionImageError("Solution photo exceeds the 15MB size limit.");
      return;
    }
    setSolutionImageError("");
    setSolutionImage(file);
    setSolutionImagePreview(URL.createObjectURL(file));
    setClearSolutionImage(false);
  };

  const removeSolutionImage = () => {
    setSolutionImage(null);
    setSolutionImagePreview(null);
    setClearSolutionImage(true);
    setSolutionImageError("");
  };

  return (
    <section className="space-y-3 rounded-2xl border-2 border-[#a89bea] bg-white p-5">
      <h2 className="text-lg font-extrabold text-[#18223c]">Edit question #{draft.id}</h2>
      <label className={label}>Topic
        <ResponsiveSelect
          className={field}
          value={draft.topicId}
          onChange={(value) => {
            const topic = topics.find((item) => item.id === Number(value));
            update({ topicId: Number(value), subtopic: "", subtopicId: null, chapter: topic?.chapter || draft.chapter, subject: topic?.subject || draft.subject, topic: topic?.name || "" });
          }}
          ariaLabel="Topic"
          options={topics.map((topic) => ({ value: String(topic.id), label: topic.label }))}
        />
      </label>
      <label className={label}>Subtopic
        <ResponsiveSelect
          className={field}
          allowCustom
          value={draft.subtopic || ""}
          onChange={(value) => update({ subtopic: value })}
          maxLength={150}
          placeholder="Search or enter a subtopic"
          ariaLabel="Subtopic"
          options={subtopics.filter((item) => item.topicId === Number(draft.topicId)).map((item) => ({ value: item.name, label: item.name }))}
        />
      </label>
      <MathEditorField title="Question" value={draft.text} rows={4} onChange={(text) => update({ text })} />
      {draft.options.map((option, index) => <div key={index} className="grid gap-2 sm:grid-cols-[auto_1fr_2fr]">
        <label className="flex items-center gap-2 text-xs font-bold"><input type="radio" name={`correct-${draft.id}`} checked={option.isCorrect} onChange={() => update({ options: draft.options.map((item, itemIndex) => ({ ...item, isCorrect: itemIndex === index })) })} /> Correct</label>
        <input className={field} value={option.text} onChange={(event) => editOption(index, { text: event.target.value })} aria-label={`Option ${index + 1}`} />
        <input className={field} value={option.explanation || ""} onChange={(event) => editOption(index, { explanation: event.target.value })} placeholder="Why this option is correct / incorrect" aria-label={`Option ${index + 1} explanation`} />
        <details className="text-xs text-[#73809b] sm:col-start-2">
          <summary className="cursor-pointer font-bold">Preview option math</summary>
          <div className="mt-1 whitespace-pre-wrap rounded-lg bg-[#f7f8fc] p-2"><QuestionRichText>{option.text}</QuestionRichText></div>
        </details>
        <details className="text-xs text-[#73809b] sm:col-start-3">
          <summary className="cursor-pointer font-bold">Preview explanation math</summary>
          <div className="mt-1 whitespace-pre-wrap rounded-lg bg-[#f7f8fc] p-2"><QuestionRichText>{option.explanation || ""}</QuestionRichText></div>
        </details>
      </div>)}
      <MathEditorField title="Correct-answer explanation" value={draft.explanation} rows={5} onChange={(explanation) => update({ explanation })} />
      <MathEditorField title="Hint (guide the first step; do not reveal the answer)" value={draft.hint || ""} rows={3} onChange={(hint) => update({ hint })} />
      <div className="space-y-2 rounded-xl border border-[#e4e8f1] bg-[#fafbfe] p-3">
        <p className="text-xs font-bold text-[#46516b]">Handwritten solution image</p>
        <p className="text-xs leading-5 text-[#73809b]">When saved and published, this image is shown instead of the written explanation. The text remains editable and is used if the image is removed.</p>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
          onChange={selectSolutionImage}
          aria-label="Upload handwritten solution image"
          className="block w-full text-xs text-[#59647d] file:mr-3 file:rounded-lg file:border-0 file:bg-[#f0edff] file:px-3 file:py-2 file:text-xs file:font-bold file:text-[#5e4bc1]"
        />
        {solutionImageError && <p role="alert" className="text-xs text-[#bd4a5a]">{solutionImageError}</p>}
        {(solutionImagePreview || (question.solutionImageUrl && !clearSolutionImage)) && (
          <div className="space-y-2">
            <img
              src={solutionImagePreview || question.solutionImageUrl}
              alt="Handwritten solution preview"
              className="max-h-96 max-w-full rounded-lg border border-[#dfe5ef] object-contain"
            />
            <button type="button" className="text-xs font-bold text-[#bd4a5a]" onClick={removeSolutionImage}>Remove image and use written explanation</button>
          </div>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>Difficulty<ResponsiveSelect className={field} value={draft.difficulty} onChange={(value) => update({ difficulty: Number(value) })} ariaLabel="Difficulty" options={[{ value: "1", label: "Easy" }, { value: "2", label: "Medium" }, { value: "3", label: "Hard" }]} /></label>
        <label className={label}>Target exam<ResponsiveSelect className={field} value={draft.targetExam || "JEE Main"} onChange={(value) => update({ targetExam: value })} ariaLabel="Target exam" options={[{ value: "JEE Main", label: "JEE Main" }, { value: "JEE Advanced", label: "JEE Advanced" }]} /></label>
      </div>
      <div className="flex gap-2">
        <button disabled={busy} className={`${button} bg-[#6366f1] text-white`} onClick={() => onSave(draft, solutionImage, clearSolutionImage)}>Save for re-review</button>
        <button disabled={busy} className={`${button} border border-[#dfe5ef] text-[#46516b]`} onClick={onCancel}>Cancel</button>
      </div>
      <p className="text-xs text-[#73809b]">Saving edits returns the question to Pending Review.</p>
    </section>
  );
}

function MathEditorField({ title, value, rows, onChange }) {
  return <label className={label}>{title}
    <div className="mt-1 grid gap-2 lg:grid-cols-2">
      <textarea
        className="w-full rounded-xl border border-[#dfe5ef] bg-[#fafbfe] p-2.5 text-sm"
        rows={rows}
        value={value || ""}
        onChange={(event) => onChange(event.target.value)}
      />
      <div className="min-h-24 rounded-xl border border-[#e4e8f1] bg-[#f7f8fc] p-3">
        <p className="mb-2 text-[10px] font-extrabold uppercase tracking-wide text-[#8993ac]">Rendered preview</p>
        <div className="whitespace-pre-wrap text-sm leading-6 text-[#46516b]">
          {value ? <QuestionRichText>{value}</QuestionRichText> : <span className="text-[#a0a8b9]">Preview appears here as you type.</span>}
        </div>
      </div>
    </div>
  </label>;
}
