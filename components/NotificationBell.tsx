"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, BookOpen, CheckCheck, ClipboardList, Clock3, Flame, ListChecks, Trophy, Users, Video } from "lucide-react";
import { buildNotifications } from "@/lib/notifications";

const icons = { trophy: Trophy, video: Video, plan: ListChecks, flame: Flame, book: BookOpen, clipboard: ClipboardList, clock: Clock3, users: Users };
const tones = {
  green: "bg-[#ddf6ed] text-[#2c967b]",
  violet: "bg-[#f0edff] text-[#6958d2]",
  amber: "bg-[#fff3dc] text-[#b67821]",
  red: "bg-[#ffe8eb] text-[#c7586d]",
  blue: "bg-[#e8f0ff] text-[#4c74c7]",
};
const READ_RETENTION_MS = 30 * 86400000;
const ARCHIVE_RETENTION_MS = 90 * 86400000;

type ReadRecord = { readAt: number; archived?: boolean };
type NotificationItem = {
  id: string;
  tone: keyof typeof tones;
  icon: keyof typeof icons;
  view: string;
  title: string;
  body: string;
  when: string;
};

type NotificationBellProps = {
  ready: boolean;
  onOpenView: (view: string) => void;
  readRecords: Record<string, ReadRecord>;
  onMarkRead: (records: Array<{ id: string; readAt: number }>) => void;
  contestHistory: Array<{ contestId: string; at: number }>;
  mockHistory: Array<{ at: number }>;
  registered: boolean;
  planTasks: Array<{ id: string; title: string }>;
  completed: string[];
  mistakes: Array<{ revisited: boolean }>;
  streak: number;
  todayCount: number;
  examDays: number | string;
  groupInvites?: Array<{ groupId: string; at: number; invitedBy: string; groupName: string }>;
  writtenSolutions?: Array<{ id: string | number; status: string; solvedAt?: string; subject: string; mentorNotes?: string }>;
};

// Read notifications are stored on the server; after 30 days they move to the archive, after 90 days they disappear.
function withRetention(records: Record<string, ReadRecord>): Record<string, ReadRecord> {
  const now = Date.now();
  const cutoff = now - READ_RETENTION_MS;
  const archiveCutoff = now - ARCHIVE_RETENTION_MS;
  const retained: Record<string, ReadRecord> = {};
  for (const [id, record] of Object.entries(records)) {
    const recordedAt = Number(record.readAt);
    const readAt = recordedAt || now;
    if (readAt >= archiveCutoff) retained[id] = { readAt, archived: recordedAt < cutoff };
  }
  return retained;
}

export default function NotificationBell({
  ready,
  onOpenView,
  readRecords,
  onMarkRead,
  contestHistory,
  mockHistory,
  registered,
  planTasks,
  completed,
  mistakes,
  streak,
  todayCount,
  examDays,
  groupInvites = [],
  writtenSolutions = [],
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const box = useRef<HTMLDivElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);

  const refresh = () => setNow(Date.now());
  useEffect(() => { const timer = setInterval(refresh, 30000); return () => clearInterval(timer); }, []);
  const read = useMemo(() => withRetention(readRecords), [readRecords, now]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => { if (box.current && !(event.target instanceof Node && (box.current.contains(event.target) || panel.current?.contains(event.target)))) setOpen(false); };
    const onKey = (event) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  // Nothing is built until the dashboard has loaded the student's saved data, so server and client render the same.
  const items = useMemo(() => (ready ? buildNotifications({
    now,
    contestHistory,
    mockHistory,
    registered,
    planTasks,
    completed,
    mistakes,
    streak,
    todayCount,
    examDays,
    groupInvites,
    writtenSolutions,
  }) as NotificationItem[] : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, now, contestHistory, mockHistory, registered, planTasks, completed, mistakes, streak, todayCount, examDays, groupInvites, writtenSolutions]);
  const activeItems = items.filter((item) => !read[item.id]?.archived);
  const unread = activeItems.filter((item) => !read[item.id]);
  const visibleItems = showAll ? activeItems : unread;
  const markRead = (ids: string[]) => {
    const readAt = Date.now();
    onMarkRead(ids.map((id) => ({ id, readAt })));
  };

  return <div ref={box} className="relative">
    <button type="button" onClick={() => { if (!open) refresh(); setShowAll(false); setOpen(!open); }} aria-label={unread.length ? `Notifications, ${unread.length} unread` : "Notifications"} aria-expanded={open} className="relative grid h-10 w-10 place-items-center rounded-lg border border-[#e4e8f1]"><Bell size={16} />{unread.length > 0 && <span className="absolute -right-1.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-[#7564ed] px-1 text-[9px] font-extrabold leading-none text-white">{unread.length}</span>}</button>
    {open && createPortal(<div ref={panel} role="dialog" aria-label="Notifications" className="fixed left-4 right-4 top-[72px] z-50 flex max-h-[calc(100dvh-5.5rem)] flex-col overflow-hidden rounded-2xl border border-[#e4e8f1] bg-white shadow-2xl sm:left-auto sm:right-4 sm:w-[24rem]">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#edf0f5] px-4 py-3"><p className="text-sm font-extrabold text-[#27314c]">{showAll ? "All messages" : "Notifications"}</p><button type="button" disabled={!unread.length} onClick={() => markRead(unread.map((item) => item.id))} className="inline-flex items-center gap-1 text-xs font-bold text-[#6958d2] disabled:opacity-40"><CheckCheck size={14} />Mark all as read</button></div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain sm:max-h-[26rem]">{visibleItems.length ? visibleItems.map((item) => { const Icon = icons[item.icon] || Bell; const isRead = Boolean(read[item.id]); return <button key={item.id} type="button" onClick={() => { markRead([item.id]); setOpen(false); onOpenView(item.view); }} className="flex w-full items-start gap-3 border-b border-[#edf0f5] px-4 py-3 text-left last:border-0 hover:bg-[#f7f8fc]"><span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl ${tones[item.tone]}`}><Icon size={16} /></span><span className="min-w-0 flex-1"><span className="flex items-start justify-between gap-2"><strong className={`text-[13px] leading-5 ${isRead ? "font-semibold text-[#73809b]" : "text-[#27314c]"}`}>{item.title}</strong>{!isRead && <i className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#7564ed]" />}</span><span className="mt-0.5 block text-xs leading-5 text-[#73809b]">{item.body}</span><span className="mt-1 block text-[10px] font-bold tracking-wide text-[#8994aa]">{item.when.toUpperCase()}</span></span></button>; }) : <p className="px-4 py-8 text-center text-sm text-[#73809b]">{showAll ? "No messages available." : "You are all caught up."}</p>}</div>
      <div className="shrink-0 border-t border-[#edf0f5] px-4 py-3 text-center">{showAll ? <button type="button" onClick={() => setShowAll(false)} className="text-xs font-bold text-[#6958d2]">Back to unread notifications</button> : <button type="button" onClick={() => setShowAll(true)} className="text-xs font-bold text-[#6958d2]">View all messages</button>}</div>
    </div>, document.body)}
  </div>;
}
