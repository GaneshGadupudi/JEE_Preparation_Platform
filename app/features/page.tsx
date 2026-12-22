import {
  BarChart3,
  Bell,
  BookMarked,
  BookOpen,
  Bot,
  CalendarCheck,
  Clock3,
  Flame,
  Library,
  NotebookPen,
  PencilLine,
  ShieldCheck,
  Sparkles,
  Target,
  Timer,
  Trophy,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import ContentPage, { Card } from "@/components/ContentPage";
import { IconBadge, SectionHeading } from "@/components/ui";

type Feature = {
  icon: LucideIcon;
  title: string;
  description: string;
  note?: string;
};

type FeatureGroup = {
  eyebrow: string;
  title: string;
  intro: string;
  features: Feature[];
};

const featureGroups: FeatureGroup[] = [
  {
    eyebrow: "Plan & learn",
    title: "Make each study session count",
    intro: "Build a practical routine around your exam target, available time, and what you have already covered.",
    features: [
      {
        icon: CalendarCheck,
        title: "Personal study plan",
        description: "Daily tasks adapt to your exam date, study hours, syllabus progress, and recent practice. Missed work is carried forward selectively.",
      },
      {
        icon: Clock3,
        title: "Exam countdown & syllabus coverage",
        description: "Track the time remaining, completed chapters, and upcoming targets so you can plan revision before exam day.",
      },
      {
        icon: BookOpen,
        title: "Guided chapter study",
        description: "Explore available chapter and topic overviews, concepts, formulas, and key points, then continue into practice or a quiz.",
        note: "Study content and quizzes vary by chapter.",
      },
    ],
  },
  {
    eyebrow: "Practice & test",
    title: "Build confidence by solving questions",
    intro: "Move from focused daily work to chapter practice and timed exams, with feedback along the way.",
    features: [
      {
        icon: PencilLine,
        title: "Daily Practice",
        description: "Work through a focused set across Physics, Chemistry, and Mathematics, then review your marks, accuracy, time, and topics to revisit.",
      },
      {
        icon: BookMarked,
        title: "Practice Questions",
        description: "Find admin-reviewed questions by subject, chapter, and topic, and get explanations as you work through them.",
      },
      {
        icon: Library,
        title: "Previous-year questions",
        description: "Practice published JEE Main and JEE Advanced questions, narrowed down by subject, chapter, or topic.",
      },
      {
        icon: Timer,
        title: "Timed mock tests",
        description: "Use a question navigator, mark questions for review, and see results, solutions, score trends, and chapters to strengthen.",
        note: "Mock tests are not available on phones.",
      },
      {
        icon: Trophy,
        title: "Weekly challenge",
        description: "Register for a scheduled timed challenge or try past contests virtually. Compare results on the leaderboard when participation allows.",
        note: "Challenge attempts are not available on phones.",
      },
    ],
  },
  {
    eyebrow: "Progress & focus",
    title: "See what is improving and what needs work",
    intro: "Use your actual practice and test activity to decide what to focus on next.",
    features: [
      {
        icon: BarChart3,
        title: "Progress insights",
        description: "Review questions answered, accuracy by subject and chapter, strong and weak areas, weekly study time, and mock-test trends.",
        note: "Practice history is stored in this browser on this device; it is not synced to your account.",
      },
      {
        icon: NotebookPen,
        title: "Mistake book",
        description: "Keep missed questions from practice and tests in one place, record why you missed them, and mark them for revision.",
      },
      {
        icon: Flame,
        title: "Streaks & achievements",
        description: "Follow your study consistency and earn milestones as you complete real study and practice activity.",
      },
      {
        icon: Target,
        title: "Goal tracking",
        description: "Set a target percentile and compare its estimated marks with your recent mock-test average.",
        note: "The comparison appears after you have taken at least two mock tests.",
      },
      {
        icon: Bell,
        title: "In-app reminders & weekly summary",
        description: "See relevant reminders for study tasks, challenges, group invitations, and mentor solutions, and email a weekly progress summary when mail delivery is configured.",
      },
    ],
  },
  {
    eyebrow: "Help & community",
    title: "Get support when you need it",
    intro: "Ask for an explanation, request a handwritten solution, or study alongside a small group.",
    features: [
      {
        icon: Bot,
        title: "AI Tutor",
        description: "Get hints and question-specific help, ask follow-up questions, or open a separate tutor chat and attach a photo of a question.",
      },
      {
        icon: Sparkles,
        title: "Mentor-written solutions",
        description: "Send mentors a question by text or photo and view their handwritten solution when it is delivered.",
        note: "Delivered solutions remain available for 30 days.",
      },
      {
        icon: Users,
        title: "Study circles",
        description: "Create a private group or join with an invite code, invite friends by email, and compare weekly progress on the group leaderboard.",
      },
    ],
  },
  {
    eyebrow: "Resources & your profile",
    title: "Set up a workspace that fits you",
    intro: "Choose your preparation targets and find the study material currently available in the curriculum.",
    features: [
      {
        icon: Library,
        title: "Searchable resources",
        description: "Search the curriculum and filter by subject to find chapter resources and open handwritten PDF notes where available.",
        note: "Some chapters do not yet have notes.",
      },
      {
        icon: ShieldCheck,
        title: "Personal study preferences",
        description: "Set your target exam (JEE Main, JEE Advanced, or EAMCET) and date, preparation stage, available study hours, subject focus, and personal goal.",
      },
      {
        icon: Clock3,
        title: "Light & dark themes",
        description: "Switch the interface theme from the dashboard, mentor workspace, or admin workspace.",
      },
    ],
  },
  {
    eyebrow: "For mentors & administrators",
    title: "Dedicated content workspaces",
    intro: "Role-restricted tools support the people who prepare and maintain learning content.",
    features: [
      {
        icon: PencilLine,
        title: "Mentor question & solution tools",
        description: "Approved mentors can generate and verify questions for their assigned subject and respond to students with handwritten solutions.",
      },
      {
        icon: ShieldCheck,
        title: "Admin review & publishing",
        description: "Administrators review and publish daily-practice questions, manage previous-year questions, and configure chapter weightage.",
      },
    ],
  },
];

export default function FeaturesPage() {
  return (
    <ContentPage
      eyebrow="Features"
      title="Everything for a more focused JEE preparation"
      intro="Plan your study, practice with purpose, get support, and use your results to decide what to do next. Here is what is available on the platform today."
      wide
    >
      <div className="mt-10 space-y-14">
        {featureGroups.map((group) => (
          <section key={group.title}>
            <SectionHeading eyebrow={group.eyebrow} title={group.title} intro={group.intro} />
            <div className="mt-5 grid items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {group.features.map((feature) => (
                <Card key={feature.title} interactive className="h-full">
                  <IconBadge icon={feature.icon} />
                  <h3 className="mt-5 text-lg font-extrabold text-[#303b53]">{feature.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-[#718098]">{feature.description}</p>
                  {feature.note && (
                    <p className="mt-3 border-t border-[#edf0f5] pt-3 text-xs leading-5 text-[#8994aa]">
                      {feature.note}
                    </p>
                  )}
                </Card>
              ))}
            </div>
          </section>
        ))}
      </div>
    </ContentPage>
  );
}
