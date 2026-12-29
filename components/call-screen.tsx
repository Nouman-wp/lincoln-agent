"use client";

import { useEffect, useRef, useState } from "react";
import type { useCall } from "@/lib/voice/use-call";
import { Icon } from "./icons";

const LABEL = { idle: "", listening: "Listening", thinking: "Checking the sheet", speaking: "Speaking" };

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

  return (
    <div role="dialog" aria-modal="true" aria-label="Voice call" className="fixed inset-0 z-20 flex flex-col items-center justify-between bg-night px-6 py-8 text-paper">
      <div className="text-center">
        <p className="font-medium">Lincoln Estimate</p>
        <p className="font-mono text-sm text-paper/60">{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</p>
      </div>

      <div className="flex min-h-0 w-full max-w-xl flex-1 flex-col items-center justify-center gap-8">
        <button onClick={interrupt} disabled={!busy} aria-label={busy ? "Interrupt" : "Call status"} className="shrink-0 rounded-full">
          <span className="orb block size-40 sm:size-48" data-phase={quiet ? "muted" : phase} />
        </button>
        <p role="status" className="text-paper/70">{quiet ? "You are muted" : LABEL[phase]}</p>
        <p className="max-h-44 min-h-20 overflow-y-auto text-balance text-center text-xl leading-relaxed">
          {caption || (phase === "listening" && !quiet ? "Ask about any item, cost or trade." : "")}
        </p>
        {problem && <p role="alert" className="text-center text-orange-300">{problem}</p>}
      </div>

      <div className="flex flex-col items-center gap-4">
        <div className="flex items-center gap-5">
          <button onClick={toggleMute} aria-pressed={muted} aria-label={muted ? "Unmute" : "Mute"} className={`grid size-14 place-items-center rounded-full ${muted ? "bg-paper text-ink" : "bg-paper/15 hover:bg-paper/25"}`}>
            <Icon name={muted ? "micOff" : "mic"} size={24} />
          </button>
          <button ref={endButton} onClick={end} aria-label="End call" className="grid size-16 place-items-center rounded-full bg-red-600 hover:bg-red-500">
            <Icon name="close" size={28} />
          </button>
          <button onClick={interrupt} disabled={!busy} aria-label="Interrupt" className="grid size-14 place-items-center rounded-full bg-paper/15 enabled:hover:bg-paper/25 disabled:opacity-40">
            <Icon name="stop" size={24} />
          </button>
        </div>
        <p className="hidden text-sm text-paper/50 sm:block">Space to interrupt, M to mute, Esc to end</p>
      </div>
    </div>
  );
}
