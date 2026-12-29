"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { CallBar, CallScreen } from "./call-screen";
import { useAccount, watchAccount } from "../lib/account";
import { create, regenerate, send, setOwner, stop, useChats } from "../lib/chats";
import { Companion, type Mood } from "./companion";
import { Composer } from "./composer";
import { Icon, IconButton } from "./icons";
import { activity, MessageView } from "./message";
import { Sidebar } from "./sidebar";
import { warmGreeting } from "../lib/speech";
import { useCall } from "../lib/use-call";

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
  const [docked, setDocked] = useState(false);
  const [greeting, setGreeting] = useState(true);
  const { user } = useAccount();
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
    warmGreeting();
    return () => {
      clearTimeout(settle);
      window.removeEventListener("popstate", fromUrl);
      media.removeEventListener("change", onResize);
    };
  }, [go]);

  useEffect(() => watchAccount((uid) => void setOwner(uid)), []);
  useEffect(() => {
    const t = setTimeout(() => setGreeting(false), 3200);
    // Tells each glass control where the pointer is, for its highlight.
    const shine = (e: PointerEvent) => {
      const el = (e.target as Element).closest?.<HTMLElement>(".glass");
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`);
      el.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    document.addEventListener("pointermove", shine, { passive: true });
    return () => {
      clearTimeout(t);
      document.removeEventListener("pointermove", shine);
    };
  }, []);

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
  const startCall = () => {
    setDocked(false);
    call.start();
  };
  /** Timmy glides between the full call and the docked bar. */
  const dock = (next: boolean) => {
    const set = () => flushSync(() => setDocked(next));
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(set);
    else set();
  };
  const mood: Mood = last && done === last.id ? "success" : last ? activity(last)[0] : "idle";

  return (
    <>
      <div className={`flex h-dvh transition-opacity duration-300 ${ready ? "" : "opacity-0"}`} inert={inCall && !docked}>
        <Sidebar chats={chats} activeId={activeId} open={open} onToggle={toggleSidebar} onNew={newChat} onSelect={(id) => { go(id); if (phone()) setOpen(false); }} />

        <div className="relative flex min-w-0 flex-1 flex-col">
          <header className="relative flex h-14 shrink-0 items-center gap-1 px-2.5">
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
            className={`min-h-0 basis-0 ${empty ? "flex grow-[1.5] flex-col justify-end overflow-hidden max-sm:grow" : "-mb-16 grow overflow-y-auto"}`}
          >
            {empty ? (
              <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-col px-4 pb-7 text-center sm:px-6">
                <Companion mood={input ? "listening" : greeting ? "greeting" : "idle"} className="rise mx-auto h-[min(23vh,180px)] min-h-0 shrink" />
                <h2 className="rise mt-5 shrink-0 text-balance text-[clamp(1.6rem,4vw,2.25rem)] font-medium leading-tight tracking-[-0.02em]">{user ? `Hi ${user.name.split(" ")[0]}, what` : "Hi, I’m Timmy. What"} do you want to know about 1527 Lincoln?</h2>
              </div>
            ) : (
              <div key={activeId} className="appear mx-auto max-w-3xl space-y-8 px-4 pb-24 pt-4 sm:px-6">
                {messages.map((m) => (
                  <MessageView key={m.id} m={m} last={m === last} mood={m === last ? mood : "idle"} busy={busy} onRegenerate={() => regenerate(activeId)} />
                ))}
              </div>
            )}
          </main>

          <div className="relative mx-auto w-full max-w-3xl px-3 sm:px-6">
            {!empty && !atEnd && (
              <button type="button" aria-label="Go to latest" title="Go to latest" onClick={() => scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" })} className="rise absolute -top-12 left-1/2 -ml-[18px] glass grid size-9 place-items-center rounded-full border border-line bg-page">
                <Icon name="down" size={16} />
              </button>
            )}
            {call.problem && !inCall && <p role="alert" className="mb-2 text-sm text-danger">{call.problem}</p>}
            {inCall && docked && <CallBar call={call} onExpand={() => dock(false)} />}
            <Composer box={box} value={input} busy={busy} inCall={inCall} onChange={setInput} onSend={() => submit(input)} onStop={() => stop(activeId)} onCall={startCall} />
          </div>

          <div className={`shrink-0 basis-0 overflow-hidden ${settled ? "transition-[flex-grow] duration-500 ease-glide" : ""} ${empty ? "-mx-2 grow px-2 pb-4" : "grow-0"}`}>
            {empty && (
              <ul className="rise mx-auto grid max-w-3xl gap-x-6 px-4 pt-4 sm:grid-cols-2 sm:px-8">
                {EXAMPLES.map((q) => (
                  <li key={q}><button type="button" onClick={() => submit(q)} className="glass w-full px-3 py-2.5 text-left text-[15px] text-soft hover:text-ink">{q}</button></li>
                ))}
              </ul>
            )}
          </div>
          <p className="relative shrink-0 px-4 py-2.5 text-center text-[13px] text-soft">Every figure comes from the workbook.</p>
        </div>
      </div>
      {inCall && !docked && <CallScreen call={call} onMinimize={() => dock(true)} />}
    </>
  );
}
