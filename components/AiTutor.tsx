"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ChangeEvent, ReactNode } from "react";
import { BrainCircuit, ImagePlus, Send, Sparkles, X } from "lucide-react";
import QuestionRichText from "@/components/QuestionRichText";

// Without question context this is a standalone chat; with context it offers question-specific assistance.

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];

type TutorMessage = {
  role: "user" | "model";
  text: string;
  imagePreview?: string;
  hidden?: boolean;
};

type ImageAttachment = {
  mimeType: string;
  data: string;
};

type ReplyBlock =
  | { type: "gap" }
  | { type: "ol"; items: string[] }
  | { type: "ul"; items: string[] }
  | { type: "h"; text: string }
  | { type: "p"; text: string };

type AiTutorProps = {
  context?: { text?: string; hint?: string; [key: string]: unknown };
  answered?: boolean;
  children?: ReactNode;
};

type TutorUsageStatus = { usedToday: boolean; sessionInProgress: boolean };
type CachedTutorUsage = TutorUsageStatus & { checkedAt: number; usageDate: string };
type TutorUsageContextValue = {
  status: TutorUsageStatus | null;
  loading: boolean;
  error: string;
  loadUsage: (force?: boolean) => Promise<void>;
  updateUsage: (status: TutorUsageStatus) => void;
};

const TutorUsageContext = createContext<TutorUsageContextValue | null>(null);
const USAGE_CACHE_TTL_MS = 9 * 60 * 1000;
const IN_PROGRESS_CACHE_TTL_MS = 60 * 1000;
const usageDateFormatter = new Intl.DateTimeFormat("en", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function currentUsageDate() {
  const parts = usageDateFormatter.formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function isUsageExpired(usage: CachedTutorUsage) {
  if (usage.usageDate !== currentUsageDate()) return true;
  if (usage.sessionInProgress) return Date.now() - usage.checkedAt >= IN_PROGRESS_CACHE_TTL_MS;
  return !usage.usedToday && Date.now() - usage.checkedAt >= USAGE_CACHE_TTL_MS;
}

export function AiTutorUsageProvider({ children }: { children: ReactNode }) {
  const [usage, setUsage] = useState<CachedTutorUsage | null>(null);
  const [requestLoading, setRequestLoading] = useState(false);
  const [error, setError] = useState("");
  const usageRef = useRef<CachedTutorUsage | null>(null);
  const requestRef = useRef<Promise<void> | null>(null);

  const updateUsage = useCallback((status: TutorUsageStatus) => {
    const cached = { ...status, checkedAt: Date.now(), usageDate: currentUsageDate() };
    usageRef.current = cached;
    setUsage(cached);
    setError("");
  }, []);

  const loadUsage = useCallback((force = false) => {
    const cached = usageRef.current;
    if (!force && cached && !isUsageExpired(cached)) return Promise.resolve();
    if (requestRef.current) return requestRef.current;

    setRequestLoading(true);
    setError("");
    const request = (async () => {
      try {
        const response = await fetch("/api/tutor", { cache: "no-store" });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Unable to check today's AI Tutor availability.");
        updateUsage({ usedToday: Boolean(data.usedToday), sessionInProgress: Boolean(data.inProgress) });
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Unable to check today's AI Tutor availability.");
      } finally {
        setRequestLoading(false);
      }
    })();
    requestRef.current = request;
    void request.finally(() => {
      if (requestRef.current === request) requestRef.current = null;
    });
    return request;
  }, [updateUsage]);
  const loading = requestLoading || (!usage && !error) || Boolean(usage && isUsageExpired(usage) && !error);

  useEffect(() => {
    const handleTutorUsed = () => updateUsage({ usedToday: true, sessionInProgress: false });
    window.addEventListener("ai-tutor-used", handleTutorUsed);
    return () => window.removeEventListener("ai-tutor-used", handleTutorUsed);
  }, [updateUsage]);

  return <TutorUsageContext.Provider value={{
    status: usage ? { usedToday: usage.usedToday, sessionInProgress: usage.sessionInProgress } : null,
    loading,
    error,
    loadUsage,
    updateUsage,
  }}>{children}</TutorUsageContext.Provider>;
}

function useTutorUsage() {
  const usage = useContext(TutorUsageContext);
  if (!usage) throw new Error("AiTutor must be rendered inside AiTutorUsageProvider.");
  return usage;
}

function readImageData(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const separator = dataUrl.indexOf(",");
      if (separator < 0) {
        reject(new Error("Unable to read the selected image."));
        return;
      }
      resolve(dataUrl.slice(separator + 1));
    };
    reader.onerror = () => reject(new Error("Unable to read the selected image."));
    reader.readAsDataURL(file);
  });
}

function inline(text: string, keyBase: string | number) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={`${keyBase}-${index}`}><QuestionRichText>{part.slice(2, -2)}</QuestionRichText></strong>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={`${keyBase}-${index}`} className="rounded bg-[#efeafc] px-1 py-0.5 text-[0.85em]">{part.slice(1, -1)}</code>;
    return <QuestionRichText key={`${keyBase}-${index}`}>{part}</QuestionRichText>;
  });
}

// Small, safe formatter for the tutor's replies: paragraphs, numbered and bullet lists, headings, **bold** and `code`. No HTML is injected.
function Reply({ text }: { text: string }) {
  const blocks: ReplyBlock[] = [];
  for (const line of text.replace(/\r/g, "").split("\n")) {
    const trimmed = line.trim();
    const last = blocks[blocks.length - 1];
    if (!trimmed) { blocks.push({ type: "gap" }); continue; }
    const numbered = trimmed.match(/^\d+[.)]\s+(.*)/);
    const bullet = trimmed.match(/^[-*•]\s+(.*)/);
    const heading = trimmed.match(/^#{1,4}\s+(.*)/);
    if (numbered) {
      const list = last?.type === "ol" ? last : { type: "ol" as const, items: [] };
      if (last !== list) blocks.push(list);
      list.items.push(numbered[1]);
    } else if (bullet) {
      const list = last?.type === "ul" ? last : { type: "ul" as const, items: [] };
      if (last !== list) blocks.push(list);
      list.items.push(bullet[1]);
    }
    else if (heading) blocks.push({ type: "h", text: heading[1] });
    else if (last?.type === "p") last.text += ` ${trimmed}`;
    else blocks.push({ type: "p", text: trimmed });
  }
  return <div className="space-y-2 break-words text-sm leading-6 text-[#46516c]">
    {blocks.filter((block) => block.type !== "gap").map((block, index) => {
      if (block.type === "h") return <p key={index} className="font-extrabold text-[#27314c]">{inline(block.text, index)}</p>;
      if (block.type === "ol") return <ol key={index} className="list-decimal space-y-1 pl-5">{block.items.map((item, i) => <li key={i}>{inline(item, `${index}-${i}`)}</li>)}</ol>;
      if (block.type === "ul") return <ul key={index} className="list-disc space-y-1 pl-5">{block.items.map((item, i) => <li key={i}>{inline(item, `${index}-${i}`)}</li>)}</ul>;
      return <p key={index}>{inline(block.text, index)}</p>;
    })}
  </div>;
}

export default function AiTutor({ context, answered, children }: AiTutorProps) {
  const [messages, setMessages] = useState<TutorMessage[]>([]);
  const [shownHint, setShownHint] = useState("");
  const [hintRequested, setHintRequested] = useState(false);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const {
    status: usageStatus,
    loading: usageLoading,
    error: usageError,
    loadUsage,
    updateUsage,
  } = useTutorUsage();
  const usedToday = usageStatus?.usedToday || false;
  const sessionInProgress = usageStatus?.sessionInProgress || false;
  const [pendingClaimToken, setPendingClaimToken] = useState<string | null>(null);
  const [usageSaving, setUsageSaving] = useState(false);
  const [usageSaveError, setUsageSaveError] = useState("");
  const [usageSaveAttempt, setUsageSaveAttempt] = useState(0);
  const [error, setError] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [lastImage, setLastImage] = useState<ImageAttachment | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrls = useRef(new Set<string>());
  const hintRequestedRef = useRef(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const hasQuestionContext = Boolean(context?.text);

  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [messages, loading, shownHint]);
  useEffect(() => () => {
    for (const url of previewUrls.current) URL.revokeObjectURL(url);
  }, []);

  useEffect(() => { void loadUsage(); }, [loadUsage]);

  // Confirm usage after the generated answer has been committed to the UI.
  useEffect(() => {
    if (!pendingClaimToken) return undefined;
    let active = true;
    setUsageSaving(true);
    setUsageSaveError("");

    const completeSession = async () => {
      try {
        const response = await fetch("/api/tutor", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "complete", claimToken: pendingClaimToken }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Unable to save today's AI Tutor session.");
        updateUsage({ usedToday: true, sessionInProgress: false });
        if (!active) return;
        setPendingClaimToken(null);
        setUsageSaving(false);
        window.dispatchEvent(new Event("ai-tutor-used"));
      } catch (error) {
        if (!active) return;
        setUsageSaving(false);
        setUsageSaveError(error instanceof Error ? error.message : "Unable to save today's AI Tutor session.");
      }
    };

    completeSession();
    return () => { active = false; };
  }, [pendingClaimToken, usageSaveAttempt, updateUsage]);

  const showHint = () => {
    if (hintRequestedRef.current) return;
    hintRequestedRef.current = true;
    setHintRequested(true);
    const hint = typeof context?.hint === "string" ? context.hint.trim() : "";
    if (!hint) {
      setError("A saved hint is not available for this question.");
      return;
    }
    setError("");
    setShownHint(hint);
  };

  const ask = async (preset?: { action: string; label: string }) => {
    const question = preset ? preset.label : draft.trim();
    if ((!question && !imageFile) || loading || usageSaving || pendingClaimToken) return;
    setError("");
    setLoading(true);
    try {
      const image = imageFile
        ? { mimeType: imageFile.type, data: await readImageData(imageFile) }
        : lastImage;
      const response = await fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: preset ? undefined : question,
          preset: preset?.action,
          history: messages.map(({ role, text }) => ({ role, text })),
          context,
          image,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (data.code === "AI_TUTOR_DAILY_LIMIT" || data.code === "AI_TUTOR_IN_PROGRESS") {
          updateUsage({
            usedToday: data.code === "AI_TUTOR_DAILY_LIMIT",
            sessionInProgress: data.code === "AI_TUTOR_IN_PROGRESS",
          });
          setError(data.error || "Your AI Tutor session is unavailable right now.");
          return;
        }
        setError(response.status === 401 ? "Your session has expired. Please log in again." : data.error || "The AI Tutor could not answer right now.");
      } else {
        if (typeof data.reply !== "string" || !data.reply.trim() || (data.offTopic !== true && typeof data.claimToken !== "string")) {
          setError("The AI Tutor response could not be displayed or confirmed. Please try again.");
          return;
        }
        const userMessage: TutorMessage = {
          role: "user",
          hidden: Boolean(preset),
          text: question || "Please help me understand this question photo.",
          imagePreview: imageFile ? imagePreview : "",
        };
        const tutorMessage: TutorMessage = { role: "model", text: data.reply };
        setMessages((current) => [...current, userMessage, tutorMessage]);
        setLastImage(image);
        setDraft("");
        setImageFile(null);
        setImagePreview("");
        if (data.offTopic !== true) {
          updateUsage({ usedToday: false, sessionInProgress: true });
          setPendingClaimToken(data.claimToken);
        }
      }
    } catch {
      setError("Unable to read the photo or reach the AI Tutor. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const suggestions = hasQuestionContext
    ? [
      ["Explain the concept", "concept"],
      ...(answered ? [["Explain the solution", "solution"]] : []),
    ]
    : [];

  function chooseImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setError("Choose a JPG, PNG, WEBP, HEIC, or HEIF image.");
      return;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setError("Question photo must be 5 MB or smaller.");
      return;
    }
    setError("");
    if (imagePreview) {
      URL.revokeObjectURL(imagePreview);
      previewUrls.current.delete(imagePreview);
    }
    const preview = URL.createObjectURL(file);
    previewUrls.current.add(preview);
    setImageFile(file);
    setImagePreview(preview);
  }

  function clearChat() {
    for (const url of previewUrls.current) URL.revokeObjectURL(url);
    previewUrls.current.clear();
    setMessages([]);
    setError("");
    setImageFile(null);
    setImagePreview("");
    setLastImage(null);
  }

  return <>
    <div className="flex items-center gap-2 text-[#5e4bc1]"><Sparkles size={18} /><h2 className="font-extrabold">AI tutor</h2></div>
    <p className="mt-3 text-sm leading-6 text-[#68738b]">
      {hasQuestionContext
        ? "Ask a doubt about this question and get a clear, step-by-step explanation. You can keep asking follow-ups."
        : "Ask your own study question and continue with follow-ups. You can also attach a photo of a question."}
    </p>

    {usageLoading && <div role="status" className="mt-4 rounded-xl border border-[#e6e1f7] bg-[#f8f7ff] p-3 text-xs font-bold text-[#5e4bc1]">Checking today&apos;s free AI Tutor session…</div>}
    {!usageLoading && usageError && <div role="alert" className="mt-4 rounded-xl border border-[#f0d5d8] bg-[#fff6f6] p-3">
      <p className="text-xs font-bold leading-5 text-[#a34e5c]">{usageError}</p>
      <button type="button" onClick={() => loadUsage(true)} className="mt-2 text-xs font-extrabold text-[#5e4bc1] hover:underline">Try again</button>
    </div>}
    {!usageLoading && !usageError && !pendingClaimToken && (usedToday || sessionInProgress) && <div role="status" className="mt-4 rounded-xl border border-[#dcd8fb] bg-[#f4f1ff] p-4">
      <p className="text-sm font-extrabold text-[#3f356e]">{usedToday ? "Your free AI Tutor session for today is complete." : "Your AI Tutor session is already in progress."}</p>
      <p className="mt-1 text-xs leading-5 text-[#68738b]">{usedToday ? "You have already used your free AI Tutor session for today. Please come back tomorrow!" : "Finish the session before starting another one."}</p>
    </div>}
    {pendingClaimToken && <div role={usageSaveError ? "alert" : "status"} className="mt-4 rounded-xl border border-[#e6e1f7] bg-[#f8f7ff] p-3 text-xs">
      <p className="font-bold text-[#5e4bc1]">{usageSaveError ? "Your answer is displayed, but the daily session could not be confirmed." : "Your answer is ready. Saving today's session…"}</p>
      {usageSaveError && <>
        <p className="mt-1 leading-5 text-[#68738b]">{usageSaveError}</p>
        <button type="button" onClick={() => setUsageSaveAttempt((attempt) => attempt + 1)} className="mt-2 font-extrabold text-[#5e4bc1] hover:underline">Retry confirmation</button>
      </>}
    </div>}

    {(messages.length > 0 || shownHint) && <div className="mt-4 max-h-80 space-y-3 overflow-y-auto pr-1" aria-live="polite">
      {messages.filter((message) => !message.hidden).map((message, index) => message.role === "user"
        ? <div key={index} className="ml-6 rounded-2xl rounded-br-md bg-[#7564ed] px-3 py-2 text-sm leading-6 text-white [overflow-wrap:anywhere]">
          <QuestionRichText>{message.text}</QuestionRichText>
          {message.imagePreview && <img src={message.imagePreview} alt="Question photo you shared" className="mt-2 max-h-48 rounded-lg bg-white object-contain" />}
        </div>
        : <div key={index} className="mr-2 rounded-2xl rounded-bl-md border border-[#e6e1f7] bg-white px-3 py-2.5"><Reply text={message.text} /></div>)}
      {shownHint && <div role="note" aria-label="Saved question hint" className="mr-2 rounded-2xl rounded-bl-md border border-[#e6e1f7] bg-white px-3 py-2.5">
        <p className="mb-1 text-[10px] font-extrabold uppercase tracking-wide text-[#7564ed]">Hint</p>
        <Reply text={shownHint} />
      </div>}
      {loading && <div className="mr-2 rounded-2xl rounded-bl-md border border-[#e6e1f7] bg-white px-3 py-2.5 text-sm text-[#8994aa]" role="status">Tutor is thinking…</div>}
      <div ref={endRef} />
    </div>}

    {!usedToday && !sessionInProgress && !pendingClaimToken && !usageLoading && !usageError && <form onSubmit={(event) => { event.preventDefault(); ask(); }} className="mt-4">
      {!hasQuestionContext && <>
        <input
          ref={imageInputRef}
          type="file"
          accept={ALLOWED_IMAGE_TYPES.join(",")}
          capture="environment"
          className="hidden"
          onChange={chooseImage}
          aria-label="Upload a question photo"
        />
        {imagePreview && <div className="mb-3 flex items-start gap-3 rounded-xl border border-[#e6e1f7] bg-white p-2.5">
          <img src={imagePreview} alt="Selected question photo" className="max-h-28 max-w-[70%] rounded-lg object-contain" />
          <button
            type="button"
            onClick={() => {
              URL.revokeObjectURL(imagePreview);
              previewUrls.current.delete(imagePreview);
              setImageFile(null);
              setImagePreview("");
            }}
            className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-[#68738b] hover:bg-[#f4f1ff]"
            aria-label="Remove selected photo"
          >
            <X size={14} /> Remove
          </button>
        </div>}
        <button
          type="button"
          disabled={loading || usageSaving}
          onClick={() => imageInputRef.current?.click()}
          className="mb-2 inline-flex flex-wrap items-center gap-2 rounded-lg border border-[#e6e1f7] bg-white px-3 py-2 text-left text-xs font-bold text-[#5e4bc1] hover:bg-[#f7f5ff] disabled:opacity-50"
        >
          <ImagePlus size={15} /> Attach question photo
          <span className="font-normal text-[#8994aa]">JPG, PNG, WEBP, HEIC/HEIF · max 5 MB</span>
        </button>
      </>}
      <textarea
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); ask(); } }}
        placeholder={messages.length ? "Ask a follow-up..." : "Type your doubt..."}
        maxLength={2000}
        disabled={loading}
        aria-label="Ask the AI tutor"
        className="h-24 w-full resize-y rounded-xl border border-[#ddd8f6] bg-white p-3 text-sm outline-none disabled:opacity-60"
      />
      <button type="submit" disabled={loading || usageSaving || (!draft.trim() && !imageFile)} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#f0edff] px-4 py-2.5 text-sm font-bold text-[#5e4bc1] transition hover:bg-[#e5e0ff] disabled:cursor-not-allowed disabled:opacity-50">
        {loading ? <>Thinking…</> : <><Send size={16} /> Ask tutor</>}
      </button>
    </form>}

    {hasQuestionContext && <div className="mt-3 flex flex-wrap gap-2">
      {!hintRequested && <button type="button" onClick={showHint} className="inline-flex items-center gap-1.5 rounded-lg border border-[#e6e1f7] bg-white px-2.5 py-1.5 text-xs font-bold text-[#5e4bc1] hover:bg-[#f7f5ff]">
        <BrainCircuit size={13} />Get a hint
      </button>}
      {!usedToday && !sessionInProgress && !pendingClaimToken && !usageLoading && !usageError && <>
        {suggestions.map(([label, action]) => <button key={label} type="button" disabled={loading || usageSaving} onClick={() => ask({ action, label })} className="inline-flex items-center gap-1.5 rounded-lg border border-[#e6e1f7] bg-white px-2.5 py-1.5 text-xs font-bold text-[#5e4bc1] hover:bg-[#f7f5ff] disabled:opacity-50"><BrainCircuit size={13} />{label}</button>)}
        {messages.length > 0 && <button type="button" disabled={loading || usageSaving} onClick={clearChat} className="px-2 py-1.5 text-xs font-bold text-[#8994aa] hover:text-[#5e4bc1] disabled:opacity-50">Clear chat</button>}
      </>}
    </div>}

    {error && <p role="alert" className="mt-3 rounded-lg bg-[#fff1f1] p-2.5 text-xs font-bold leading-5 text-[#a34e5c]">{error}</p>}
    {children}
  </>;
}
