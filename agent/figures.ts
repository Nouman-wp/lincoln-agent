const DOLLARS = /\$\s?(\d[\d,]*\.\d{2})(?!\d|\s*(?:million|billion|thousand|[mbk]\b))/gi;
/** Figures written with thousands separators, such as 11,090 or $1,889,663. */
const GROUPED = /(?<![\d.,])\$?\s?(\d{1,3}(?:,\d{3})+(?:\.\d+)?)(?![\d,]|\.\d|\s*(?:million|billion|thousand|[mbk]\b))/gi;
const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
const SCALED = /(\d[\d,]*(?:\.\d+)?)\s*(thousand|million|billion|[kmb]\b)?/gi;
const SCALE: Record<string, number> = { t: 1e3, k: 1e3, m: 1e6, b: 1e9 };
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
/** Some models group digits with thin spaces, as in 53\u202f473.08. */
const commas = (s: string) => s.replace(/(?<=\d)[\u00a0\u2009\u202f](?=\d{3}(?!\d))/g, ",");
const value = (n: string) => Number(n.replaceAll(",", ""));

/** Exact figures in an answer that appear nowhere in what the model was given. */
export function unsupported(answer: string, evidence: string) {
  answer = commas(answer);
  const given = (evidence.match(NUMBER) ?? []).map(value);
  const cents = new Set(given.map((n) => n.toFixed(2)));
  const whole = new Set(given.map((n) => Math.round(n)));
  const wrong = new Set<string>();
  for (const m of answer.matchAll(DOLLARS)) if (!cents.has(value(m[1]).toFixed(2))) wrong.add(`$${m[1]}`);
  for (const m of answer.matchAll(GROUPED)) {
    const n = value(m[1]);
    // A whole number may be the rounded form of a figure with decimals.
    if (!cents.has(n.toFixed(2)) && !(Number.isInteger(n) && whole.has(n)) && !wrong.has(`$${m[1]}`)) wrong.add(m[0].trim());
  }
  return [...wrong];
}

/** True when a query returned one number and the answer does not contain it. */
export function omits(answer: string, result: number) {
  // Zero is often said in words, such as "none".
  if (!result) return false;
  const said = [...commas(answer).matchAll(SCALED)].map((m) => value(m[1]) * (SCALE[m[2]?.[0].toLowerCase()] ?? 1));
  WORDS.forEach((w, i) => new RegExp(`\\b${w}\\b`, "i").test(answer) && said.push(i));
  const size = Math.abs(result);
  // Shares are stored as 0 to 1 and may be written as a percentage.
  return !said.some((n) => [size, size * 100].some((r) => Math.abs(n - r) <= (Number.isInteger(result) && size < 1000 ? 0 : r * 0.006)));
}
