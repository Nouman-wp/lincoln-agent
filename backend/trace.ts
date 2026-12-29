import { Client, RunTree } from "langsmith";
import type { Trace } from "@/agent/loop";

/** Sends a finished run to LangSmith. Called after the response, so it never delays an answer. */
export async function sendTrace(question: string, mode: string, answer: string, spans: Trace[], start: number, end: number) {
  if (!process.env.LANGSMITH_API_KEY) return;
  try {
    const client = new Client();
    const project_name = process.env.LANGSMITH_PROJECT ?? "lincoln-agent";
    const root = new RunTree({ name: `ask (${mode})`, run_type: "chain", inputs: { question }, start_time: start, client, project_name, tracingEnabled: true });
    await root.postRun();
    for (const s of spans) {
      const child = root.createChild({ name: s.name, run_type: s.kind, inputs: { input: s.input }, start_time: s.start });
      await child.end({ output: s.output }, undefined, s.end);
      await child.postRun();
    }
    await root.end({ answer }, undefined, end);
    await root.patchRun();
    await client.awaitPendingTraceBatches();
  } catch (error) {
    console.error("[trace]", error instanceof Error ? error.message : error);
  }
}
