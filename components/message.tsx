"use client";

import { memo, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Step } from "@/lib/agent/types";

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  steps?: Step[];
  pending?: boolean;
  error?: string;
  ms?: number;
  model?: string;
  viaCall?: boolean;
};

const LABEL: Record<string, string> = { run_sql: "Query", search_items: "Search", read_rows: "Read rows" };

const show = (key: string, v: string | number | null) =>
  typeof v === "number" && !/^(line|excel_row|first_line|id)$/.test(key) ? v.toLocaleString("en-US", { maximumFractionDigits: 4 }) : (v ?? "");

function Work({ steps }: { steps: Step[] }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="w-fit cursor-pointer text-muted hover:text-ink">How I got this</summary>
      <div className="mt-2 space-y-4 border-l-2 border-line pl-4">
        {steps.map((s, i) => (
          <div key={i} className="space-y-2">
            <p className="text-muted">
              {LABEL[s.tool] ?? s.tool}: {s.error ? "failed" : `${s.total.toLocaleString()} ${s.total === 1 ? "row" : "rows"} in ${s.ms} ms`}
            </p>
            <pre className="scroll-x whitespace-pre-wrap font-mono text-xs">{String(s.input.sql ?? s.input.query ?? `${s.input.tab}, rows ${s.input.from_row} to ${s.input.to_row}`)}</pre>
            {s.rows.length > 0 && (
              <div className="scroll-x max-h-64 overflow-y-auto">
                <table className="data">
                  <thead><tr>{Object.keys(s.rows[0]).map((k) => <th key={k}>{k.replaceAll("_", " ")}</th>)}</tr></thead>
                  <tbody>{s.rows.map((r, j) => <tr key={j}>{Object.entries(r).map(([k, v]) => <td key={k}>{show(k, v)}</td>)}</tr>)}</tbody>
                </table>
              </div>
            )}
          </div>
        ))}
      </div>
    </details>
  );
}

export const MessageView = memo(function MessageView({ m, onRetry }: { m: Message; onRetry?: () => void }) {
  const [copied, setCopied] = useState(false);
  if (m.role === "user")
    return (
      <div className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-ink px-4 py-2.5 text-paper">{m.content}</div>
    );
  return (
    <div>
      <div className="answer break-words leading-relaxed">
        <Markdown remarkPlugins={[remarkGfm]} components={{ table: ({ children }) => <div className="scroll-x"><table className="data">{children}</table></div> }}>
          {m.content}
        </Markdown>
      </div>
      {m.pending && !m.content && (
        <p role="status" className="animate-pulse text-muted motion-reduce:animate-none">{m.steps?.length ? "Reading the results" : "Looking through the sheet"}</p>
      )}
      {m.error && (
        <p role="alert" className="text-accent">
          {m.error} {onRetry && <button className="ml-1 underline" onClick={onRetry}>Try again</button>}
        </p>
      )}
      {!m.pending && !!m.steps?.length && <Work steps={m.steps} />}
      {!m.pending && m.content && (
        <div className="mt-2 flex gap-4 text-xs text-muted">
          <button
            className="hover:text-ink"
            onClick={async () => {
              await navigator.clipboard.writeText(m.content);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? "Copied" : "Copy"}
          </button>
          {m.ms !== undefined && <span title={m.model}>{(m.ms / 1000).toFixed(1)} s</span>}
          {m.viaCall && <span>From call</span>}
        </div>
      )}
    </div>
  );
});
