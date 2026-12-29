import { after } from "next/server";
import { z } from "zod";
import { runAgent, type Trace } from "@/agent/loop";
import { systemPrompt } from "@/agent/prompt";
import { memoryTools } from "@/agent/tools";
import { loadAccount } from "./account";
import { sendTrace } from "./trace";
import type { AgentEvent } from "@/agent/types";

const Body = z.object({
  mode: z.enum(["chat", "voice"]).default("chat"),
  /** Set by Regenerate, to skip the saved answer. */
  fresh: z.boolean().default(false),
  chatId: z.uuid().optional(),
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(6000) })).min(1).max(40),
});

const PER_MINUTE = 20;
const hits = new Map<string, number[]>();

function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  if (hits.size > 5000) hits.clear();
  hits.set(ip, recent);
  return recent.length > PER_MINUTE;
}

// The workbook never changes, so a first question can be answered from memory.
const cache = new Map<string, AgentEvent[]>();
const CACHE_SIZE = 300;

/** Called when the page opens: loads the database and prompt before the first question. */
export function GET() {
  systemPrompt("chat", true);
  return Response.json({ ready: true });
}

export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request." }, { status: 400 });
  const { mode, fresh, chatId } = parsed.data;
  const messages = parsed.data.messages.slice(-9);
  while (messages[0]?.role === "assistant") messages.shift();
  const question = messages.at(-1);
  if (question?.role !== "user" || question.content.length > 1000)
    return Response.json({ error: "Please keep questions under 1,000 characters." }, { status: 400 });
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  if (limited(ip)) return Response.json({ error: "Too many questions at once. Please wait a minute." }, { status: 429 });

  const account = await loadAccount(request, chatId);
  // Shared answers are for guests only: a signed-in answer may be personal.
  const key = messages.length === 1 && !account ? `${mode}:${question.content.toLowerCase().replace(/[^\p{L}\p{N}%$.#"'/-]+/gu, " ").trim()}` : "";
  const abort = new AbortController();
  request.signal.addEventListener("abort", () => abort.abort());
  const encoder = new TextEncoder();
  const spans: Trace[] = [];
  const start = Date.now();
  let answer = "";
  let finished: () => void;
  const complete = new Promise<void>((resolve) => (finished = resolve));

  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: AgentEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        const saved = key && !fresh ? cache.get(key) : undefined;
        if (saved) {
          for (const e of saved) send(e.type === "done" ? { ...e, ms: Date.now() - start, firstMs: 0, cached: true } : e);
          return;
        }
        const events: AgentEvent[] = [];
        for await (const e of runAgent(messages, mode, abort.signal, spans, account)) {
          if (e.type === "text") answer += e.text;
          events.push(e);
          send(e);
        }
        if (key && events.at(-1)?.type === "done") {
          if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
          cache.set(key, events);
        }
      } catch (error) {
        if (!abort.signal.aborted) {
          console.error("[chat]", error);
          send({ type: "error", message: "Something went wrong. Please try again." });
        }
      } finally {
        try {
          controller.close();
        } catch {}
        finished();
      }
    },
    cancel() {
      abort.abort();
    },
  });

  after(async () => {
    await complete;
    // Notes and past chats are private, so runs that used them are never sent for tracing.
    if (spans.length && !spans.some((s) => s.name in memoryTools)) await sendTrace(question.content, mode, answer, spans, start, Date.now());
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform" },
  });
}
