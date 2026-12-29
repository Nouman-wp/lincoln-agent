"use client";

import { useEffect, useRef } from "react";

export type Mood = "idle" | "greeting" | "listening" | "thinking" | "working" | "searching" | "noting" | "speaking" | "success" | "error";

/**
 * Timmy. His helmet is the two halves of the ContraVault mark, and he picks up
 * a laptop, magnifier or notepad depending on what the agent is really doing.
 */
export function Companion({ mood = "idle", head, className = "" }: { mood?: Mood; head?: boolean; className?: string }) {
  const root = useRef<SVGSVGElement>(null);

  // He glances towards the pointer.
  useEffect(() => {
    const el = root.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const look = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const x = e.clientX - (r.left + r.width / 2);
        const y = e.clientY - (r.top + r.height / 3);
        const d = Math.hypot(x, y) || 1;
        const reach = Math.min(1, d / 240) * 3.2;
        el.style.setProperty("--look-x", `${(x / d) * reach}px`);
        el.style.setProperty("--look-y", `${(y / d) * reach}px`);
      });
    };
    window.addEventListener("pointermove", look, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", look);
    };
  }, []);

  return (
    <svg ref={root} aria-hidden className={`fig ${className}`} data-mood={mood} data-head={head} viewBox={head ? "-68 -46 136 92" : "-74 -58 148 162"}>
      <ellipse className="fig-shadow" cx="0" cy="98" rx="25" ry="4" />
      <g className="fig-all">
        <g className="fig-body">
          <path className="fig-limb" d="M-8.5 80v9M8.5 80v9" />
          <path className="fig-foot" d="M-9 91.5h-3M9 91.5h3" />
          <path className="fig-tum" d="M-13 41C-23 50-25 81-12 84h24C25 81 23 50 13 41z" />
          <path className="fig-badge" d="m-2.5 56-5.5 5.5 5.5 5.5M2.5 56l5.5 5.5-5.5 5.5" />
        </g>
        <g className="fig-head">
          <path className="fig-face" d="M0-33 33 0 0 33-33 0z" />
          <g className="fig-eyes">
            <g className="fig-open">
              <ellipse cx="-8.5" cy="-2" rx="4.6" ry="6.4" />
              <ellipse className="fig-eye-r" cx="8.5" cy="-2" rx="4.6" ry="6.4" />
            </g>
            <path className="fig-line fig-happy" d="M-12.5 0q4-7 8 0M4.5 0q4-7 8 0" />
            <path className="fig-line fig-sad" d="M-12.5 1l7-3M12.5 1l-7-3" />
            <path className="fig-blush" d="M-13 7.5h2.5M10.5 7.5h2.5" />
            <path className="fig-line fig-smile" d="M-3 9q3 2.8 6 0" />
            <ellipse className="fig-mouth" cx="0" cy="10.5" rx="3" ry="2.6" />
          </g>
          <polygon className="fig-l" points="-61,0 -25,-36 -7,-18 -25,0 -7,18 -25,36" />
          <polygon className="fig-r" points="61,0 25,-36 7,-18 25,0 7,18 25,36" />
        </g>
        <g className="fig-prop fig-laptop">
          <rect x="-17" y="59" width="34" height="22" rx="3.5" />
          <path d="m-2.5 66-4 4 4 4M2.5 66l4 4-4 4" />
        </g>
        <g className="fig-prop fig-pad">
          <rect x="-13" y="55" width="23" height="28" rx="3" />
          <path d="M-8 63H5M-8 69H5M-8 75h7" />
        </g>
        <path className="fig-limb fig-arm fig-arm-l" d="M-17 53q-11 4-10 15" />
        <g className="fig-arm fig-arm-r">
          <path className="fig-limb" d="M17 53q11 4 10 15" />
          <path className="fig-prop fig-pencil" d="m27 68-9 9" />
        </g>
        <g className="fig-prop fig-lens">
          <path d="m21 15 7 21" />
          <circle cx="13" cy="0" r="14" />
        </g>
      </g>
    </svg>
  );
}
