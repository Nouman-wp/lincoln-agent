"use client";

import { useMemo, useRef, useState } from "react";
import { AccountMenu } from "./account-menu";
import { remove, rename, type Chat } from "../lib/chats";
import { Icon, IconButton, Logo, type IconName } from "./icons";
import { setTheme, useTheme, type Theme } from "../lib/theme";

const DAY = 86_400_000;

function group(chats: Chat[]) {
  const midnight = new Date().setHours(0, 0, 0, 0);
  const groups: [string, Chat[]][] = [["Today", []], ["Yesterday", []], ["Previous 7 days", []], ["Previous 30 days", []], ["Older", []]];
  for (const c of chats) {
    const t = c.updatedAt;
    groups[t >= midnight ? 0 : t >= midnight - DAY ? 1 : t >= midnight - 7 * DAY ? 2 : t >= midnight - 30 * DAY ? 3 : 4][1].push(c);
  }
  return groups.filter(([, list]) => list.length);
}

const THEMES: [Theme, IconName, string][] = [["system", "system", "System theme"], ["light", "sun", "Light theme"], ["dark", "moon", "Dark theme"]];

function ThemeSwitch() {
  const theme = useTheme();
  return (
    <div role="group" aria-label="Theme" className="relative flex rounded-[10px] bg-hover p-0.5">
      {/* The pane slides to the chosen theme. */}
      <span aria-hidden className="glass pane absolute left-0.5 top-0.5 h-7 w-9 rounded-lg" style={{ transform: `translateX(${THEMES.findIndex(([v]) => v === theme) * 100}%)` }} />
      {THEMES.map(([value, icon, label]) => (
        <button key={value} type="button" aria-pressed={theme === value} aria-label={label} title={label} onClick={() => setTheme(value)} className={`relative grid h-7 w-9 place-items-center rounded-lg transition-colors duration-300 ${theme === value ? "text-ink" : "text-soft hover:text-ink"}`}>
          <Icon name={icon} size={16} />
        </button>
      ))}
    </div>
  );
}

type Props = { chats: Chat[]; activeId: string; open: boolean; onToggle: () => void; onSelect: (id: string) => void; onNew: () => void };

export function Sidebar({ chats, activeId, open, onToggle, onSelect, onNew }: Props) {
  const groups = useMemo(() => group(chats), [chats]);
  const [target, setTarget] = useState<Chat>();
  const [editing, setEditing] = useState("");
  const menu = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  const openMenu = (chat: Chat, button: HTMLElement) => {
    setTarget(chat);
    const r = button.getBoundingClientRect();
    const el = menu.current!;
    el.style.left = `${Math.min(r.left, window.innerWidth - 162)}px`;
    el.style.top = `${r.bottom + 90 > window.innerHeight ? r.top - 88 : r.bottom + 4}px`;
    el.showPopover();
  };
  const finish = (value: string | null) => {
    if (editing && value !== null) rename(editing, value);
    setEditing("");
  };
  const item = "glass flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-[14px]";

  return (
    <>
      <div onClick={onToggle} aria-hidden className={`fixed inset-0 z-10 bg-black/45 transition-opacity duration-300 md:hidden ${open ? "" : "pointer-events-none opacity-0"}`} />
      <aside
        inert={!open}
        aria-label="Chats"
        className={`z-10 shrink-0 overflow-hidden bg-side transition-[width,transform] duration-[380ms] ease-glide max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:w-[280px] ${open ? "md:w-[272px]" : "max-md:-translate-x-full md:w-0"}`}
      >
        <div className="flex h-full w-[280px] flex-col border-r border-line md:w-[272px]">
          <div className="flex h-14 items-center justify-between pl-4 pr-2.5">
            <Logo />
            <IconButton name="panel" label="Close sidebar" onClick={onToggle} />
          </div>
          <div className="px-2.5 pb-2">
            <button type="button" onClick={onNew} className="flex w-full items-center glass gap-2.5 px-2.5 py-2 text-[15px] font-medium"><Icon name="compose" /> New chat</button>
          </div>
          <nav aria-label="Chat history" className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-4 pt-0.5">
            {!groups.length && <p className="px-2.5 py-2 text-[14px] text-soft">Your chats will appear here.</p>}
            {groups.map(([name, list]) => (
              <section key={name} className="mt-4 first:mt-1">
                <h2 className="px-2.5 pb-1 text-[13px] text-soft">{name}</h2>
                <ul>
                  {list.map((c) => (
                    <li key={c.id} data-on={c.id === activeId} className="glass group/row">
                      {editing === c.id ? (
                        <input
                          autoFocus
                          aria-label="Chat name"
                          defaultValue={c.title}
                          maxLength={80}
                          onFocus={(e) => e.target.select()}
                          onBlur={(e) => finish(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") finish(e.currentTarget.value);
                            else if (e.key === "Escape") finish(null);
                          }}
                          className="w-full rounded-md bg-page px-2.5 py-2 text-[14px]"
                        />
                      ) : (
                        <>
                          <button type="button" aria-current={c.id === activeId || undefined} onClick={() => onSelect(c.id)} onDoubleClick={() => setEditing(c.id)} title={c.title} className="block w-full truncate py-2 pl-2.5 pr-9 text-left text-[14px]">{c.title}</button>
                          <button
                            type="button"
                            aria-label={`Options for ${c.title}`}
                            onClick={(e) => openMenu(c, e.currentTarget)}
                            className={`absolute right-1 top-1 grid size-7 place-items-center rounded text-soft hover:text-ink focus-visible:opacity-100 group-hover/row:opacity-100 [@media(hover:none)]:opacity-100 ${c.id === activeId ? "" : "opacity-0"}`}
                          >
                            <Icon name="more" size={16} />
                          </button>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </nav>
          <div className="border-t border-line px-2.5 pb-3 pt-2.5"><AccountMenu /></div>
          <div className="flex items-center justify-between px-4 pb-3.5">
            <span className="text-[13px] text-soft">Theme</span>
            <ThemeSwitch />
          </div>
        </div>
      </aside>

      <div ref={menu} popover="auto" className="menu">
        <button type="button" className={item} onClick={() => { menu.current?.hidePopover(); setEditing(target!.id); }}><Icon name="pencil" size={16} /> Rename</button>
        <button type="button" className={`${item} text-danger`} onClick={() => { menu.current?.hidePopover(); dialog.current?.showModal(); }}><Icon name="trash" size={16} /> Delete</button>
      </div>
      <dialog ref={dialog} className="dialog" aria-labelledby="delete-title" onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
        <h2 id="delete-title" className="text-lg font-bold">Delete this chat?</h2>
        <p className="mt-2 break-words text-soft">“{target?.title}” will be removed for good.</p>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" autoFocus onClick={() => dialog.current?.close()} className="glass px-4 py-2 font-medium">Cancel</button>
          <button type="button" onClick={() => { dialog.current?.close(); if (target) { if (target.id === activeId) onNew(); remove(target.id); } }} className="glass solid bg-danger px-4 py-2 font-medium text-page">Delete</button>
        </div>
      </dialog>
    </>
  );
}
