const hits = new Map<string, number[]>();

/** True when one visitor has called an endpoint too often in the last minute. */
export function limited(request: Request, endpoint: string, perMinute: number) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const key = `${endpoint}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  if (hits.size > 5000) hits.clear();
  hits.set(key, recent);
  return recent.length > perMinute;
}
