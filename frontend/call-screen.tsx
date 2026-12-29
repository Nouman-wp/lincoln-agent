"use client";

import { useEffect, useRef, useState } from "react";
import { Companion, type Mood } from "./companion";
import { Icon } from "./icons";
import type { useCall } from "./use-call";

const LABEL = { idle: "", listening: "Listening", thinking: "Checking the workbook", speaking: "Speaking" };

export function CallScreen({ call }: { call: ReturnType<typeof useCall> }) {
  const { phase, caption, muted, problem, startedAt, interrupt, end, toggleMute } = call;
  const [now, setNow] = useState(startedAt);
  const endButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    endButton.current?.focus();
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") end();
      else if (e.code === "Space" && !(e.target instanceof HTMLButtonElement && e.target !== endButton.current)) {
        e.preventDefault();
        interrupt();
      } else if (e.key.toLowerCase() === "m") toggleMute();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [end, interrupt, toggleMute]);

  const s = Math.max(0, Math.floor((now - startedAt) / 1000));
  const busy = phase === "speaking" || phase === "thinking";
  const quiet = muted && phase === "listening";
  const mood: Mood = problem ? "error" : quiet ? "idle" : phase;
  const round = "grid place-items-center rounded-full transition-transform duration-200 active:scale-95";

  return (
    <div role="dialog" aria-modal="true" aria-label="Voice call" className="appear fixed inset-0 z-20 flex flex-col items-center justify-between bg-page px-6 py-8">
      <div className="text-center">
        <p className="font-medium">1527 Lincoln</p>
        <p className="text-sm tabular-nums text-soft">{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</p>
      </div>

      <div className="flex min-h-0 w-full max-w-xl flex-1 flex-col items-center justify-center">
        <button type="button" onClick={interrupt} disabled={!busy} aria-label={busy ? "Interrupt" : "Call status"} className="rise shrink-0 rounded-xl">
          <Companion full mood={mood} className="h-[min(34vh,250px)]" />
        </button>
        <p role="status" className="mt-6 text-soft">{quiet ? "You are muted" : LABEL[phase]}</p>
        <p className="mt-4 max-h-44 min-h-24 overflow-y-auto text-balance text-center text-xl leading-relaxed">
          {caption || (phase === "listening" && !quiet ? "Ask about any item, cost or trade." : "")}
        </p>
        {problem && <p role="alert" className="mt-2 text-center text-danger">{problem}</p>}
      </div>

      <div className="flex flex-col items-center gap-5">
        <div className="flex items-center gap-5">
          <button type="button" onClick={toggleMute} aria-pressed={muted} aria-label={muted ? "Unmute" : "Mute"} title={muted ? "Unmute" : "Mute"} className={`${round} size-14 ${muted ? "bg-ink text-page" : "bg-raised hover:bg-hover"}`}><Icon name={muted ? "micOff" : "mic"} size={22} /></button>
          <button type="button" ref={endButton} onClick={end} aria-label="End call" title="End call" className={`${round} size-16 bg-[#cf3a22] text-white hover:bg-[#b3301b]`}><Icon name="close" size={26} /></button>
          <button type="button" onClick={interrupt} disabled={!busy} aria-label="Interrupt" title="Interrupt" className={`${round} size-14 bg-raised enabled:hover:bg-hover disabled:opacity-40`}><Icon name="stop" size={22} /></button>
        </div>
        <p className="hidden text-sm text-soft sm:block">Space to interrupt, M to mute, Esc to end</p>
      </div>
    </div>
  );
}
