"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Users, BookOpen, LogOut, Sun, Moon, ShieldCheck, BrainCircuit, BarChart3, RefreshCw, Menu, X } from "lucide-react";
import { useTheme } from "@/components/ThemeToggle";

type AdminHeaderProps = {
  currentTab?: string;
  hasUnsavedChanges?: boolean;
  onSaveChanges?: () => boolean | Promise<boolean>;
};

export default function AdminHeader({
  currentTab = "mentor-applications",
  hasUnsavedChanges = false,
  onSaveChanges,
}: AdminHeaderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [dark, setDark] = useTheme();
  const [adminUser, setAdminUser] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState(null);
  const [savingBeforeNavigation, setSavingBeforeNavigation] = useState(false);
  const hasUnsavedChangesRef = useRef(hasUnsavedChanges);
  const pendingNavigationRef = useRef(pendingNavigation);
  const bypassPopStateRef = useRef(false);
  const allowUnloadRef = useRef(false);
  hasUnsavedChangesRef.current = hasUnsavedChanges;
  pendingNavigationRef.current = pendingNavigation;

  useEffect(() => {
    if (hasUnsavedChanges) allowUnloadRef.current = false;
  }, [hasUnsavedChanges]);

  useEffect(() => {
    fetch("/api/auth/session")
      .then((res) => res.json())
      .then((data) => {
        if (data.user) setAdminUser(data.user);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const warnBeforeUnload = (event) => {
      if (allowUnloadRef.current || !hasUnsavedChangesRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    const guardBrowserBack = (event) => {
      if (bypassPopStateRef.current) {
        bypassPopStateRef.current = false;
        return;
      }
      if (!hasUnsavedChangesRef.current) return;
      event.stopImmediatePropagation();
      bypassPopStateRef.current = true;
      window.history.forward();
      if (!pendingNavigationRef.current) setPendingNavigation({ historyBack: true });
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    window.addEventListener("popstate", guardBrowserBack, true);
    return () => {
      window.removeEventListener("beforeunload", warnBeforeUnload);
      window.removeEventListener("popstate", guardBrowserBack, true);
    };
  }, []);

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Ignore network errors on logout
    } finally {
      window.location.href = "/login";
    }
  };

  const interceptNavigation = (event, href) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!hasUnsavedChanges || pathname === href) return;
    event.preventDefault();
    setPendingNavigation({ href });
  };

  const discardAndNavigate = () => {
    const navigation = pendingNavigation;
    setPendingNavigation(null);
    allowUnloadRef.current = true;
    if (navigation?.logout) handleLogout();
    else if (navigation?.historyBack) {
      bypassPopStateRef.current = true;
      window.history.back();
    } else if (navigation) router.push(navigation.href);
  };

  const saveAndNavigate = async () => {
    setSavingBeforeNavigation(true);
    try {
      if (!(await onSaveChanges?.())) {
        setPendingNavigation(null);
        return;
      }
      const navigation = pendingNavigation;
      setPendingNavigation(null);
      allowUnloadRef.current = true;
      if (navigation?.logout) await handleLogout();
      else if (navigation?.historyBack) {
        bypassPopStateRef.current = true;
        window.history.back();
      } else if (navigation) router.push(navigation.href);
    } finally {
      setSavingBeforeNavigation(false);
    }
  };

  const requestLogout = () => {
    if (hasUnsavedChanges) setPendingNavigation({ href: "/login", logout: true });
    else handleLogout();
  };

  const handleNavigationClick = (event, href) => {
    interceptNavigation(event, href);
    if (!event.defaultPrevented) setMenuOpen(false);
  };

  const navItemClass = (tabName) => {
    const isActive = currentTab === tabName;
    return `flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
      isActive
        ? "bg-[#6366f1] text-white shadow-sm"
        : "text-[#46516b] hover:bg-[#f0f3fa] hover:text-[#18223c]"
    }`;
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#dfe5ef] bg-white backdrop-blur-md">
      <div className="relative mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6 lg:px-8">
        {/* Left: Brand & Admin Navigation */}
        <div className="flex min-w-0 items-center">
          <Link href="/admin/dashboard" onClick={(event) => handleNavigationClick(event, "/admin/dashboard")} aria-label="JEE Preparation Platform admin dashboard" className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-[#6366f1] to-[#8b5cf6] text-white font-extrabold text-base shadow-sm">
              J
            </span>
            <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2">
              <span className="hidden max-w-[8.5rem] text-xs sm:inline font-extrabold leading-tight tracking-tight text-[#18223c] sm:max-w-none sm:whitespace-nowrap sm:text-sm">
                JEE Preparation Platform
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-[#f0edff] px-2 py-0.5 text-[10px] font-bold text-[#6366f1] border border-[#dcd8fb]">
                <ShieldCheck size={11} />
                ADMIN
              </span>
            </div>
          </Link>
        </div>

        {/* Admin tools */}
        <nav
          id="admin-navigation"
          aria-label="Admin navigation"
          className={`${menuOpen ? "absolute left-0 right-0 top-full flex border-b border-[#dfe5ef] bg-white p-3 shadow-lg" : "hidden"} z-40 flex-col gap-1 xl:static xl:flex xl:flex-row xl:items-center xl:gap-1.5 xl:border-0 xl:bg-transparent xl:p-0 xl:shadow-none`}
        >
          <Link
            href="/admin/dashboard"
            onClick={(event) => handleNavigationClick(event, "/admin/dashboard")}
            className={navItemClass("mentor-applications")}
          >
            <Users size={15} />
            <span className="xl:whitespace-nowrap">Mentor Applications</span>
          </Link>

          <Link
            href="/admin/pyq"
            onClick={(event) => handleNavigationClick(event, "/admin/pyq")}
            className={navItemClass("pyq")}
          >
            <BookOpen size={15} />
            <span className="xl:whitespace-nowrap">PYQ Review</span>
          </Link>
          <Link
            href="/admin/daily-practice"
            onClick={(event) => handleNavigationClick(event, "/admin/daily-practice")}
            className={navItemClass("daily-practice")}
          >
            <BrainCircuit size={15} />
            <span className="xl:whitespace-nowrap">Generate Questions</span>
          </Link>
          <Link
            href="/admin/chapter-weightages"
            onClick={(event) => handleNavigationClick(event, "/admin/chapter-weightages")}
            className={navItemClass("chapter-weightages")}
          >
            <BarChart3 size={15} />
            <span className="xl:whitespace-nowrap">Chapter Weightage</span>
          </Link>
        </nav>

        {/* Right: Theme Toggle, Admin Identity, Logout */}
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          {/* Light / Dark Mode Toggle */}
          <button
            type="button"
            onClick={() => setDark(!dark)}
            aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
            title={dark ? "Switch to light mode" : "Switch to dark mode"}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#dfe5ef] bg-[#fafbfe] text-[#46516b] hover:bg-[#f0f3fa] hover:text-[#18223c] transition-all shadow-sm"
          >
            {dark ? <Sun size={17} className="text-amber-400" /> : <Moon size={17} />}
          </button>

          {/* Admin Identity Pill */}
          <div className="hidden md:flex flex-col text-right">
            <span className="max-w-[8rem] truncate text-xs font-bold text-[#18223c]">
              {adminUser?.name || "Administrator"}
            </span>
            <span className="max-w-[8rem] truncate text-[11px] text-[#73809b]">
              {adminUser?.email || "admin@jeecompass.com"}
            </span>
          </div>

          {/* Logout Button */}
          <button
            type="button"
            onClick={requestLogout}
            title="Log Out"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#dfe5ef] bg-[#fafbfe] text-[#73809b] hover:border-[#dc8792] hover:bg-[#fff0f2] hover:text-[#bd4a5a] transition-all shadow-sm"
          >
            <LogOut size={16} />
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={menuOpen ? "Close admin navigation" : "Open admin navigation"}
            aria-controls="admin-navigation"
            aria-expanded={menuOpen}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#dfe5ef] bg-[#fafbfe] text-[#46516b] xl:hidden"
          >
            {menuOpen ? <X size={17} /> : <Menu size={17} />}
          </button>
        </div>
      </div>
      </header>
      {pendingNavigation && (
        <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#18223c]/45 p-4" role="presentation">
          <div role="alertdialog" aria-modal="true" aria-labelledby="unsaved-changes-title" className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-[#e4e8f1] bg-white p-6 shadow-2xl">
            <h2 id="unsaved-changes-title" className="text-lg font-extrabold text-[#18223c]">Unsaved Changes</h2>
            <p className="mt-2 text-sm leading-6 text-[#73809b]">Save your chapter weightage changes before leaving this section?</p>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={discardAndNavigate} disabled={savingBeforeNavigation} className="rounded-xl border border-[#dfe5ef] px-4 py-2.5 text-xs font-bold text-[#46516b] hover:bg-[#f4f6fb] disabled:opacity-50">
                Discard Changes
              </button>
              <button type="button" onClick={saveAndNavigate} disabled={savingBeforeNavigation} className="inline-flex items-center gap-2 rounded-xl bg-[#6366f1] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#5558dc] disabled:opacity-50">
                {savingBeforeNavigation && <RefreshCw size={13} className="animate-spin" />}
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

