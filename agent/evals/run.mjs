// Usage: node agent/evals/run.mjs [base url] [chat|voice]
// Expected values were calculated from the workbook directly, not from the app's database.
import { readFileSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:3000";
const mode = process.argv[3] ?? "chat";
const parallel = Number(process.env.PARALLEL ?? 4);
const gapMs = Number(process.env.GAP_MS ?? 11000);
const cases = JSON.parse(readFileSync(new URL("./questions.json", import.meta.url)));

async function ask(messages) {
  const t = performance.now();
  const res = await fetch(`${base}/api/chat`, { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": `eval-${Math.random()}` }, body: JSON.stringify({ mode, messages }) });
  if (!res.ok) return { text: `HTTP ${res.status}`, steps: 0 };
  let text = "", first = 0, model = "", steps = 0, buffer = "", cached = false;
  const decoder = new TextDecoder();
  for await (const chunk of res.body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines.filter(Boolean)) {
      const e = JSON.parse(line);
      if (e.type === "text") { first ||= performance.now() - t; text += e.text; }
      else if (e.type === "step") { steps++; if (mode === "chat") { text = ""; first = 0; } }
      else if (e.type === "done") { model = e.model; cached = !!e.cached; }
      else text += ` [error: ${e.message}]`;
    }
  }
  return { text, first, total: performance.now() - t, model, steps, cached };
}

function numbers(text) {
  return [...text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(million|thousand|k\b|m\b)?/gi)].map((m) => Number(m[1].replaceAll(",", "")) * ({ m: 1e6, k: 1e3, t: 1e3 }[m[2]?.[0].toLowerCase()] ?? 1));
}

function check(c, raw) {
  const text = raw.replace(/[\u2018\u2019]/g, "'").replace(/[\u00a0\u202f]/g, " ");
  const tolerance = mode === "voice" ? 0.03 : 0.0006;
  const found = numbers(text);
  for (const n of c.numbers ?? []) if (!found.some((f) => Math.abs(f - n) <= Math.max(Math.abs(n) * tolerance, 0.006))) return `missing ${n}`;
  for (const p of c.match ?? []) if (!new RegExp(p, "i").test(text)) return `missing /${p}/`;
  for (const p of c.avoid ?? []) if (new RegExp(p, "i").test(text)) return `should not say /${p}/`;
}

const results = [];
const queue = [...cases];
await Promise.all(Array.from({ length: parallel }, async () => {
  for (let c; (c = queue.shift()); ) {
    const messages = [];
    let out;
    for (const q of [c.q].flat()) {
      messages.push({ role: "user", content: q });
      out = await ask(messages);
      messages.push({ role: "assistant", content: out.text || "-" });
    }
    const fail = check(c, out.text);
    results.push({ ...out, fail });
    console.log(`${fail ? "FAIL" : "ok  "} ${Math.round(out.first ?? 0)}ms first, ${Math.round(out.total ?? 0)}ms total, ${out.steps} steps, ${out.model} | ${[c.q].flat().join(" > ")}`);
    if (fail) console.log(`     ${fail}\n     ${out.text.replace(/\s+/g, " ").slice(0, 500)}`);
    if (/gpt-oss/.test(out.model ?? "")) await new Promise((r) => setTimeout(r, gapMs));
  }
}));
const live = results.filter((r) => r.first && !r.cached).map((r) => r.first).sort((a, b) => a - b);
const pct = (p) => Math.round(live[Math.min(live.length - 1, Math.floor(live.length * p))] ?? 0);
console.log(`\n${results.filter((r) => !r.fail).length}/${results.length} passed. First words: median ${pct(0.5)} ms, p90 ${pct(0.9)} ms.`);
