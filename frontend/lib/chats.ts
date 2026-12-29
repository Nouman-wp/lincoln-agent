import { useSyncExternalStore } from "react";
import type { Mode, Step, Turn } from "@/agent/types";
import { ask } from "./api";
import { supabase } from "./account";
import { RESUMED } from "./speech";

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  steps?: Step[];
  pending?: boolean;
  stopped?: boolean;
  error?: string;
  ms?: number;
  model?: string;
  viaCall?: boolean;
};
/** `dirty` marks changes the account has not received yet. */
export type Chat = { id: string; title: string; updatedAt: number; messages: Message[]; dirty?: boolean };

// Guest chats and account chats are stored apart, so signing out leaves nothing behind.
const GUEST = "cv.chat.";
const MINE = "cv.mine.";
const OWNER = "cv.owner";
let owner: string | null | undefined;
const prefix = () => (whose() ? MINE : GUEST);

function whose() {
  if (owner === undefined)
    try {
      owner = localStorage.getItem(OWNER);
    } catch {
      owner = null;
    }
  return owner;
}
const EMPTY: Chat[] = [];
let chats: Chat[] | undefined;
const listeners = new Set<() => void>();
const running = new Map<string, AbortController>();
const unsaved = new Set<string>();
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function parse(raw: string | null): Chat | undefined {
  try {
    const c = JSON.parse(raw ?? "") as Chat;
    if (!c.id || !Array.isArray(c.messages)) return;
    // An answer still pending here was cut off by a refresh.
    c.messages = c.messages.map((m) => (m.pending ? { ...m, pending: false, error: "This answer was interrupted." } : m));
    return c;
  } catch {}
}

const newest = (list: Chat[]) => list.sort((a, b) => b.updatedAt - a.updatedAt);

function saved(from: string) {
  const found: Chat[] = [];
  try {
    for (const key of Object.keys(localStorage)) {
      const c = key.startsWith(from) && parse(localStorage.getItem(key));
      if (c) found.push(c);
    }
  } catch {}
  return newest(found);
}

function clear(from: string) {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(from)) localStorage.removeItem(key);
  } catch {}
}

const load = () => (chats ??= saved(prefix()));

function flush() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  for (const id of unsaved) {
    const chat = load().find((c) => c.id === id);
    if (!chat) continue;
    const save = () => localStorage.setItem(prefix() + id, JSON.stringify(chat));
    try {
      save();
    } catch {
      // Storage is full: drop the oldest saved chat and try once more.
      const oldest = load().at(-1);
      if (oldest && oldest.id !== id) remove(oldest.id);
      try {
        save();
      } catch {}
    }
  }
  unsaved.clear();
}

function commit(next: Chat[], changed?: string) {
  chats = next;
  if (changed) {
    unsaved.add(changed);
    saveTimer ??= setTimeout(flush, 400);
  }
  listeners.forEach((l) => l());
}

const update = (id: string, change: (c: Chat) => Chat) => commit(load().map((c) => (c.id === id ? { ...change(c), dirty: true } : c)), id);

/** Sends finished changes to the account. Anything that fails stays marked and goes next time. */
export async function push() {
  const uid = whose();
  if (!uid) return;
  const waiting = load().filter((c) => c.dirty && c.messages.length && !running.has(c.id));
  if (!waiting.length) return;
  const { error } = await (await supabase())
    .from("chats")
    .upsert(waiting.map((c) => ({ id: c.id, title: c.title, messages: c.messages, updated_at: new Date(c.updatedAt).toISOString() })));
  if (error || whose() !== uid) return;
  for (const sent of waiting) {
    if (load().find((c) => c.id === sent.id) === sent) commit(load().map((c) => (c === sent ? { ...c, dirty: false } : c)), sent.id);
  }
}

/** Points the store at an account, or back at the guest chats. */
export async function setOwner(uid: string | null) {
  if (whose() !== uid) {
    flush();
    for (const run of running.values()) run.abort();
    clear(MINE);
    // Chats started as a guest move into the account on sign-in.
    const carried = uid ? saved(GUEST).map((c) => ({ ...c, dirty: true })) : [];
    owner = uid;
    try {
      if (uid) localStorage.setItem(OWNER, uid);
      else localStorage.removeItem(OWNER);
    } catch {}
    if (uid) clear(GUEST);
    chats = undefined;
    commit(uid ? carried : load());
    carried.forEach((c) => unsaved.add(c.id));
    flush();
  }
  if (!uid) return;
  const { data, error } = await (await supabase()).from("chats").select("id, title, messages, updated_at").order("updated_at", { ascending: false }).limit(100);
  if (error || whose() !== uid) return;
  const kept = load().filter((c) => c.dirty || running.has(c.id));
  const theirs: Chat[] = data.filter((d) => !kept.some((c) => c.id === d.id)).map((d) => ({ id: d.id, title: d.title, messages: d.messages, updatedAt: Date.parse(d.updated_at) }));
  clear(MINE);
  const next = newest([...kept, ...theirs]);
  commit(next);
  next.forEach((c) => unsaved.add(c.id));
  flush();
  await push();
}

function onStorage(e: StorageEvent) {
  if (!e.key?.startsWith(prefix())) return;
  const id = e.key.slice(prefix().length);
  if (running.has(id)) return;
  const other = parse(e.newValue);
  const rest = load().filter((c) => c.id !== id);
  commit(other ? newest([other, ...rest]) : rest);
}

function subscribe(listener: () => void) {
  if (!listeners.size) {
    window.addEventListener("storage", onStorage);
    window.addEventListener("pagehide", flush);
  }
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Every saved chat, newest first. Kept in this browser. */
export const useChats = () => useSyncExternalStore(subscribe, load, () => EMPTY);

export function rename(id: string, title: string) {
  if (!title.trim()) return;
  update(id, (c) => ({ ...c, title: title.trim().slice(0, 80) }));
  void push();
}

export function remove(id: string) {
  running.get(id)?.abort();
  unsaved.delete(id);
  try {
    localStorage.removeItem(prefix() + id);
  } catch {}
  commit(load().filter((c) => c.id !== id));
  if (whose()) void supabase().then((db) => db.from("chats").delete().eq("id", id));
}

export const stop = (id: string) => running.get(id)?.abort();

function titleOf(question: string) {
  const line = question.replace(/\s+/g, " ").trim();
  return line.length > 48 ? `${line.slice(0, 47).trimEnd()}…` : line;
}

export function create(question: string) {
  const id = crypto.randomUUID();
  commit([{ id, title: titleOf(question), updatedAt: Date.now(), messages: [] }, ...load()], id);
  return id;
}

/** Releases streamed text a little each frame, so bursts read as one smooth flow. */
function smoother(write: (text: string) => void) {
  let queue = "";
  let frame = 0;
  let drained: (() => void) | undefined;
  const all = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    if (queue) write(queue);
    queue = "";
    drained?.();
  };
  const tick = () => {
    frame = 0;
    if (document.hidden) return all();
    const n = Math.max(2, Math.ceil(queue.length / 10));
    write(queue.slice(0, n));
    queue = queue.slice(n);
    if (queue) frame = requestAnimationFrame(tick);
    else drained?.();
  };
  const onHide = () => document.hidden && all();
  document.addEventListener("visibilitychange", onHide);
  return {
    push(text: string) {
      queue += text;
      if (document.hidden) all();
      else frame ||= requestAnimationFrame(tick);
    },
    clear() {
      queue = "";
    },
    flush: all,
    async end() {
      if (queue) await new Promise<void>((r) => (drained = r));
      document.removeEventListener("visibilitychange", onHide);
    },
  };
}

function historyOf(messages: Message[]): Turn[] {
  const turns: Turn[] = [];
  for (let i = 0; i + 1 < messages.length; i += 2) {
    const [q, a] = [messages[i], messages[i + 1]];
    if (a.content && !a.error) turns.push({ role: "user", content: q.content }, { role: "assistant", content: a.content.slice(0, 6000) });
  }
  return turns.slice(-8);
}

type SendOptions = { mode?: Mode; fresh?: boolean; signal?: AbortSignal; onText?: (t: string) => void };

/** Asks a question in a chat. Resolves to an error message, or null when it worked. */
export async function send(chatId: string, question: string, { mode = "chat", fresh, signal, onText }: SendOptions = {}) {
  const chat = load().find((c) => c.id === chatId);
  if (!chat || running.has(chatId)) return null;
  const abort = new AbortController();
  running.set(chatId, abort);
  signal?.addEventListener("abort", () => abort.abort(signal.reason));

  const id = crypto.randomUUID();
  const turns: Turn[] = [...historyOf(chat.messages), { role: "user", content: question }];
  const voice = mode === "voice";
  commit(
    [
      {
        ...chat,
        ...(voice && !chat.messages.length && { title: titleOf(question) }),
        updatedAt: Date.now(),
        dirty: true,
        messages: [
          ...chat.messages,
          { id: `${id}-q`, role: "user", content: question },
          { id, role: "assistant", content: "", steps: [], pending: true, viaCall: voice },
        ],
      },
      ...load().filter((c) => c.id !== chatId),
    ],
    chatId,
  );
  const patch = (change: (m: Message) => Partial<Message>) =>
    update(chatId, (c) => ({ ...c, messages: c.messages.map((m) => (m.id === id ? { ...m, ...change(m) } : m)) }));
  const text = smoother((t) => patch((m) => ({ content: m.content + t })));

  let error: string | null = null;
  let received = "";
  let finish: Partial<Message> = {};
  try {
    await ask(turns, {
      chatId,
      mode,
      fresh,
      signal: abort.signal,
      onEvent: (e) => {
        if (e.type === "text") {
          received += e.text;
          text.push(e.text);
          onText?.(e.text);
        } else if (e.type === "step") {
          // In chat, drop any lead-in words that came before the tool call.
          if (voice) onText?.(" ");
          else {
            text.clear();
            received = "";
          }
          patch((m) => ({ steps: [...m.steps!, e.step], ...(!voice && { content: "" }) }));
        } else if (e.type === "done") finish = { ms: e.ms, model: e.model };
        else error = e.message;
      },
    });
    if (!error && !received) error = "The answer was cut off.";
  } catch (e) {
    if (!abort.signal.aborted) error = e instanceof TypeError ? "Connection lost. Check your internet and try again." : (e as Error).message;
  }
  if (abort.signal.aborted) text.flush();
  await text.end();
  // On a call, a question that was still being asked is replaced by the full one.
  if (abort.signal.reason === RESUMED) update(chatId, (c) => ({ ...c, messages: c.messages.filter((m) => m.id !== id && m.id !== `${id}-q`) }));
  else patch(() => ({ ...finish, pending: false, ...(abort.signal.aborted ? { stopped: true } : error && { error }) }));
  running.delete(chatId);
  flush();
  void push();
  return error;
}

/** Replaces the last answer with a new one. */
export function regenerate(chatId: string) {
  const chat = load().find((c) => c.id === chatId);
  const question = chat?.messages.at(-2)?.content;
  if (!question || running.has(chatId)) return;
  update(chatId, (c) => ({ ...c, messages: c.messages.slice(0, -2) }));
  void send(chatId, question, { fresh: true });
}
