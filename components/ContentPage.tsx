import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import { Eyebrow } from "@/components/ui";
import type { ReactNode } from "react";

type ContentPageProps = {
  title: string;
  intro?: string;
  eyebrow?: string;
  children?: ReactNode;
  wide?: boolean;
};

export default function ContentPage({ title, intro, eyebrow, children, wide = false }: ContentPageProps) {
  return <><SiteHeader active={title} /><main className="py-10 sm:py-16"><div className={`mx-auto px-5 ${wide ? "max-w-[1120px]" : "max-w-[760px]"}`}>{eyebrow && <Eyebrow className="mb-3">{eyebrow}</Eyebrow>}<h1 className="text-3xl font-extrabold tracking-tight text-[#18223c] sm:text-4xl">{title}</h1>{intro && <p className="mt-4 text-base leading-7 text-[#69758d] sm:text-lg sm:leading-8">{intro}</p>}{children}</div></main><SiteFooter /></>;
}

type CardProps = { children?: ReactNode; className?: string; interactive?: boolean };

export function Card({ children, className = "", interactive = false }: CardProps) {
  return <article className={`min-w-0 rounded-2xl border border-[#e0e5ef] bg-white p-4 sm:p-6 ${interactive ? "transition duration-200 hover:-translate-y-0.5 hover:border-[#c9c6f5] hover:shadow-lg hover:shadow-indigo-100" : ""} ${className}`}>{children}</article>;
}
