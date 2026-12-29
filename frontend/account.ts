import type { SupabaseClient } from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";

export type User = { id: string; name: string; email: string; picture?: string };
type State = { status: "loading" | "guest" | "user"; user?: User };

const LOADING: State = { status: "loading" };
let state = LOADING;
const listeners = new Set<() => void>();
let client: Promise<SupabaseClient> | undefined;

/** Loaded on demand, so it never slows the first paint. */
export function supabase() {
  return (client ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { flowType: "pkce" } }),
  ));
}

function set(next: State) {
  state = next;
  listeners.forEach((l) => l());
}

/** Watches the session and reports the account id, or null for a guest. */
export function watchAccount(onChange: (uid: string | null) => void) {
  let stop = () => {};
  let ended = false;
  let known: string | null | undefined;
  void supabase()
    .then((db) => {
      if (ended) return;
      const { data } = db.auth.onAuthStateChange((_event, session) => {
        const u = session?.user;
        const uid = u?.id ?? null;
        if (uid === known) return;
        known = uid;
        const m = u?.user_metadata ?? {};
        set(u ? { status: "user", user: { id: u.id, name: m.full_name ?? m.name ?? u.email ?? "You", email: u.email ?? "", picture: m.avatar_url ?? m.picture } } : { status: "guest" });
        // Supabase asks for its own calls to wait until this callback returns.
        setTimeout(() => !ended && onChange(uid), 0);
      });
      stop = () => data.subscription.unsubscribe();
    })
    .catch(() => set({ status: "guest" }));
  return () => {
    ended = true;
    stop();
  };
}

export async function getToken() {
  if (state.status === "guest") return;
  try {
    return (await (await supabase()).auth.getSession()).data.session?.access_token;
  } catch {}
}

/** Sends the person to Google. Resolves to a message only if that fails. */
export async function signIn() {
  try {
    // Checked first, because the redirect would otherwise end on a raw error page.
    const settings = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! } });
    if (!(await settings.json()).external?.google) return "Google sign-in is not switched on yet.";
    const { error } = await (await supabase()).auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}/`, queryParams: { prompt: "select_account" } },
    });
    return error ? "Google sign-in is not available right now." : "";
  } catch {
    return "Google sign-in could not start. Check your connection.";
  }
}

export const signOut = async () => void (await (await supabase()).auth.signOut({ scope: "local" }));

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export const useAccount = () => useSyncExternalStore(subscribe, () => state, () => LOADING);
