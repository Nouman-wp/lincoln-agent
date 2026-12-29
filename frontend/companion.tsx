"use client";

import { useEffect, useRef } from "react";

export type Mood = "idle" | "listening" | "thinking" | "working" | "speaking" | "success" | "error";

const LEFT = "-60,0 -21,-39 -2,-20 -21,0 -2,20 -21,39";
const RIGHT = "60,0 21,-39 2,-20 21,0 2,20 21,39";

/**
 * The ContraVault companion: the logo's two chevrons worn as a helmet that
 * opens and closes like a vault. `full` shows the body, otherwise just the head.
 */
export function Companion({ mood = "idle", full = false, className = "" }: { mood?: Mood; full?: boolean; className?: string }) {
  const root = useRef<SVGSVGElement>(null);

  // The full figure glances towards the pointer.
  useEffect(() => {
    const el = root.current;
    if (!full || !el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const look = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const x = e.clientX - (r.left + r.width / 2);
        const y = e.clientY - (r.top + r.height / 3);
        const d = Math.hypot(x, y) || 1;
        const reach = Math.min(1, d / 240);
        el.style.setProperty("--look-x", `${(x / d) * reach * 4}px`);
        el.style.setProperty("--look-y", `${(y / d) * reach * 4}px`);
      });
    };
    window.addEventListener("pointermove", look, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", look);
    };
  }, [full]);

  return (
    <svg ref={root} aria-hidden className={`fig ${className}`} data-mood={mood} data-full={full} viewBox={full ? "-72 -58 144 168" : "-72 -50 144 100"}>
      {full && <ellipse className="fig-shadow" cx="0" cy="101" rx="27" ry="4" />}
      <g className="fig-all">
        {full && (
          <g className="fig-body">
            <path className="fig-limb" d="M-8 76v17h-5M8 76v17h5" />
            <path className="fig-limb fig-arm-l" d="M-16 50-29 60-25 72" />
            <path className="fig-limb fig-arm-r" d="M16 50 29 60 25 72" />
            <path className="fig-torso" d="M-17 43h34l-4 36h-26z" />
            <path className="fig-badge" d="m-2 53-6 6 6 6M2 53l6 6-6 6" />
          </g>
        )}
        <g className="fig-head">
          <path className="fig-face" d="M0-33 33 0 0 33-33 0z" />
          <g className="fig-eyes">
            <g className="fig-open">
              <rect x="-10.5" y="-7" width="6.5" height="14" rx="3.25" />
              <rect x="4" y="-7" width="6.5" height="14" rx="3.25" />
            </g>
            <path className="fig-happy" d="M-12 3q4-8 8 0M4 3q4-8 8 0" />
            <path className="fig-sad" d="M-12 3l7-3M12 3 5 0" />
          </g>
          <polygon className="fig-l" points={LEFT} />
          <polygon className="fig-r" points={RIGHT} />
        </g>
      </g>
    </svg>
  );
}
