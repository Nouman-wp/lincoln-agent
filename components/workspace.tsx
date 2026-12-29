"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ask as askServer } from "@/lib/ask";
import type { Mode } from "@/lib/agent/types";
import { useCall } from "@/lib/voice/use-call";
import { CallScreen } from "./call-screen";
import { Icon } from "./icons";
import { MessageView, type Message } from "./message";

const EXAMPLES = [
  "What is the total cost of the BOM?",
  "What are the five most expensive items?",
  "Compare structural and electrical costs",
  "How many plumbing lines have no material rate?",
  "What does the estimate exclude?",
  "What is the material rate for the 36-inch grab bar?",
];

export default function Workspace() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const store = useRef<Message[]>([]);
  const request = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const box = useRef<HTMLTextAreaElement>(null);

  const commit = useCallback((next: Message[]) => {
    store.current = next;
    setMessages(next);
  }, []);

  /** Sends a question and resolves to an error message, or null when it worked. */
  const send = useCallback(
    async (question: string, mode: Mode, signal: AbortSignal, onText?: (t: string) => void) => {
      const id = crypto.randomUUID();
      const history = store.current.filter((m) => m.content && !m.error);
      const draft: Message = { id, role: "assistant", content: "", steps: [], pending: true, viaCall: mode === "voice" };
      commit([...store.current, { id: `${id}-q`, role: "user", content: question }, draft]);
      const patch = (p: Partial<Message>) => commit(store.current.map((m) => (m.id === id ? { ...m, ...p } : m)));
      const current = () => store.current.find((m) => m.id === id)!;
      stick.current = true;
      let error: string | null = null;
      try {
        await askServer(
          [...history.map(({ role, content }) => ({ role, content: content.slice(0, 6000) })), { role: "user" as const, content: question }].slice(-9),
          mode,
          signal,
          (e) => {
            if (e.type === "text") {
              patch({ content: current().content + e.text });
              onText?.(e.text);
            } else if (e.type === "step") {
              // In chat, drop any lead-in words that came before the tool call.
              patch({ steps: [...current().steps!, e.step], ...(mode === "chat" && { content: "" }) });
              if (mode === "voice") onText?.(" ");
            } else if (e.type === "done") patch({ ms: e.ms, model: e.model });
            else error = e.message;
          },
        );
        if (!error && !current().content) error = "The answer was cut off. Please try again.";
      } catch (e) {
        if (!signal.aborted) error = e instanceof TypeError ? "Connection lost. Check your internet and try again." : (e as Error).message;
      }
      patch({ pending: false, ...(error && { error }), ...(signal.aborted && !current().content && { content: "Stopped." }) });
      return error;
    },
    [commit],
  );

  const call = useCall(useCallback((q, onText, signal) => send(q, "voice", signal, onText), [send]));

  const submit = useCallback(
    async (text: string) => {
      const question = text.trim();
      if (!question || request.current) return;
      const abort = new AbortController();
      request.current = abort;
      setBusy(true);
      setInput("");
      await send(question, "chat", abort.signal);
      request.current = null;
      setBusy(false);
      box.current?.focus();
    },
    [send],
  );

  const retry = () => {
    const list = store.current;
    const question = list.at(-2)?.content;
    if (!question) return;
    commit(list.slice(0, -2));
    void submit(question);
  };

  useEffect(() => {
    void fetch("/api/chat").catch(() => {});
    window.speechSynthesis?.getVoices();
  }, []);
  useEffect(() => {
    if (stick.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [messages]);

  const inCall = call.phase !== "idle";
  const callButton = "flex items-center gap-2 rounded-full bg-accent px-4 py-2 font-medium text-white hover:bg-orange-800 disabled:opacity-50";

  return (
    <>
      <div className="flex h-dvh flex-col" inert={inCall}>
        <header className="flex items-center justify-between gap-4 border-b border-line px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <h1 className="font-semibold leading-tight">Lincoln Estimate</h1>
            <p className="truncate text-sm text-muted">1527 Lincoln Blvd, priced BOM and estimate</p>
          </div>
          <div className="flex shrink-0 items-center gap-4">
            {messages.length > 0 && <button disabled={busy} onClick={() => commit([])} className="text-sm text-muted hover:text-ink disabled:opacity-50">New chat</button>}
            <button disabled={busy} onClick={call.start} className={callButton}><Icon name="phone" size={18} /> Call</button>
          </div>
        </header>

        <main
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
          className="min-h-0 flex-1 overflow-y-auto"
        >
          <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
            {messages.length === 0 ? (
              <div className="pt-[8vh]">
                <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">Ask the estimate anything.</h2>
                <p className="mt-3 max-w-prose text-muted">Every line, rate and note across all 335 tabs. Type a question, or call and talk it through.</p>
                <ul className="mt-8 grid border-t border-line sm:grid-cols-2 sm:gap-x-8">
                  {EXAMPLES.map((q) => (
                    <li key={q} className="border-b border-line">
                      <button onClick={() => submit(q)} className="w-full py-3 text-left hover:text-accent">{q}</button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="space-y-8">
                {messages.map((m, i) => <MessageView key={m.id} m={m} onRetry={m.error && i === messages.length - 1 ? retry : undefined} />)}
              </div>
            )}
          </div>
        </main>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit(input);
          }}
          className="mx-auto w-full max-w-3xl px-4 pb-4 sm:px-6 sm:pb-6"
        >
          {call.problem && !inCall && <p role="alert" className="mb-2 text-sm text-accent">{call.problem}</p>}
          <div className="flex items-end gap-2 rounded-2xl border border-line bg-sheet p-2 focus-within:border-ink">
            <textarea
              ref={box}
              autoFocus
              rows={1}
              maxLength={1000}
              value={input}
              aria-label="Your question"
              placeholder="Ask about an item, trade, cost or drawing"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void submit(input);
                }
              }}
              className="field-sizing-content max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 outline-none focus-visible:outline-none placeholder:text-muted"
            />
            {busy ? (
              <button type="button" onClick={() => request.current?.abort()} aria-label="Stop" className="grid size-10 place-items-center rounded-xl bg-ink text-paper"><Icon name="stop" /></button>
            ) : (
              <button type="submit" disabled={!input.trim()} aria-label="Send" className="grid size-10 place-items-center rounded-xl bg-ink text-paper disabled:opacity-30"><Icon name="send" /></button>
            )}
          </div>
        </form>
      </div>
      {inCall && <CallScreen call={call} />}
    </>
  );
}
