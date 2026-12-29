"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CallScreen } from "./call-screen";
import { create, regenerate, send, stop, useChats } from "./chats";
import { Companion, type Mood } from "./companion";
import { Composer } from "./composer";
import { Icon, IconButton } from "./icons";
import { MessageView } from "./message";
import { Sidebar } from "./sidebar";
import { useCall } from "./use-call";

const EXAMPLES = [
  "What are the five most expensive items?",
  "Compare structural and electrical costs",
  "How many plumbing lines have no material rate?",
  "What does the estimate exclude?",
];
const SIDEBAR_KEY = "cv.sidebar";
const phone = () => matchMedia("(max-width: 767px)").matches;

export default function Workspace() {
  const chats = useChats();
  const [activeId, setActiveId] = useState("");
  const [ready, setReady] = useState(false);
  // Layout only glides after the first view is in place, not while restoring it.
  const [settled, setSettled] = useState(false);
  const [open, setOpen] = useState(true);
  const [input, setInput] = useState("");
  const [done, setDone] = useState("");
  const [atEnd, setAtEnd] = useState(true);
  const active = useRef("");
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const box = useRef<HTMLTextAreaElement>(null);

  const chat = chats.find((c) => c.id === activeId);
  const messages = chat?.messages ?? [];
  const last = messages.at(-1);
  const busy = !!last?.pending;
  const empty = !messages.length;

  /** The open chat lives in the address bar, so refresh and Back both work. */
  const go = useCallback((id: string, record = true) => {
    active.current = id;
    stick.current = true;
    setActiveId(id);
    setDone("");
    if (record) history.pushState(null, "", id ? `?chat=${id}` : location.pathname);
  }, []);

  useEffect(() => {
    const fromUrl = () => go(new URLSearchParams(location.search).get("chat") ?? "", false);
    fromUrl();
    setOpen(!phone() && localStorage.getItem(SIDEBAR_KEY) !== "closed");
    setReady(true);
    const settle = setTimeout(() => setSettled(true), 150);
    if (!phone()) box.current?.focus();
    window.addEventListener("popstate", fromUrl);
    const media = matchMedia("(max-width: 767px)");
    const onResize = () => setOpen(!media.matches && localStorage.getItem(SIDEBAR_KEY) !== "closed");
    media.addEventListener("change", onResize);
    void fetch("/api/chat").catch(() => {});
    window.speechSynthesis?.getVoices();
    return () => {
      clearTimeout(settle);
      window.removeEventListener("popstate", fromUrl);
      media.removeEventListener("change", onResize);
    };
  }, [go]);

  // A short, happy moment when an answer lands.
  const wasBusy = useRef("");
  useEffect(() => {
    if (busy) wasBusy.current = last!.id;
    else if (last && wasBusy.current === last.id) {
      wasBusy.current = "";
      if (last.error || last.stopped) return;
      setDone(last.id);
      const t = setTimeout(() => setDone(""), 1800);
      return () => clearTimeout(t);
    }
  }, [busy, last]);

  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  // Opening the workings makes the page taller without a scroll event.
  useEffect(() => {
    const el = scroller.current;
    const content = el?.firstElementChild;
    if (!el || !content) return;
    const observer = new ResizeObserver(() => setAtEnd(el.scrollHeight - el.scrollTop - el.clientHeight < 80));
    observer.observe(content);
    return () => observer.disconnect();
  }, [activeId, empty]);

  const ask = useCallback(
    (question: string, options?: Parameters<typeof send>[2]) => {
      let id = active.current;
      if (!id) go((id = create(question)));
      stick.current = true;
      return send(id, question, options);
    },
    [go],
  );
  const call = useCall(useCallback((q, onText, signal) => ask(q, { mode: "voice", signal, onText }), [ask]));

  const submit = (text: string) => {
    const question = text.trim();
    if (!question || busy) return;
    // An address for a deleted chat starts a new one instead.
    if (activeId && !chat) active.current = "";
    setInput("");
    void ask(question);
  };
  const toggleSidebar = () => {
    if (!phone()) localStorage.setItem(SIDEBAR_KEY, open ? "closed" : "open");
    setOpen(!open);
  };
  const newChat = () => {
    go("");
    if (phone()) setOpen(false);
    else box.current?.focus();
  };

  const inCall = call.phase !== "idle";
  const mood: Mood = last?.error ? "error" : busy ? (last.content || last.steps?.length ? "working" : "thinking") : last && done === last.id ? "success" : "idle";

  return (
    <>
      <div className={`flex h-dvh transition-opacity duration-300 ${ready ? "" : "opacity-0"}`} inert={inCall}>
        <Sidebar chats={chats} activeId={activeId} open={open} onToggle={toggleSidebar} onNew={newChat} onSelect={(id) => { go(id); if (phone()) setOpen(false); }} />

        <div className="relative flex min-w-0 flex-1 flex-col">
          <header className="flex h-14 shrink-0 items-center gap-1 px-2.5">
            {!open && <IconButton name="panel" label="Open sidebar" onClick={toggleSidebar} />}
            {!open && <IconButton name="compose" label="New chat" onClick={newChat} />}
            <h1 className="min-w-0 truncate px-2 text-[15px] font-medium">{chat?.title ?? "1527 Lincoln estimate"}</h1>
          </header>

          <main
            ref={scroller}
            onScroll={(e) => {
              const el = e.currentTarget;
              stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
              setAtEnd(stick.current);
            }}
            className={`min-h-0 basis-0 overflow-y-auto ${empty ? "flex grow flex-col justify-end" : "grow"}`}
          >
            {empty ? (
              <div className="mx-auto w-full max-w-3xl px-4 pb-7 text-center sm:px-6">
                <Companion full mood={input ? "listening" : "idle"} className="rise mx-auto h-[min(24vh,176px)]" />
                <h2 className="rise mt-5 text-balance text-[clamp(1.6rem,4vw,2.25rem)] font-medium leading-tight tracking-[-0.02em]">What do you want to know about 1527 Lincoln?</h2>
              </div>
            ) : (
              <div key={activeId} className="appear mx-auto max-w-3xl space-y-8 px-4 pb-10 pt-4 sm:px-6">
                {messages.map((m) => (
                  <MessageView key={m.id} m={m} last={m === last} mood={m === last ? mood : "idle"} busy={busy} onRegenerate={() => regenerate(activeId)} />
                ))}
              </div>
            )}
          </main>

          <div className="relative mx-auto w-full max-w-3xl px-3 sm:px-6">
            {!empty && !atEnd && (
              <button type="button" aria-label="Go to latest" title="Go to latest" onClick={() => scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" })} className="rise absolute -top-12 left-1/2 -ml-[18px] grid size-9 place-items-center rounded-full border border-line bg-page shadow-sm hover:bg-raised">
                <Icon name="down" size={16} />
              </button>
            )}
            {call.problem && !inCall && <p role="alert" className="mb-2 text-sm text-danger">{call.problem}</p>}
            <Composer box={box} value={input} busy={busy} onChange={setInput} onSend={() => submit(input)} onStop={() => stop(activeId)} onCall={call.start} />
          </div>

          <div className={`shrink-0 basis-0 overflow-hidden ${settled ? "transition-[flex-grow] duration-500 ease-glide" : ""} ${empty ? "grow" : "grow-0"}`}>
            {empty && (
              <ul className="rise mx-auto grid max-w-3xl gap-x-6 px-4 pt-4 sm:grid-cols-2 sm:px-8">
                {EXAMPLES.map((q) => (
                  <li key={q}><button type="button" onClick={() => submit(q)} className="w-full rounded-md px-2.5 py-2 text-left text-[15px] text-soft hover:bg-raised hover:text-ink">{q}</button></li>
                ))}
              </ul>
            )}
          </div>
          <p className="shrink-0 px-4 py-2.5 text-center text-[13px] text-soft">Every figure comes from the workbook.</p>
        </div>
      </div>
      {inCall && <CallScreen call={call} />}
    </>
  );
}
