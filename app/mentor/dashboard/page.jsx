"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, Shield } from "lucide-react";
import MentorHeader from "@/components/MentorHeader";
import SiteFooter from "@/components/SiteFooter";
import MentorWrittenSolutions from "@/components/mentor/MentorWrittenSolutions";

export default function MentorDashboardPage() {
  const [status, setStatus] = useState("loading");

  useEffect(() => {
    let active = true;

    async function checkSession() {
      try {
        const response = await fetch("/api/auth/session");
        const data = await response.json();
        if (!active) return;

        if (!data.user) {
          setStatus("unauthenticated");
        } else {
          setStatus(data.user.role === "mentor" ? "authenticated" : "forbidden");
        }
      } catch {
        if (active) setStatus("unauthenticated");
      }
    }

    checkSession();
    return () => {
      active = false;
    };
  }, []);

  if (status === "loading") {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f7f8fc] p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#7564ed]/20 border-t-[#7564ed]" />
          <p className="text-sm font-bold text-[#46516c]">Loading your mentor desk…</p>
        </div>
      </main>
    );
  }

  if (status === "unauthenticated" || status === "forbidden") {
    const isUnauthenticated = status === "unauthenticated";

    return (
      <>
        <MentorHeader currentTab="written" />
        <main className="grid min-h-[calc(100vh-140px)] place-items-center bg-[#f7f8fc] p-6">
          <section className="w-full max-w-md rounded-2xl border border-[#e4e8f1] bg-white p-8 text-center shadow-sm">
            <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${isUnauthenticated ? "bg-[#f0edff] text-[#7564ed]" : "bg-[#fee2e2] text-[#dc2626]"}`}>
              {isUnauthenticated ? <Shield size={28} /> : <AlertCircle size={28} />}
            </div>
            <h1 className="mt-4 text-2xl font-extrabold text-[#18223c]">
              {isUnauthenticated ? "Mentor Login Required" : "Mentor Access Only"}
            </h1>
            <p className="mt-2 text-sm leading-6 text-[#73809b]">
              {isUnauthenticated
                ? "Sign in with your mentor account to access written-solution requests."
                : "This portal is reserved for registered mentors. You are currently logged in with a student account."}
            </p>
            {isUnauthenticated ? (
              <Link
                href="/login"
                className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#6366f1] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#5254db]"
              >
                Sign In with Mentor Account <ArrowRight size={16} />
              </Link>
            ) : (
              <div className="mt-6 flex flex-col gap-3">
                <Link
                  href="/dashboard"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#6366f1] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#5254db]"
                >
                  Go to Student Dashboard
                </Link>
                <Link
                  href="/login"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#dfe5ef] bg-white px-5 py-3 text-sm font-bold text-[#46516c] hover:bg-[#f7f8fc]"
                >
                  Switch Account
                </Link>
              </div>
            )}
          </section>
        </main>
        <SiteFooter />
      </>
    );
  }

  return (
    <>
      <MentorHeader currentTab="written" />
      <main className="min-h-screen bg-[#f7f8fc] pb-16">
        <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 lg:px-8">
          <div className="mb-6">
            <div className="mb-1 flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#f0edff] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#6353c6]">
                <Shield size={11} /> MENTOR DESK
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#e4f8f5] px-2.5 py-0.5 text-xs font-bold text-[#247b70]">
                Handwritten Solutions Hub
              </span>
            </div>
            <h1 className="text-2xl font-extrabold text-[#18223c] sm:text-3xl">Written Solutions</h1>
            <p className="mt-1 text-xs text-[#73809b] sm:text-sm">
              Accept student requests, upload photos of your handwritten step-by-step solutions, and send them directly to students. Solutions remain accessible for 30 days.
            </p>
          </div>
          <MentorWrittenSolutions />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
