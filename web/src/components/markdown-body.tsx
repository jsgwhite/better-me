import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { safeHref } from "@/lib/reading-markdown";

/**
 * Renders a reading's Markdown. Raw HTML in the source is not rendered
 * (react-markdown's default), links are filtered through safeHref, and
 * external links open in a new tab without a referrer.
 */
export function MarkdownBody({ source }: { source: string }) {
  return (
    <div className="space-y-4 text-[14px] leading-relaxed text-neutral-200">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: (p) => <h2 className="mt-6 text-xl font-semibold text-neutral-100" {...strip(p)} />,
          h2: (p) => <h2 className="mt-6 text-lg font-semibold text-neutral-100" {...strip(p)} />,
          h3: (p) => <h3 className="mt-5 text-base font-semibold text-neutral-100" {...strip(p)} />,
          h4: (p) => <h4 className="mt-4 text-sm font-semibold text-neutral-100" {...strip(p)} />,
          p: (p) => <p {...strip(p)} />,
          ul: (p) => <ul className="list-disc space-y-1 pl-6" {...strip(p)} />,
          ol: (p) => <ol className="list-decimal space-y-1 pl-6" {...strip(p)} />,
          blockquote: (p) => (
            <blockquote className="border-l-2 border-neutral-700 pl-4 text-neutral-300" {...strip(p)} />
          ),
          hr: () => <hr className="border-neutral-800" />,
          a: ({ href, children }) => {
            const safe = safeHref(href);
            if (!safe) return <span>{children}</span>;
            const external = /^https?:/.test(safe);
            return (
              <a
                href={safe}
                className="text-amber-500 underline hover:text-amber-400"
                {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              >
                {children}
              </a>
            );
          },
          pre: (p) => (
            <pre
              className="overflow-x-auto rounded-md border border-neutral-800 bg-neutral-900 p-3 text-[13px]"
              {...strip(p)}
            />
          ),
          code: ({ className, children }) => (
            <code className={className ?? "rounded bg-neutral-900 px-1 py-0.5 text-[13px]"}>{children}</code>
          ),
          table: (p) => (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]" {...strip(p)} />
            </div>
          ),
          th: (p) => <th className="border border-neutral-800 px-2 py-1 font-semibold" {...strip(p)} />,
          td: (p) => <td className="border border-neutral-800 px-2 py-1 align-top" {...strip(p)} />,
        }}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}

/** react-markdown passes `node`; it must not reach the DOM. */
function strip<T extends { node?: unknown }>(props: T): Omit<T, "node"> {
  const { node: _node, ...rest } = props;
  void _node;
  return rest;
}
