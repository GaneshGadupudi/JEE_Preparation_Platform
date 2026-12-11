import {
  BookOpen,
  BrainCircuit,
  GraduationCap,
  LayoutDashboard,
  Library,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type LoadingVariant = "public" | "dashboard" | "practice" | "resources" | "mentor" | "admin" | "auth";

type LoadingExperienceProps = {
  variant?: LoadingVariant;
  title?: string;
  description?: string;
  compact?: boolean;
};

const variants: Record<LoadingVariant, {
  icon: LucideIcon;
  title: string;
  description: string;
  iconClass: string;
}> = {
  public: {
    icon: GraduationCap,
    title: "Preparing your learning space",
    description: "Gathering your study resources and getting everything ready.",
    iconClass: "bg-[#eef0ff] text-[#6358c9]",
  },
  dashboard: {
    icon: LayoutDashboard,
    title: "Building your dashboard",
    description: "Organizing your study plan, progress, and next best step.",
    iconClass: "bg-[#eef0ff] text-[#6358c9]",
  },
  practice: {
    icon: BrainCircuit,
    title: "Finding the right questions",
    description: "Preparing a focused practice set for your selected subject.",
    iconClass: "bg-[#f0edff] text-[#7564ed]",
  },
  resources: {
    icon: Library,
    title: "Opening your study library",
    description: "Loading chapter notes, topics, and curriculum resources.",
    iconClass: "bg-[#e9f8f4] text-[#278f82]",
  },
  mentor: {
    icon: BookOpen,
    title: "Opening your mentor desk",
    description: "Loading solution requests and your mentoring workspace.",
    iconClass: "bg-[#fef3e4] text-[#b67821]",
  },
  admin: {
    icon: ShieldCheck,
    title: "Checking admin access",
    description: "Verifying your account and preparing the management tools.",
    iconClass: "bg-[#eef0ff] text-[#6358c9]",
  },
  auth: {
    icon: Sparkles,
    title: "Setting up your session",
    description: "Securely preparing your account experience.",
    iconClass: "bg-[#f0edff] text-[#7564ed]",
  },
};

function SkeletonLine({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`loading-shimmer block h-2.5 rounded-full bg-[#e7eaf2] ${className}`} />;
}

export default function LoadingExperience({
  variant = "public",
  title,
  description,
  compact = false,
}: LoadingExperienceProps) {
  const config = variants[variant];
  const Icon = config.icon;

  return (
    <div
      className={compact ? "w-full" : "grid min-h-screen place-items-center bg-[#f7f8fc] px-5 py-12"}
      role="status"
      aria-live="polite"
      aria-label={title || config.title}
    >
      <div className={compact ? "rounded-2xl border border-[#e4e8f1] bg-white p-5" : "w-full max-w-md rounded-3xl border border-[#e4e8f1] bg-white p-6 shadow-[0_18px_50px_rgba(41,46,78,.08)] sm:p-8"}>
        <div className="flex items-center gap-4">
          <span className={`loading-orbit grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${config.iconClass}`}>
            <Icon size={23} strokeWidth={2} />
          </span>
          <div className="min-w-0">
            <p className="text-base font-extrabold text-[#27314c]">{title || config.title}</p>
            <p className="mt-1 text-xs leading-5 text-[#73809b]">{description || config.description}</p>
          </div>
        </div>
        <div className="mt-6 space-y-3" aria-hidden="true">
          <SkeletonLine className="w-full" />
          <SkeletonLine className="w-[84%]" />
          <div className="grid grid-cols-3 gap-2 pt-1">
            <span className="loading-shimmer h-16 rounded-xl bg-[#eff1f7]" />
            <span className="loading-shimmer h-16 rounded-xl bg-[#eff1f7] [animation-delay:120ms]" />
            <span className="loading-shimmer h-16 rounded-xl bg-[#eff1f7] [animation-delay:240ms]" />
          </div>
        </div>
      </div>
    </div>
  );
}
