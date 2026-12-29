"use client";

import type { RefObject } from "react";
import { Icon } from "./icons";

const LIMIT = 1000;

type Props = { box: RefObject<HTMLTextAreaElement | null>; value: string; busy: boolean; inCall: boolean; onChange: (v: string) => void; onSend: () => void; onStop: () => void; onCall: () => void };

export function Composer({ box, value, busy, inCall, onChange, onSend, onStop, onCall }: Props) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSend();
      }}
      onClick={(e) => e.target === e.currentTarget && box.current?.focus()}
      className="composer glass pane cursor-text p-2"
    >
      <textarea
        ref={box}
        rows={1}
        maxLength={LIMIT}
        value={value}
        aria-label="Your question"
        placeholder="Ask about an item, trade, cost or drawing"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            onSend();
          }
        }}
        className="field-sizing-content block max-h-52 min-h-11 w-full resize-none bg-transparent px-2.5 py-2.5 leading-relaxed placeholder:text-soft"
      />
      <div className="flex items-center justify-between gap-3">
        <button type="button" disabled={busy || inCall} onClick={onCall} className="flex h-9 items-center glass gap-2 px-2.5 text-[14px] text-soft hover:text-ink disabled:opacity-40">
          <Icon name="phone" size={16} /> Call
        </button>
        <div className="flex items-center gap-3">
          {value.length > LIMIT * 0.8 && <span className="text-[13px] tabular-nums text-soft">{LIMIT - value.length} left</span>}
          {busy ? (
            <button type="button" onClick={onStop} aria-label="Stop" title="Stop" className="glass solid grid size-9 place-items-center bg-ink text-page"><Icon name="stop" /></button>
          ) : (
            <button type="submit" disabled={!value.trim()} aria-label="Send" title="Send" className="glass solid grid size-9 place-items-center bg-brand text-on-brand disabled:bg-raised disabled:text-soft"><Icon name="send" /></button>
          )}
        </div>
      </div>
    </form>
  );
}
