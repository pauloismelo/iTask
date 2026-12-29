import Link from "next/link";
import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { headingId } from "@/lib/help-text";

const text = (node: ReactNode): string =>
  Array.isArray(node) ? node.map(text).join("") : typeof node === "string" ? node : "";

/** An article's Markdown. Raw HTML in it is not rendered. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="flex flex-col gap-3 leading-relaxed break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h2: ({ children }) => (
            <h2 id={headingId(text(children))} className="mt-3 scroll-mt-16 text-lg font-semibold">
              {children}
            </h2>
          ),
          h3: ({ children }) => <h3 className="font-semibold">{children}</h3>,
          ul: ({ children }) => <ul className="flex list-disc flex-col gap-1 pl-5">{children}</ul>,
          ol: ({ children }) => <ol className="flex list-decimal flex-col gap-1 pl-5">{children}</ol>,
          a: ({ href = "", children }) => (
            <Link href={href} className="link underline">
              {children}
            </Link>
          ),
          table: ({ children }) => (
            <div role="region" tabIndex={0} className="surface overflow-x-auto">
              <table className="w-full text-left text-sm">{children}</table>
            </div>
          ),
          tr: ({ children }) => <tr className="border-b last:border-b-0">{children}</tr>,
          th: ({ children }) => <th className="bg-muted px-3 py-2 font-semibold">{children}</th>,
          td: ({ children }) => <td className="px-3 py-2 align-top">{children}</td>,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
