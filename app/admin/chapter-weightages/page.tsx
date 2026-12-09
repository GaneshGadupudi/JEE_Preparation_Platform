"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, RefreshCw, Save, Search } from "lucide-react";
import AdminHeader from "@/components/AdminHeader";

const SUBJECTS = ["Physics", "Chemistry", "Mathematics"];
const EXAMS = [
  { key: "jeeMain", label: "JEE Main", paperCount: "jeeMain" },
  { key: "jeeAdvanced", label: "JEE Advanced", paperCount: "jeeAdvanced" },
  { key: "eamcet", label: "EAMCET", paperCount: "eamcet" },
];

const asDraft = (value) => value === null || value === undefined ? "" : String(value);

function sourceLabel(chapter, exam) {
  const source = chapter.sources?.[exam.key];
  if (source === "admin") return "Admin-set";
  if (source === "calculated") {
    const count = chapter.paperCounts?.[exam.paperCount] || 0;
    return `Average of ${count} paper${count === 1 ? "" : "s"}`;
  }
  return "No paper data";
}

function formatUpdatedAt(value) {
  if (!value) return "Not yet saved";
  return new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function ChapterWeightagesPage() {
  const [access, setAccess] = useState("loading");
  const [chapters, setChapters] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [dirtyRows, setDirtyRows] = useState({});
  const [subjectFilter, setSubjectFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const loadWeightages = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/chapter-weightages", { cache: "no-store" });
      if (response.status === 401 || response.status === 403) {
        setAccess("denied");
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load chapter weightages.");
      const rows = data.chapters || [];
      setChapters(rows);
      setDrafts(Object.fromEntries(rows.map((chapter) => [chapter.chapterId, {
        jeeMain: asDraft(chapter.jeeMain),
        jeeAdvanced: asDraft(chapter.jeeAdvanced),
        eamcet: asDraft(chapter.eamcet),
      }])));
      setDirtyRows({});
      setAccess("authorized");
      setFeedback(null);
    } catch (error) {
      setFeedback({ type: "error", message: error.message || "Unable to load chapter weightages." });
      setAccess("authorized");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWeightages();
  }, [loadWeightages]);

  const filteredChapters = useMemo(() => {
    const query = search.trim().toLowerCase();
    return chapters.filter((chapter) =>
      (subjectFilter === "All" || chapter.subject === subjectFilter)
      && (!query || `${chapter.subject} ${chapter.category} ${chapter.chapter}`.toLowerCase().includes(query)));
  }, [chapters, search, subjectFilter]);

  const subjectGroups = (subjectFilter === "All" ? SUBJECTS : [subjectFilter])
    .map((subject) => ({
      subject,
      chapters: filteredChapters.filter((chapter) => chapter.subject === subject),
    }))
    .filter((group) => group.chapters.length > 0);

  const updateDraft = (chapterId, key, value) => {
    setDrafts((current) => ({ ...current, [chapterId]: { ...current[chapterId], [key]: value } }));
    setDirtyRows((current) => ({ ...current, [chapterId]: { ...current[chapterId], [key]: true } }));
  };

  const pendingChapters = chapters.filter((chapter) =>
    Object.values(dirtyRows[chapter.chapterId] || {}).some(Boolean));

  const saveAllChanges = async () => {
    const changes = [];
    for (const chapter of pendingChapters) {
      const draft = drafts[chapter.chapterId] || {};
      const values = { chapterId: chapter.chapterId };
      for (const exam of EXAMS) {
        if (!dirtyRows[chapter.chapterId]?.[exam.key]) continue;
        const raw = draft[exam.key] ?? "";
        if (raw.trim() === "") {
          values[exam.key] = null;
          continue;
        }
        const parsed = Number(raw);
        if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100) {
          setFeedback({
            type: "error",
            message: `${exam.label} for ${chapter.chapter} must be a whole number from 0 to 100.`,
          });
          return false;
        }
        values[exam.key] = parsed;
      }
      changes.push(values);
    }

    setSaving(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/admin/chapter-weightages", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chapters: changes }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save chapter weightages.");
      if (!Array.isArray(data.chapters) || data.chapters.length !== changes.length) {
        throw new Error("The server saved the changes but did not return all updated chapters.");
      }
      const updatedById = new Map(data.chapters.map((chapter) => [chapter.chapterId, chapter]));
      setChapters((current) => current.map((chapter) => updatedById.get(chapter.chapterId) || chapter));
      setDrafts((current) => {
        const next = { ...current };
        for (const chapter of data.chapters) {
          next[chapter.chapterId] = {
            jeeMain: asDraft(chapter.jeeMain),
            jeeAdvanced: asDraft(chapter.jeeAdvanced),
            eamcet: asDraft(chapter.eamcet),
          };
        }
        return next;
      });
      setDirtyRows((current) => {
        const next = { ...current };
        for (const chapter of data.chapters) next[chapter.chapterId] = {};
        return next;
      });
      setFeedback({ type: "success", message: `Saved changes for ${data.chapters.length} chapter${data.chapters.length === 1 ? "" : "s"}.` });
      return true;
    } catch (error) {
      setFeedback({ type: "error", message: error.message || "Unable to save chapter weightages." });
      return false;
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f7f8fc]">
      <AdminHeader
        currentTab="chapter-weightages"
        hasUnsavedChanges={pendingChapters.length > 0}
        onSaveChanges={saveAllChanges}
      />
      {access === "loading" ? (
        <main className="mx-auto grid min-h-[60vh] max-w-7xl place-items-center px-4 text-sm font-semibold text-[#64708a]">
          <span className="flex items-center gap-2"><RefreshCw size={17} className="animate-spin" /> Checking admin access…</span>
        </main>
      ) : access === "denied" ? (
        <main className="mx-auto max-w-7xl px-4 py-16 text-center">
          <h1 className="text-xl font-extrabold text-[#27314c]">Admin access required</h1>
          <p className="mt-2 text-sm text-[#73809b]">Sign in with an administrator account to manage chapter weightages.</p>
          <Link href="/login" className="mt-5 inline-flex rounded-xl bg-[#6366f1] px-4 py-2.5 text-sm font-bold text-white">Go to login</Link>
        </main>
      ) : (
        <main className="mx-auto max-w-7xl space-y-5 px-4 py-7 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[10px] font-extrabold tracking-[.18em] text-[#8993ac]">PERSONALIZED STUDY PLAN</p>
              <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-[#18223c]">Chapter exam weightage</h1>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-[#73809b]">
                Set the approximate number of questions expected from each chapter. Values are used to prioritize study-plan chapters for the student&apos;s selected exam.
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={loadWeightages} disabled={loading || saving} className="inline-flex items-center gap-2 rounded-xl border border-[#dfe5ef] bg-white px-3.5 py-2.5 text-xs font-bold text-[#46516b] hover:bg-[#f4f6fb] disabled:opacity-50">
                <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
              </button>
              <button type="button" onClick={saveAllChanges} disabled={pendingChapters.length === 0 || saving || loading} className="inline-flex items-center gap-2 rounded-xl bg-[#6366f1] px-3.5 py-2.5 text-xs font-bold text-white hover:bg-[#5558dc] disabled:cursor-not-allowed disabled:bg-[#d9dce8] disabled:text-[#7d879e]">
                {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                Save All Changes
              </button>
            </div>
          </div>

          {feedback && (
            <div role="status" aria-live="polite" className={`flex items-start gap-2 rounded-xl border p-3 text-sm ${feedback.type === "error" ? "border-rose-200 bg-rose-50 text-rose-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"}`}>
              {feedback.type === "error" ? <AlertCircle size={17} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={17} className="mt-0.5 shrink-0" />}
              {feedback.message}
            </div>
          )}

          <section className="rounded-2xl border border-[#dfe5ef] bg-white p-4 sm:p-5">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="relative w-full md:max-w-md">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8994aa]" />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search chapters or categories…" aria-label="Search chapters" className="w-full rounded-xl border border-[#dfe5ef] bg-[#fafbfe] py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#8d83e6]" />
              </div>
              <div className="flex flex-wrap gap-2" aria-label="Filter by subject">
                {["All", ...SUBJECTS].map((subject) => (
                  <button key={subject} type="button" onClick={() => setSubjectFilter(subject)} aria-pressed={subjectFilter === subject} className={`rounded-lg px-3 py-2 text-xs font-bold ${subjectFilter === subject ? "bg-[#6366f1] text-white" : "bg-[#f1f3f8] text-[#59647d] hover:bg-[#e8ebf3]"}`}>
                    {subject}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-3 text-[11px] text-[#8994aa]">{filteredChapters.length} chapters · whole numbers from 0 to 100 questions</p>
          </section>

          {loading ? (
            <div className="grid min-h-40 place-items-center rounded-2xl border border-[#dfe5ef] bg-white text-sm text-[#73809b]">
              <span className="flex items-center gap-2"><RefreshCw size={16} className="animate-spin" /> Loading chapter data…</span>
            </div>
          ) : subjectGroups.length === 0 ? (
            <div className="rounded-2xl border border-[#dfe5ef] bg-white p-8 text-center text-sm text-[#73809b]">No chapters match this search.</div>
          ) : subjectGroups.map(({ subject, chapters: subjectChapters }) => (
            <section key={subject} className="overflow-hidden rounded-2xl border border-[#dfe5ef] bg-white">
              <div className="flex items-center justify-between border-b border-[#e9edf4] px-4 py-4 sm:px-5">
                <div><h2 className="text-lg font-extrabold text-[#27314c]">{subject}</h2><p className="mt-0.5 text-xs text-[#8994aa]">{subjectChapters.length} chapters</p></div>
              </div>
              <div className="space-y-3 p-3 lg:hidden">
                {subjectChapters.map((chapter) => (
                  <article key={chapter.chapterId} className="rounded-xl border border-[#edf0f5] p-4">
                    <h3 className="break-words text-sm font-bold leading-5 text-[#34405b]">{chapter.chapter}</h3>
                    <p className="mt-1 break-words text-[10px] text-[#8994aa]">{chapter.category}</p>
                    <p className="mt-1 text-[10px] text-[#737f97]">Last updated: {formatUpdatedAt(chapter.updatedAt)}</p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                      {EXAMS.map((exam) => (
                        <label key={exam.key} className="min-w-0">
                          <span className="block text-xs font-bold text-[#46516b]">{exam.label}</span>
                          <input
                            id={`mobile-weight-${chapter.chapterId}-${exam.key}`}
                            type="number"
                            min="0"
                            max="100"
                            step="1"
                            inputMode="numeric"
                            value={drafts[chapter.chapterId]?.[exam.key] ?? ""}
                            onChange={(event) => updateDraft(chapter.chapterId, exam.key, event.target.value)}
                            disabled={saving}
                            aria-label={`${exam.label} expected questions for ${chapter.chapter}`}
                            className="mt-1 w-full rounded-lg border border-[#dfe5ef] bg-[#fafbfe] px-3 py-2 text-sm font-semibold text-[#34405b] outline-none focus:border-[#8d83e6]"
                          />
                          <span className="mt-1 block break-words text-[10px] text-[#8994aa]">{sourceLabel(chapter, exam)}</span>
                        </label>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[860px] border-collapse text-left">
                  <thead>
                    <tr className="bg-[#fafbfe] text-[10px] font-extrabold uppercase tracking-wide text-[#77829a]">
                      <th scope="col" className="w-[36%] px-4 py-3 sm:px-5">Chapter</th>
                      {EXAMS.map((exam) => <th key={exam.key} scope="col" className="px-4 py-3">{exam.label} · expected questions</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {subjectChapters.map((chapter) => (
                      <tr key={chapter.chapterId} className="border-t border-[#edf0f5] align-top">
                        <th scope="row" className="px-4 py-4 text-left font-normal sm:px-5">
                          <span className="block text-sm font-bold leading-5 text-[#34405b]">{chapter.chapter}</span>
                          <span className="mt-1 block text-[10px] text-[#8994aa]">{chapter.category}</span>
                          <span className="mt-2 block text-[10px] text-[#737f97]">Last updated: {formatUpdatedAt(chapter.updatedAt)}</span>
                        </th>
                        {EXAMS.map((exam) => (
                          <td key={exam.key} className="px-4 py-3">
                            <label className="sr-only" htmlFor={`weight-${chapter.chapterId}-${exam.key}`}>{exam.label} expected questions for {chapter.chapter}</label>
                            <input
                              id={`weight-${chapter.chapterId}-${exam.key}`}
                              type="number"
                              min="0"
                              max="100"
                              step="1"
                              inputMode="numeric"
                              value={drafts[chapter.chapterId]?.[exam.key] ?? ""}
                              onChange={(event) => updateDraft(chapter.chapterId, exam.key, event.target.value)}
                              disabled={saving}
                              className="w-32 rounded-lg border border-[#dfe5ef] bg-[#fafbfe] px-3 py-2 text-sm font-semibold text-[#34405b] outline-none focus:border-[#8d83e6]"
                            />
                            <span className="mt-1 block text-[10px] text-[#8994aa]">{sourceLabel(chapter, exam)}</span>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
          <p className="text-[11px] leading-5 text-[#8994aa]">Newly generated or refreshed study plans use the latest saved values for the student&apos;s target exam.</p>
        </main>
      )}
    </div>
  );
}
