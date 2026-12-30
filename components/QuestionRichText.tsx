import katex from "katex";
import type { HTMLAttributes, ReactNode } from "react";
import { splitMathSegments } from "@/lib/question-math.mjs";

type QuestionRichTextProps = Omit<HTMLAttributes<HTMLSpanElement>, "children"> & {
  children: ReactNode;
};

export default function QuestionRichText({ children, className = "", ...props }: QuestionRichTextProps) {
  const segments = splitMathSegments(children);
  return (
    <span {...props} className={className}>
      {segments.map((segment, index) => segment.math !== undefined
        ? <span
          key={index}
          className={segment.display ? "block overflow-x-auto py-1" : "inline"}
          dangerouslySetInnerHTML={{
            __html: katex.renderToString(segment.math, {
              displayMode: segment.display,
              output: "htmlAndMathml",
              strict: "ignore",
              throwOnError: false,
              trust: false,
            }),
          }}
        />
        : <span key={index}>{segment.text}</span>)}
    </span>
  );
}
