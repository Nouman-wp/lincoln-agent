"use client";

import type { RefObject } from "react";
import { Icon } from "./icons";

const LIMIT = 1000;

type Props = { box: RefObject<HTMLTextAreaElement | null>; value: string; busy: boolean; onChange: (v: string) => void; onSend: () => void; onStop: () => void; onCall: () => void };

export function Composer({ box, value, busy, onChange, onSend, onStop, onCall }: Props) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSend();
      }}
      onClick={(e) => e.target === e.currentTarget && box.current?.focus()}
      className="composer cursor-text rounded-xl border border-line bg-page p-2 shadow-[0_2px_14px_rgb(0_0_0/0.05)] transition-[border-color,box-shadow] duration-200 focus-within:border-soft"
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
        <button type="button" disabled={busy} onClick={onCall} className="flex h-9 items-center gap-2 rounded-md px-2.5 text-[14px] text-soft hover:bg-hover hover:text-ink disabled:opacity-40">
          <Icon name="phone" size={16} /> Call
        </button>
        <div className="flex items-center gap-3">
          {value.length > LIMIT * 0.8 && <span className="text-[13px] tabular-nums text-soft">{LIMIT - value.length} left</span>}
          {busy ? (
            <button type="button" onClick={onStop} aria-label="Stop" title="Stop" className="grid size-9 place-items-center rounded-md bg-ink text-page"><Icon name="stop" /></button>
          ) : (
            <button type="submit" disabled={!value.trim()} aria-label="Send" title="Send" className="grid size-9 place-items-center rounded-md bg-brand text-on-brand disabled:bg-raised disabled:text-soft"><Icon name="send" /></button>
          )}
        </div>
      </div>
    </form>
  );
}
