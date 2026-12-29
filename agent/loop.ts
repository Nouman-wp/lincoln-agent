import type { Account } from "@/backend/account";
import { streamText, type ModelMessage, type ToolCallPart, type ToolResultPart } from "ai";
import { providers, type Provider } from "./models";
import { omits, unsupported } from "./figures";
import { personalPrompt, systemPrompt } from "./prompt";
import { forModel, memoryTools, onlyNumber, runTool, tools } from "./tools";
import type { AgentEvent, Mode, Step, Turn } from "./types";

const MAX_STEPS = 5;
const FIRST_TOKEN_MS = 5000;
const MAX_WAIT_MS = 15000;

/** Milliseconds until a rate limit clears, read from the provider's message. */
function waitFor(message: string) {
  const m = message.match(/try again in (?:(\d+)m(?!s))?(?:([\d.]+)(ms|s))?/i);
  if (!m) return undefined;
  return Number(m[1] ?? 0) * 60_000 + Number(m[2] ?? 0) * (m[3] === "ms" ? 1 : 1000);
}

/** What is wrong with the figures in an answer, or "" when they match the data. */
function problem(answer: string, evidence: string, found: (number | undefined)[]) {
  const invented = unsupported(answer, evidence);
  if (invented.length) return `${invented.join(", ")} is not in the results.`;
  // With a single one-number result, that number is what was asked for.
  if (found.length === 1 && found[0] !== undefined && omits(answer, found[0])) return `The query returned ${found[0]}, but the answer does not say so.`;
  return "";
}

export type Trace = { name: string; kind: "llm" | "tool"; start: number; end: number; input: unknown; output: unknown };

type Chunk = { text: string } | { call: ToolCallPart };

async function* callModel(p: Provider, mode: Mode, messages: ModelMessage[], last: boolean, hasBackup: boolean, signal: AbortSignal, account?: Account): AsyncGenerator<Chunk> {
  const result = streamText({
    model: p.model,
    instructions: [
      {
        role: "system",
        content: systemPrompt(mode, p.cache),
        ...(p.cache && { providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } } }),
      },
      { role: "system", content: personalPrompt(account) },
    ],
    messages,
    tools: account ? { ...tools, ...memoryTools } : tools,
    toolChoice: last ? "none" : "auto",
    maxOutputTokens: mode === "voice" ? 500 : 1500,
    maxRetries: 0,
    abortSignal: signal,
    timeout: { firstChunkMs: hasBackup ? FIRST_TOKEN_MS : 20000 },
    providerOptions: p.options as never,
    onError: () => {},
  });
  // Typed answers are held until complete so their figures can be checked. Calls need words early.
  const hold = p.hold || mode === "chat";
  let held = "";
  for await (const part of result.stream) {
    if (part.type === "text-delta") {
      if (hold) held += part.text;
      else yield { text: part.text };
    }
    else if (part.type === "tool-call")
      yield { call: { type: "tool-call", toolCallId: part.toolCallId, toolName: part.toolName, input: part.input } };
    else if (part.type === "error") throw part.error;
    else if (part.type === "abort") throw new Error("The model took too long.");
  }
  // Some models leave a stray thinking block in their text.
  const rest = held.split("</think>").at(-1)!.replace("<think>", "").trimStart();
  if (rest) yield { text: rest };
}

export async function* runAgent(turns: Turn[], mode: Mode, signal: AbortSignal, trace: Trace[], account?: Account): AsyncGenerator<AgentEvent> {
  const started = performance.now();
  const messages: ModelMessage[] = turns.map((t) => ({ role: t.role, content: t.content }));
  const queue = providers();
  if (!queue.length) {
    yield { type: "error", message: "No model key is configured on the server." };
    return;
  }
  let active = 0;
  let retried = false;
  let waited = false;
  let rechecked = false;
  /** Every result so far, as a single number where it is one. */
  const found: (number | undefined)[] = [];
  let clearsIn = Infinity;
  let firstMs = 0;

  for (let step = 0; step < MAX_STEPS; step++) {
    const last = step === MAX_STEPS - 1;
    let text = "";
    let calls: ToolCallPart[] = [];
    let wrong = "";
    const t0 = Date.now();
    if (last) messages.push({ role: "user", content: "Answer now from the results above. If they do not contain it, say so." });

    for (;;) {
      const p = queue[active];
      try {
        for await (const chunk of callModel(p, mode, messages, last, active < queue.length - 1, signal, account)) {
          if ("text" in chunk) {
            if (mode === "chat" && !rechecked && !last) wrong = problem(chunk.text, `${systemPrompt(mode, false)} ${JSON.stringify(messages)}`, found);
            if (wrong) {
              text = chunk.text;
              continue;
            }
            firstMs ||= performance.now() - started;
            text += chunk.text;
            yield { type: "text", text: chunk.text };
          } else calls.push(chunk.call);
        }
        break;
      } catch (error) {
        if (signal.aborted) return;
        console.error(`[agent] ${p.id} failed:`, error instanceof Error ? error.message : error);
        // Once words are on screen, switching models would repeat them.
        const reason = error instanceof Error ? error.message : "";
        clearsIn = Math.min(clearsIn, waitFor(reason) ?? Infinity);
        const garbled = /pars|tool choice|tool call|tool_choice/i.test(reason);
        if (!text && garbled && !retried) {
          retried = true;
          calls = [];
          continue;
        }
        if (!text && active === queue.length - 1 && !waited && clearsIn <= MAX_WAIT_MS) {
          waited = true;
          await new Promise((r) => setTimeout(r, clearsIn + 200));
          clearsIn = Infinity;
          calls = [];
          active = 0;
          continue;
        }
        if (text || active === queue.length - 1) {
          if (!text && clearsIn < 120_000) {
            yield { type: "error", message: `Too many questions at once. Please try again in ${Math.ceil(clearsIn / 1000)} seconds.` };
            return;
          }
          yield { type: "error", message: "The model is busy right now. Please try again in a moment." };
          return;
        }
        calls = [];
        active++;
      }
    }
    trace.push({ name: queue[active].id, kind: "llm", start: t0, end: Date.now(), input: messages.slice(-2), output: { text, calls } });

    if (wrong && !calls.length) {
      rechecked = true;
      messages.push(
        { role: "assistant", content: text },
        { role: "user", content: `${wrong} Write the answer again with the exact figures, querying again if needed. Do not mention this correction.` },
      );
      continue;
    }

    if (!calls.length) {
      if (!text.trim()) yield { type: "error", message: "I could not work that one out. Try rephrasing it." };
      else yield { type: "done", model: queue[active].id, ms: Math.round(performance.now() - started), firstMs: Math.round(firstMs) };
      return;
    }

    const results: ToolResultPart[] = [];
    for (const call of calls) {
      const start = Date.now();
      const t = performance.now();
      const done: Step = { tool: call.toolName, input: call.input as Step["input"], rows: [], total: 0, ms: 0 };
      let value: string;
      try {
        const out = await runTool(call.toolName, call.input, account);
        value = forModel(out);
        found.push(onlyNumber(out));
        done.rows = out.rows.slice(0, 20);
        done.total = out.total;
      } catch (error) {
        done.error = error instanceof Error ? error.message : String(error);
        value = `Error: ${done.error}. Fix it and try again.`;
      }
      done.ms = Math.round((performance.now() - t) * 10) / 10;
      trace.push({ name: call.toolName, kind: "tool", start, end: Date.now(), input: call.input, output: value });
      results.push({ type: "tool-result", toolCallId: call.toolCallId, toolName: call.toolName, output: { type: "text", value } });
      yield { type: "step", step: done };
    }
    messages.push(
      { role: "assistant", content: [...(text ? [{ type: "text" as const, text }] : []), ...calls] },
      { role: "tool", content: results },
    );
  }
}
