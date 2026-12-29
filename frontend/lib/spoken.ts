const SCALE: Record<string, number> = { thousand: 1e3, k: 1e3, million: 1e6, m: 1e6, billion: 1e9, b: 1e9 };
const AMOUNT =
  /(?:\b(about|around|roughly|approximately|nearly|almost|over|under|above|below|more than|less than)\s+)?(?:\$\s?(\d[\d,]*(?:\.\d+)?)(?:\s*(thousand|million|billion|[kmb])\b)?(?:\s+dollars\b)?|\b(\d[\d,]*(?:\.\d+)?)(?:\s+(thousand|million|billion))?\s+dollars\b)/gi;
const REPEAT = /^\s*(?:,|\(|:|-|\u2013|\u2014)?\s*(?:or|exactly|precisely|specifically|to be exact|that is|that's|,|\s)*$/i;

type Amount = { start: number; end: number; lead: string; value: number };

/** Rounds the way people do. "over" and "under" stay true after rounding. */
function round(value: number, lead: string, fine: boolean) {
  const [unit, places, word] = value >= 999_500_000 ? [1e9, 2, " billion"] : value >= 999_500 ? [1e6, fine ? 2 : 1, " million"] : value >= 10_000 ? [1e3, fine ? 1 : 0, " thousand"] : [1, 0, ""];
  const step = unit === 1 && value >= 1000 && !fine ? 100 : unit / 10 ** places;
  const how = /over|above|more/i.test(lead) ? Math.floor : /under|below|less|nearly|almost/i.test(lead) ? Math.ceil : Math.round;
  // The small shift keeps a figure that is already round from moving a step.
  const steps = how === Math.floor ? Math.floor(value / step + 1e-6) : how === Math.ceil ? Math.ceil(value / step - 1e-6) : Math.round(value / step);
  const rounded = steps * step;
  return { rounded, words: `${(rounded / unit).toLocaleString("en-US", { maximumFractionDigits: places })}${word} dollars` };
}

/** Rewrites figures for the ear: "$1,889,662.82" becomes "about 1.9 million dollars". */
export function spoken(text: string) {
  const amounts: Amount[] = [];
  for (const m of text.matchAll(AMOUNT)) {
    const value = Number((m[2] ?? m[4]).replaceAll(",", "")) * (SCALE[(m[3] ?? m[5])?.toLowerCase()] ?? 1);
    // Unit prices such as $42.50 are short enough to say in full.
    if (value >= 100) amounts.push({ start: m.index, end: m.index + m[0].length, lead: m[1] ?? "", value });
  }
  let out = "";
  let at = 0;
  let previous: Amount | undefined;
  for (const a of amounts) {
    const between = text.slice(at, a.start);
    const same = previous && Math.abs(previous.value - a.value) <= a.value * 0.03 && REPEAT.test(between);
    if (same) {
      // The same figure again, usually the exact version of the rounded one.
      at = a.end + (between.includes("(") && text[a.end] === ")" ? 1 : 0);
      continue;
    }
    // Two different figures must not end up sounding identical.
    const clash = amounts.some((b) => b !== a && b.value !== a.value && Math.abs(b.value - a.value) > a.value * 0.001 && round(b.value, "", false).words === round(a.value, "", false).words);
    const { rounded, words } = round(a.value, a.lead, clash);
    const lead = a.lead || (Math.abs(rounded - a.value) > 0.5 ? "about" : "");
    const opens = !out.trim() && !between.trim() && !a.lead;
    out += between + (lead ? `${opens ? "About" : lead} ` : "") + words;
    at = a.end;
    previous = a;
  }
  // Long quantities lose their decimals too.
  return (out + text.slice(at)).replace(/\b\d{1,3}(?:,\d{3})+\.\d+/g, (n) => Math.round(Number(n.replaceAll(",", ""))).toLocaleString("en-US"));
}

/** True when the caller wants every digit. */
export const wantsExact = (question: string) => /\b(exact|exactly|precise|precisely|cents?|to the (?:dollar|penny)|full (?:figure|number|amount))\b/i.test(question);
