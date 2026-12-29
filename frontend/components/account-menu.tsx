"use client";

import { useEffect, useRef, useState } from "react";
import { signIn, signOut, supabase, useAccount } from "../lib/account";
import { push } from "../lib/chats";
import { GoogleMark, Icon, IconButton } from "./icons";

type Note = { id: number; fact: string };

function Notes({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [notes, setNotes] = useState<Note[]>();
  const [error, setError] = useState("");
  const [sure, setSure] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
    void (async () => {
      const { data, error } = await (await supabase()).from("memories").select("id, fact").order("id");
      if (error) setError("Your notes could not be loaded. Close this and try again.");
      else setNotes(data);
    })();
  }, []);

  const drop = async (ids: number[]) => {
    const { error } = await (await supabase()).from("memories").delete().in("id", ids);
    if (error) return setError("That could not be removed. Try again.");
    setError("");
    setSure(false);
    setNotes((n) => n?.filter((x) => !ids.includes(x.id)));
  };

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="notes-title" onClose={onClose} onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
      <div className="flex items-start justify-between gap-4">
        <h2 id="notes-title" className="text-lg font-bold">What Timmy remembers</h2>
        <IconButton name="close" label="Close" className="-mr-2 -mt-1.5" onClick={() => dialog.current?.close()} />
      </div>
      <p className="mt-1 text-[15px] text-soft">Short notes he uses in every chat. He can also look up your past chats.</p>
      {error && <p role="alert" className="mt-4 text-danger">{error}</p>}
      {!notes && !error && <p role="status" className="mt-5 text-soft">Loading</p>}
      {notes?.length === 0 && <p className="mt-5">Nothing yet. Try saying “Remember that I look after plumbing.”</p>}
      <ul className="mt-4 max-h-[45vh] overflow-y-auto">
        {notes?.map((n) => (
          <li key={n.id} className="flex items-center justify-between gap-3 border-b border-line py-1.5 last:border-0">
            <span className="min-w-0 break-words text-[15px]">{n.fact}</span>
            <IconButton name="trash" size={16} label={`Forget: ${n.fact}`} onClick={() => drop([n.id])} />
          </li>
        ))}
      </ul>
      {!!notes?.length && (
        <button type="button" onClick={() => (sure ? drop(notes.map((n) => n.id)) : setSure(true))} className="glass mt-4 px-3 py-2 text-[14px] text-danger">
          {sure ? "Yes, forget all of it" : "Forget everything"}
        </button>
      )}
    </dialog>
  );
}

export function AccountMenu() {
  const { status, user } = useAccount();
  const menu = useRef<HTMLDivElement>(null);
  const [notes, setNotes] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (status === "loading") return <div className="h-[52px]" />;
  if (!user)
    return (
      <div className="appear">
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(await signIn());
            setBusy(false);
          }}
          className="glass pane flex w-full items-center justify-center gap-2.5 rounded-[10px] px-3 py-2.5 text-[14px] font-medium"
        >
          <GoogleMark /> Continue with Google
        </button>
        <p role={error ? "alert" : undefined} className={`mt-2 text-[13px] leading-snug ${error ? "text-danger" : "text-soft"}`}>{error || "Keep your chats and let Timmy remember you."}</p>
      </div>
    );

  const item = "glass flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-[14px]";
  return (
    <>
      <button
        type="button"
        aria-haspopup="menu"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const el = menu.current!;
          el.style.left = `${r.left}px`;
          el.style.width = `${r.width}px`;
          el.style.top = "auto";
          el.style.bottom = `${window.innerHeight - r.top + 6}px`;
          el.showPopover();
        }}
        className="glass appear flex w-full items-center gap-2.5 px-2 py-2 text-left"
      >
        {user.picture ? <img src={user.picture} alt="" referrerPolicy="no-referrer" className="size-8 rounded-full" /> : <span className="grid size-8 place-items-center rounded-full bg-brand font-medium text-on-brand">{user.name[0].toUpperCase()}</span>}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-medium">{user.name}</span>
          <span className="block truncate text-[13px] text-soft">{user.email}</span>
        </span>
      </button>
      <div ref={menu} popover="auto" className="menu">
        <button type="button" className={item} onClick={() => { menu.current?.hidePopover(); setNotes(true); }}><Icon name="note" size={16} /> What Timmy remembers</button>
        <button type="button" className={item} onClick={async () => { menu.current?.hidePopover(); await push(); await signOut(); }}><Icon name="exit" size={16} /> Sign out</button>
      </div>
      {notes && <Notes onClose={() => setNotes(false)} />}
    </>
  );
}
