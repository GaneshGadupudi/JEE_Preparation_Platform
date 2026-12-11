"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import ContentPage, { Card } from "@/components/ContentPage";
import ResponsiveSelect from "@/components/ResponsiveSelect";
import LoadingExperience from "@/components/LoadingExperience";
import { NOTES_BY_CHAPTER } from "@/lib/resources";

export default function ResourcesPage() {
  const [user, setUser] = useState(null);
  const [taxonomy, setTaxonomy] = useState([]);
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState("All");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const sessionResponse = await fetch("/api/auth/session");
        const session = await sessionResponse.json();
        if (!active) return;
        setUser(session.user || null);
        if (session.user) {
          const response = await fetch("/api/pyq/taxonomy");
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || "Unable to load the curriculum.");
          if (active) setTaxonomy(data.subjects || []);
        }
      } catch (error) {
        if (active) setLoadError(error.message || "Unable to load the curriculum.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, []);
  const shown = useMemo(() => taxonomy.flatMap((subjectItem) =>
    subjectItem.chapters
      .filter((chapter) => (subject === "All" || subjectItem.name === subject)
        && `${subjectItem.name} ${chapter.category} ${chapter.name}`.toLowerCase().includes(query.trim().toLowerCase()))
      .map((chapter) => ({
        subject: subjectItem.name,
        category: chapter.category,
        chapter: chapter.name,
        file: NOTES_BY_CHAPTER[`${subjectItem.slug}:${chapter.slug}`],
      }))), [query, subject, taxonomy]);
  if (loading) return <ContentPage title="Resources" intro="Your chapter-wise study library is getting ready."><LoadingExperience variant="resources" compact /></ContentPage>;
  if (!user) return <ContentPage title="Resources"><Card className="login-gate mt-8 max-w-xl"><span className="login-gate-lock text-3xl">🔒</span><h2 className="mt-4 text-xl font-extrabold text-[#303b53]">Please login to access the resources</h2><p className="mt-2 text-sm leading-6 text-[#718098]">Chapter-wise short notes for Physics, Chemistry and Mathematics are free for logged-in students.</p><div className="mt-5 flex gap-3"><Link href="/login" className="rounded-xl bg-[#6366f1] px-5 py-3 font-bold text-white">Log in</Link><Link href="/signup" className="rounded-xl border border-[#dfe5ef] px-5 py-3 font-bold text-[#34405b]">Sign up</Link></div></Card></ContentPage>;
  return <ContentPage title="Resources" intro="Browse the complete subject, category, and chapter curriculum. Handwritten notes are linked where available." wide>
    <div className="my-6 flex flex-col gap-3 sm:flex-row">
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search chapters" aria-label="Search chapters" className="w-full min-w-0 flex-1 rounded-xl border border-[#dfe5ef] bg-white px-4 py-3 text-sm" />
      <ResponsiveSelect
        value={subject}
        onChange={setSubject}
        ariaLabel="Subject"
        className="w-full bg-white px-4 py-3 sm:w-auto"
        options={[{ value: "All", label: "All" }, ...taxonomy.map((item) => ({ value: item.name, label: item.name }))]}
      />
    </div>
    {loadError && <Card className="mb-5 text-sm text-[#bd4a5a]">{loadError}</Card>}
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {shown.map((item) => <Card key={`${item.subject}:${item.chapter}`}>
        <span className="rounded-full bg-[#eef0ff] px-3 py-1 text-xs font-bold text-[#5d52c7]">{item.subject}</span>
        <p className="mt-4 text-xs font-bold text-[#718098]">{item.category}</p>
        <h2 className="mt-1 text-lg font-extrabold text-[#303b53]">{item.chapter}</h2>
        <div className="mt-4 flex flex-wrap gap-2">{item.file
          ? (Array.isArray(item.file) ? item.file : [item.file]).map((file) => <a key={file} className="inline-flex rounded-xl bg-[#6366f1] px-4 py-2 text-sm font-bold text-white" href={`/Notes/${encodeURIComponent(file)}`} target="_blank" rel="noreferrer">Open PDF</a>)
          : <span className="rounded-full bg-[#f1f3f8] px-3 py-1 text-xs font-bold text-[#718098]">Notes coming soon</span>}</div>
      </Card>)}
    </div>
    {!loadError && !shown.length && <p className="mt-6 text-[#718098]">No chapters match your search.</p>}
  </ContentPage>;
}
