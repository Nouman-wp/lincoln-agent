"use client";

import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import python from "highlight.js/lib/languages/python";
import sql from "highlight.js/lib/languages/sql";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";

for (const [name, language] of Object.entries({ bash, javascript, json, python, sql })) hljs.registerLanguage(name, language);

export function CopyButton({ text, label = "Copy", className = "" }: { text: string; label?: string; className?: string }) {
  const [state, setState] = useState<"" | "Copied" | "Copy failed">("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("Copied");
    } catch {
      setState("Copy failed");
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState(""), 1600);
  };
  return (
    <button type="button" onClick={copy} className={`flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[13px] text-soft hover:bg-hover hover:text-ink ${className}`}>
      <Icon name={state === "Copied" ? "check" : "copy"} size={15} />
      <span aria-live="polite">{state || label}</span>
    </button>
  );
}

export function Code({ text, language = "" }: { text: string; language?: string }) {
  const known = hljs.getLanguage(language);
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-raised">
      <div className="flex items-center justify-between pl-3.5 pr-1.5 pt-1 text-[13px] text-soft">
        <span>{language === "sql" ? "SQL" : language || "Text"}</span>
        <CopyButton text={text} />
      </div>
      <pre className="overflow-x-auto px-3.5 pb-3.5 pt-1 font-mono text-[13px] leading-relaxed">
        {/* highlight.js escapes the source text */}
        {known ? <code dangerouslySetInnerHTML={{ __html: hljs.highlight(text, { language }).value }} /> : <code>{text}</code>}
      </pre>
    </div>
  );
}
