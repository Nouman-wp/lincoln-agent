export type Step = {
  tool: string;
  input: Record<string, unknown>;
  rows: Record<string, string | number | null>[];
  total: number;
  ms: number;
  error?: string;
};

export type AgentEvent =
  | { type: "text"; text: string }
  | { type: "step"; step: Step }
  | { type: "done"; model: string; ms: number; firstMs: number; cached?: boolean }
  | { type: "error"; message: string };

export type Turn = { role: "user" | "assistant"; content: string };
export type Mode = "chat" | "voice";

/** Timmy's first words on a call. */
export const GREETING = "Hey, it's Timmy. What do you want to know about the estimate?";
/** Samples per second of generated speech. */
export const SPEECH_RATE = 24_000;
