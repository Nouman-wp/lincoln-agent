import { createAnthropic } from "@ai-sdk/anthropic";
import { createGroq } from "@ai-sdk/groq";
import type { LanguageModel } from "ai";

type Options = Record<string, Record<string, string | boolean | { type: string }>>;
export type Provider = { id: string; model: LanguageModel; options: Options; cache: boolean };

/** Models in the order they are tried. */
export function providers(): Provider[] {
  const out: Provider[] = [];
  if (process.env.ANTHROPIC_API_KEY) {
    const anthropic = createAnthropic();
    out.push({
      id: "claude-haiku-5-5",
      model: anthropic("claude-haiku-5-5"),
      options: { anthropic: { thinking: { type: "disabled" }, effort: "low" } },
      cache: true,
    });
  }
  if (process.env.GROQ_API_KEY) {
    const groq = createGroq();
    for (const id of ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]) {
      out.push({ id, model: groq(id), options: { groq: { reasoningEffort: "low", reasoningFormat: "hidden" } }, cache: false });
    }
  }
  return out;
}
