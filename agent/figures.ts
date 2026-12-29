const DOLLARS = /\$\s?(\d[\d,]*\.\d{2})(?!\d|\s*(?:million|billion|thousand|[mbk]\b))/gi;
const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
const cents = (n: string) => Number(n.replaceAll(",", "")).toFixed(2);

/** Exact dollar figures in an answer that appear nowhere in what the model was given. */
export function unsupported(answer: string, evidence: string) {
  const known = new Set((evidence.match(NUMBER) ?? []).map(cents));
  return [...new Set([...answer.matchAll(DOLLARS)].filter((m) => !known.has(cents(m[1]))).map((m) => `$${m[1]}`))];
}
