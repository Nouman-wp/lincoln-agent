import { z } from "zod";
import { GREETING, SPEECH_RATE } from "@/agent/types";
import { limited } from "./limit";

const VOICE = "aura-2-arcas-en";
const Body = z.object({ text: z.string().min(1).max(600) });

/** Streams natural speech as raw 16-bit audio. Without a key the browser's own voice is used. */
async function speak(request: Request, text: string, cache: string) {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) return new Response(null, { status: 204 });
  try {
    const speech = await fetch(`https://api.deepgram.com/v1/speak?model=${VOICE}&encoding=linear16&sample_rate=${SPEECH_RATE}&container=none`, {
      method: "POST",
      headers: { Authorization: `Token ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(12_000)]),
    });
    if (speech.ok) return new Response(speech.body, { headers: { "Content-Type": "application/octet-stream", "Cache-Control": cache } });
    console.error("[speech]", speech.status, (await speech.text()).slice(0, 200));
  } catch (error) {
    if (!request.signal.aborted) console.error("[speech]", error instanceof Error ? error.message : error);
  }
  return new Response(null, { status: 502 });
}

/** The greeting never changes, so it is cached close to the caller. */
export function GET(request: Request) {
  return speak(request, GREETING, "public, max-age=3600, s-maxage=31536000");
}

export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return new Response(null, { status: 403 });
  if (limited(request, "speech", 60)) return new Response(null, { status: 429 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  return speak(request, parsed.data.text, "no-store");
}
