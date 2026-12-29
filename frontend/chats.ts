import { useSyncExternalStore } from "react";
import type { Mode, Step, Turn } from "@/agent/types";
import { ask } from "./api";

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
export type Chat = { id: string; title: string; updatedAt: number; messages: Message[] };

const PREFIX = "cv.chat.";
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

function load(): Chat[] {
  if (chats) return chats;
  const found: Chat[] = [];
  try {
    for (const key of Object.keys(localStorage)) {
      const c = key.startsWith(PREFIX) && parse(localStorage.getItem(key));
      if (c) found.push(c);
    }
  } catch {}
  return (chats = found.sort((a, b) => b.updatedAt - a.updatedAt));
}

function flush() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  for (const id of unsaved) {
    const chat = load().find((c) => c.id === id);
    if (!chat) continue;
    const save = () => localStorage.setItem(PREFIX + id, JSON.stringify(chat));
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

const update = (id: string, change: (c: Chat) => Chat) => commit(load().map((c) => (c.id === id ? change(c) : c)), id);

function onStorage(e: StorageEvent) {
  if (!e.key?.startsWith(PREFIX)) return;
  const id = e.key.slice(PREFIX.length);
  if (running.has(id)) return;
  const other = parse(e.newValue);
  const rest = load().filter((c) => c.id !== id);
  commit(other ? [other, ...rest].sort((a, b) => b.updatedAt - a.updatedAt) : rest);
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
  if (title.trim()) update(id, (c) => ({ ...c, title: title.trim().slice(0, 80) }));
}

export function remove(id: string) {
  running.get(id)?.abort();
  unsaved.delete(id);
  try {
    localStorage.removeItem(PREFIX + id);
  } catch {}
  commit(load().filter((c) => c.id !== id));
}

export const stop = (id: string) => running.get(id)?.abort();

export function create(question: string) {
  const id = crypto.randomUUID();
  const line = question.replace(/\s+/g, " ").trim();
  const title = line.length > 48 ? `${line.slice(0, 47).trimEnd()}…` : line;
  commit([{ id, title, updatedAt: Date.now(), messages: [] }, ...load()], id);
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
  signal?.addEventListener("abort", () => abort.abort());

  const id = crypto.randomUUID();
  const turns: Turn[] = [...historyOf(chat.messages), { role: "user", content: question }];
  const voice = mode === "voice";
  commit(
    [
      {
        ...chat,
        updatedAt: Date.now(),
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
  patch(() => ({ ...finish, pending: false, ...(abort.signal.aborted ? { stopped: true } : error && { error }) }));
  running.delete(chatId);
  flush();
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
