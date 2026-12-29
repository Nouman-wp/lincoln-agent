import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type Account = { db: SupabaseClient; name: string; facts: { id: number; fact: string }[]; recent: string[]; chatId?: string };

const MAX_FACTS = 30;
const LOOKUP_MS = 1500;

/** Loads what Timmy knows about the signed-in person. Returns undefined for guests. */
export async function loadAccount(request: Request, chatId?: string): Promise<Account | undefined> {
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!token || !url || !key) return;
  // The person's own token goes with every query, so the database enforces who sees what.
  const db = createClient(url, key, { accessToken: async () => token });
  const signal = AbortSignal.timeout(LOOKUP_MS);
  const [facts, chats] = await Promise.all([
    db.from("memories").select("id, fact").order("id", { ascending: false }).limit(MAX_FACTS).abortSignal(signal),
    db.from("chats").select("id, title, updated_at").order("updated_at", { ascending: false }).limit(7).abortSignal(signal),
  ]);
  if (facts.error || chats.error) {
    console.error("[account]", (facts.error ?? chats.error)?.message);
    return;
  }
  let name = "";
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    name = String(claims.user_metadata?.full_name ?? claims.user_metadata?.name ?? "").replace(/[^\p{L}\p{M} .'-]/gu, "").slice(0, 60);
  } catch {}
  return {
    db,
    name,
    chatId,
    facts: facts.data.reverse(),
    recent: chats.data.filter((c) => c.id !== chatId).slice(0, 6).map((c) => `${c.updated_at.slice(0, 10)}: ${c.title}`),
  };
}

export async function remember(account: Account, fact: string) {
  const text = fact.replace(/\s+/g, " ").trim().slice(0, 300);
  if (!text) throw new Error("There is nothing to remember.");
  if (account.facts.length >= MAX_FACTS) throw new Error("Memory is full. Forget an old note first.");
  const { data, error } = await account.db.from("memories").upsert({ fact: text }, { onConflict: "user_id,fact" }).select("id, fact").single();
  if (error) throw new Error("The note could not be saved.");
  if (!account.facts.some((f) => f.id === data.id)) account.facts.push(data);
}

export async function forget(account: Account, id: number) {
  const { data, error } = await account.db.from("memories").delete().eq("id", id).select("id");
  if (error || !data.length) throw new Error("That note was not found.");
  account.facts = account.facts.filter((f) => f.id !== id);
}

export async function searchChats(account: Account, query: string) {
  const { data, error } = await account.db.rpc("search_chats", { query: query.slice(0, 200), skip: account.chatId ?? null });
  if (error) throw new Error("Past chats could not be searched.");
  return (data as { title: string; updated_at: string; excerpt: string }[]).map((r) => ({ chat: r.title, date: r.updated_at.slice(0, 10), excerpt: r.excerpt }));
}
