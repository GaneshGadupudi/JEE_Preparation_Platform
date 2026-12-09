"use client";

import { useEffect, useState } from "react";
import ContentPage, { Card } from "@/components/ContentPage";
import ResponsiveSelect from "@/components/ResponsiveSelect";

export default function OnboardingPage() {
  const [exams, setExams] = useState([]);
  const [targetExam, setTargetExam] = useState("JEE Main");
  const [date, setDate] = useState("");
  const [stage, setStage] = useState("");
  const [hours, setHours] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    fetch("/api/auth/session").then((response) => response.json()).then((data) => {
      if (!data.user) window.location.href = "/login";
    });
  }, []);
  const toggleExam = (exam) => setExams((current) => current.includes(exam) ? current.filter((item) => item !== exam) : [...current, exam]);
  async function submit(event) {
    event.preventDefault();
    if (!exams.length || !date || !stage || !hours) return setMessage("Choose at least one exam and complete the required fields.");
    const response = await fetch("/api/preferences", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target: targetExam, date, stage, hours, exams }) });
    const result = await response.json();
    if (!response.ok) return setMessage(result.error || "Unable to save your preferences.");
    window.location.href = "/dashboard";
  }
  return <ContentPage title="Let's make your plan yours." intro="Tell us what you are preparing for and what your study days look like."><Card className="mt-8"><form onSubmit={submit} className="space-y-5"><fieldset><legend className="mb-3 font-bold text-[#34405b]">What are you preparing for?</legend><div className="grid gap-3">{["JEE Main", "JEE Advanced", "EAMCET"].map((exam) => <label key={exam} className="flex cursor-pointer items-center gap-3 rounded-xl border border-[#e0e5ef] p-3 text-sm font-bold text-[#46516b]"><input type="checkbox" checked={exams.includes(exam)} onChange={() => toggleExam(exam)} />{exam}</label>)}</div></fieldset><div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-bold text-[#46516b]">Main target exam<ResponsiveSelect value={targetExam} onChange={setTargetExam} className="mt-1 w-full p-3" ariaLabel="Main target exam" options={["JEE Main", "JEE Advanced", "EAMCET"].map((option) => ({ value: option, label: option }))} /></label><label className="text-sm font-bold text-[#46516b]">Target exam date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} className="mt-1 w-full rounded-xl border border-[#dfe5ef] p-3 font-normal" /></label><label className="text-sm font-bold text-[#46516b]">Preparation stage<ResponsiveSelect value={stage} onChange={setStage} className="mt-1 w-full p-3" ariaLabel="Preparation stage" placeholder="Choose your stage" options={[{ value: "", label: "Choose your stage" }, ...["Class 11", "Class 12", "Dropper", "Other"].map((option) => ({ value: option, label: option }))]} /></label><label className="text-sm font-bold text-[#46516b]">Study hours per day<ResponsiveSelect value={hours} onChange={setHours} className="mt-1 w-full p-3" ariaLabel="Study hours per day" placeholder="Choose hours" options={[{ value: "", label: "Choose hours" }, ...[1, 2, 3, 4, 5, "6+"].map((item) => ({ value: `${item} hours`, label: `${item} hours` }))]} /></label></div><button type="submit" disabled={!exams.length} className="w-full rounded-xl bg-[#6366f1] px-4 py-3 font-bold text-white disabled:opacity-50">Continue</button><p role="status" className="text-sm text-[#bd5050]">{message}</p></form></Card></ContentPage>;
}
