import { z } from "zod";
import { limited } from "./limit";

const VOICE = "aura-2-arcas-en";
const Body = z.object({ text: z.string().min(1).max(600) });

/** Turns one sentence into natural speech. Without a key the browser's own voice is used. */
export async function POST(request: Request) {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) return new Response(null, { status: 204 });
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return new Response(null, { status: 403 });
  if (limited(request, "speech", 60)) return new Response(null, { status: 429 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });

  try {
    const speech = await fetch(`https://api.deepgram.com/v1/speak?model=${VOICE}&encoding=mp3`, {
      method: "POST",
      headers: { Authorization: `Token ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
    });
    if (speech.ok) return new Response(speech.body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
    console.error("[speech]", speech.status, (await speech.text()).slice(0, 200));
  } catch (error) {
    if (!request.signal.aborted) console.error("[speech]", error instanceof Error ? error.message : error);
  }
  return new Response(null, { status: 502 });
}
