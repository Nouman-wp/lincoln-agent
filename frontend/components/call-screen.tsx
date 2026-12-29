"use client";

import { useEffect, useRef, useState } from "react";
import type { Call } from "../lib/use-call";
import { Companion, type Mood } from "./companion";
import { Icon, IconButton } from "./icons";

const LABEL = { idle: "", listening: "Listening", thinking: "Checking the workbook", speaking: "Speaking" };
const FIGURE = { viewTransitionName: "call-figure" };

function useStatus({ phase, muted, problem, startedAt }: Call) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - startedAt) / 1000));
  const quiet = muted && phase === "listening";
  return {
    quiet,
    busy: phase === "speaking" || phase === "thinking",
    mood: (problem ? "error" : quiet ? "idle" : phase) as Mood,
    label: quiet ? "You are muted" : LABEL[phase],
    time: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`,
  };
}

function Controls({ call, busy, small }: { call: Call; busy: boolean; small?: boolean }) {
  const { muted, interrupt, end, toggleMute } = call;
  const round = `glass grid shrink-0 place-items-center rounded-full ${small ? "size-9" : "size-14"}`;
  const icon = small ? 17 : 22;
  return (
    <>
      <button type="button" onClick={toggleMute} aria-pressed={muted} aria-label={muted ? "Unmute" : "Mute"} title={muted ? "Unmute" : "Mute"} className={`${round} ${muted ? "solid bg-ink text-page" : "bg-raised"}`}><Icon name={muted ? "micOff" : "mic"} size={icon} /></button>
      <button type="button" onClick={interrupt} disabled={!busy} aria-label="Stop talking" title="Stop talking" className={`${round} bg-raised disabled:opacity-40`}><Icon name="stop" size={icon} /></button>
      <button type="button" onClick={end} aria-label="End call" title="End call" className={`${round} solid bg-[#cf3a22] text-white`}><Icon name="close" size={icon} /></button>
    </>
  );
}

export function CallScreen({ call, onMinimize }: { call: Call; onMinimize: () => void }) {
  const { phase, caption, problem, interrupt, end, toggleMute } = call;
  const { quiet, busy, mood, label, time } = useStatus(call);
  const screen = useRef<HTMLDivElement>(null);

  useEffect(() => screen.current?.focus(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") end();
      else if (e.code === "Space" && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        interrupt();
      } else if (e.key.toLowerCase() === "m") toggleMute();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [end, interrupt, toggleMute]);

  return (
    <div ref={screen} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Voice call" className="appear fixed inset-0 z-20 flex flex-col items-center justify-between bg-page px-6 py-8 outline-none">
      <IconButton name="shrink" label="Minimize call" onClick={onMinimize} className="absolute right-4 top-4" />
      <div className="text-center">
        <p className="font-medium">Timmy</p>
        <p className="text-sm tabular-nums text-soft">{time}</p>
      </div>

      <div className="flex min-h-0 w-full max-w-xl flex-1 flex-col items-center justify-center">
        <button type="button" onClick={interrupt} aria-label={busy ? "Interrupt" : "Send now"} style={FIGURE} className="relative shrink-0 rounded-xl">
          <Companion mood={mood} className="h-[min(34vh,250px)]" />
        </button>
        <p role="status" className="mt-6 text-soft">{label}</p>
        <p className="mt-4 max-h-44 min-h-24 overflow-y-auto text-balance text-center text-xl leading-relaxed">
          {caption || (phase === "listening" && !quiet ? "Ask about any item, cost or trade." : "")}
        </p>
        {problem && <p role="alert" className="mt-2 text-center text-danger">{problem}</p>}
      </div>

      <div className="flex flex-col items-center gap-5">
        <div className="flex items-center gap-5"><Controls call={call} busy={busy} /></div>
        <p className="hidden text-sm text-soft sm:block">Space to interrupt or send now, M to mute, Esc to end</p>
      </div>
    </div>
  );
}

/** The call while minimized: docked above the message box, with the chat still usable. */
export function CallBar({ call, onExpand }: { call: Call; onExpand: () => void }) {
  const { caption, problem } = call;
  const { busy, mood, label, time } = useStatus(call);
  return (
    <section aria-label="Voice call" className="glass pane mb-2 flex items-center gap-2 p-2 pl-3">
      <button type="button" onClick={onExpand} aria-label="Open call" title="Open call" className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <span style={FIGURE} className="shrink-0"><Companion head mood={mood} className="h-10" /></span>
        <span className="min-w-0 flex-1">
          <span role="status" className="block truncate text-[14px] font-medium">{label} <span className="font-normal tabular-nums text-soft">{time}</span></span>
          <span className={`block truncate text-[13px] ${problem ? "text-danger" : "text-soft"}`}>{problem || caption || "Ask about any item, cost or trade."}</span>
        </span>
      </button>
      <Controls call={call} busy={busy} small />
      <IconButton name="grow" label="Expand call" onClick={onExpand} className="max-sm:hidden" />
    </section>
  );
}
