const paths = {
  phone: "M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2Z",
  send: "M12 19V5M5.5 11.5 12 5l6.5 6.5",
  stop: "M8 8h8v8H8z",
  mic: "M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3",
  micOff: "M4 4l16 16M9 9v2a3 3 0 0 0 4.5 2.6M15 10V6a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 11 5.7M19 11a7 7 0 0 1-.6 2.8M12 18v3",
  close: "M6 6l12 12M18 6 6 18",
  panel: "M4 5h16v14H4zM9.5 5v14",
  compose: "M12 5H5v14h14v-7M17.5 4.5l2 2L12 14l-3 1 1-3z",
  more: "M6 12h.01M12 12h.01M18 12h.01",
  pencil: "M16 5l3 3L8 19H5v-3z",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  check: "M5 12.5l4.5 4.5L19 7.5",
  redo: "M19 12a7 7 0 1 1-2-5l2 2M19 4v5h-5",
  down: "M12 5v14M5.5 12.5 12 19l6.5-6.5",
  chevron: "M9 6l6 6-6 6",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1",
  moon: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z",
  system: "M4 5h16v11H4zM9 20h6M12 16v4",
};

export type IconName = keyof typeof paths;

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg aria-hidden className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === "more" ? 3 : 1.7} strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}

export function IconButton({ name, label, size = 18, className = "", ...rest }: { name: IconName; label: string; size?: number } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-label={label} title={label} className={`grid size-9 shrink-0 place-items-center rounded-md text-soft hover:bg-hover hover:text-ink disabled:opacity-40 ${className}`} {...rest}>
      <Icon name={name} size={size} />
    </button>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2.5 text-[15px] tracking-tight">
      <svg aria-hidden width="29" height="18" viewBox="0 62 335 213">
        <path fill="var(--green)" d="M0 169 108 62l53 53-54 54 54 53-54 53z" />
        <path fill="var(--teal)" d="M335 169 227 62l-53 53 54 54-53 53 54 53z" />
      </svg>
      <span>Contra<b>Vault</b></span>
    </span>
  );
}
