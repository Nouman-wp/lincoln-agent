"use client";

import { isValidElement, memo, type ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Step } from "@/agent/types";
import type { Message } from "../lib/chats";
import { Code, CopyButton } from "./code";
import { Companion, type Mood } from "./companion";
import { Icon } from "./icons";

const LABEL: Record<string, string> = {
  run_sql: "Queried the workbook",
  search_items: "Searched the items",
  read_rows: "Read rows",
  remember: "Saved a note about you",
  forget: "Removed a note",
  search_past_chats: "Looked through your past chats",
};

const ACTION: Record<string, [Mood, string]> = {
  search_items: ["searching", "Searching the items"],
  search_past_chats: ["searching", "Looking through past chats"],
  remember: ["noting", "Making a note"],
  forget: ["noting", "Updating my notes"],
};

/** What Timmy is doing for a message, taken from the agent's real steps. */
export function activity(m: Message): [Mood, string] {
  if (m.error) return ["error", ""];
  if (!m.pending) return ["idle", ""];
  const step = m.steps?.at(-1);
  if (step) return ACTION[step.tool] ?? ["working", "Reading the results"];
  return m.content ? ["working", ""] : ["thinking", "Thinking"];
}

const show = (key: string, v: string | number | null) =>
  typeof v === "number" && !/^(line|excel_row|first_line|id)$/.test(key) ? v.toLocaleString("en-US", { maximumFractionDigits: 4 }) : (v ?? "");

/** Queries come back on one line; break them at the main clauses to read. */
const pretty = (sql: string) => sql.replace(/\s+/g, " ").replace(/ (FROM|WHERE|GROUP BY|ORDER BY|LIMIT|HAVING|UNION ALL|UNION|LEFT JOIN|JOIN) /g, "\n$1 ").trim();

function Work({ steps }: { steps: Step[] }) {
  return (
    <details className="group mt-4 text-[14px]">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded-md text-soft hover:text-ink">
        <Icon name="chevron" size={14} className="transition-transform duration-200 group-open:rotate-90" />
        How I got this
      </summary>
      <div className="appear mt-3 space-y-5">
        {steps.map((s, i) => (
          <div key={i} className="space-y-2.5">
            <p className="text-soft">
              {LABEL[s.tool] ?? s.tool}. {s.error ? `This attempt failed: ${s.error}` : /remember|forget/.test(s.tool) ? "" : `${s.total.toLocaleString()} ${s.total === 1 ? "row" : "rows"} in ${s.ms} ms.`}
            </p>
            {s.input.sql ? <Code language="sql" text={pretty(String(s.input.sql))} /> : <Code text={String(s.input.query ?? s.input.fact ?? (s.input.id && `Note ${s.input.id}`) ?? `${s.input.tab}, rows ${s.input.from_row} to ${s.input.to_row}`)} />}
            {s.rows.length > 0 && (
              <div className="max-h-72 overflow-auto">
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

const textOf = (n: ReactNode): string =>
  Array.isArray(n) ? n.map(textOf).join("") : isValidElement<{ children?: ReactNode }>(n) ? textOf(n.props.children) : String(n ?? "");

const COMPONENTS: Components = {
  table: ({ children }) => <div className="overflow-x-auto"><table className="data">{children}</table></div>,
  a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>,
  pre: ({ children }) => {
    const language = isValidElement<{ className?: string }>(children) ? children.props.className?.match(/language-(\w+)/)?.[1] : undefined;
    return <Code language={language} text={textOf(children).trimEnd()} />;
  },
};

type Props = { m: Message; last: boolean; mood: Mood; busy: boolean; onRegenerate: () => void };

export const MessageView = memo(function MessageView({ m, last, mood, busy, onRegenerate }: Props) {
  if (m.role === "user")
    return <div className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-raised px-4 py-2.5 leading-relaxed">{m.content}</div>;

  const status = m.content ? "" : activity(m)[1];
  return (
    <div className="group/msg">
      {m.content && (
        <div className="answer break-words">
          <Markdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>{m.pending && m.content.split("**").length % 2 === 0 ? `${m.content.replace(/\*+$/, "")}**` : m.content}</Markdown>
        </div>
      )}
      {m.stopped && !m.content && <p className="text-soft">Stopped before an answer.</p>}
      {!m.pending && !!m.steps?.length && !!m.content && <Work steps={m.steps} />}
      {last && (
        <div className="mt-3 flex items-center gap-3">
          <Companion mood={mood} className="-ml-1.5 h-[76px] shrink-0" />
          {status && <p role="status" className="appear text-soft">{status}</p>}
          {m.error && <p role="alert" className="rise text-danger">{m.error}</p>}
        </div>
      )}
      {!last && m.error && <p className="text-danger">{m.error}</p>}
      {!m.pending && (
        <div className={`mt-1.5 flex flex-wrap items-center gap-1 text-[13px] text-soft ${last ? "appear" : "opacity-0 transition-opacity focus-within:opacity-100 group-hover/msg:opacity-100 [@media(hover:none)]:opacity-100"}`}>
          {m.content && <CopyButton text={m.content} className="-ml-2" />}
          {last && (
            <button type="button" disabled={busy} onClick={onRegenerate} className={`flex items-center glass gap-1.5 px-2 py-1.5 hover:text-ink ${m.content ? "" : "-ml-2"}`}>
              <Icon name="redo" size={15} /> {m.error || !m.content ? "Try again" : "Regenerate"}
            </button>
          )}
          {m.ms !== undefined && <span className="px-2" title={m.model}>{(m.ms / 1000).toFixed(1)} s</span>}
          {m.viaCall && <span className="px-2">From a call</span>}
        </div>
      )}
    </div>
  );
});
