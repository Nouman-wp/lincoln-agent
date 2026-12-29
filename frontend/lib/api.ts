import type { AgentEvent, Mode, Turn } from "@/agent/types";
import { getToken } from "./account";

type Options = { chatId: string; mode: Mode; fresh?: boolean; signal: AbortSignal; onEvent: (e: AgentEvent) => void };

/** Streams one answer from the server, calling onEvent for each line. */
export async function ask(messages: Turn[], { chatId, mode, fresh, signal, onEvent }: Options) {
  const token = await getToken();
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify({ messages, mode, fresh, chatId }),
    signal,
  });
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error ?? "The server did not respond. Please try again.");
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop()!;
    for (const line of lines) if (line) onEvent(JSON.parse(line) as AgentEvent);
  }
}
