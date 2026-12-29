import { useSyncExternalStore } from "react";

export type Theme = "system" | "light" | "dark";
const KEY = "cv.theme";

const listeners = new Set<() => void>();
let current: Theme | undefined;

function read(): Theme {
  if (current) return current;
  try {
    const t = localStorage.getItem(KEY);
    current = t === "light" || t === "dark" ? t : "system";
  } catch {
    current = "system";
  }
  return current;
}

function apply() {
  const dark = read() === "dark" || (read() === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  const next = dark ? "dark" : "light";
  const root = document.documentElement;
  if (root.dataset.theme === next) return;
  const set = () => void (root.dataset.theme = next);
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(set);
  else set();
}

export function setTheme(t: Theme) {
  current = t;
  try {
    localStorage.setItem(KEY, t);
  } catch {}
  apply();
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const media = matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", apply);
  return () => {
    listeners.delete(listener);
    media.removeEventListener("change", apply);
  };
}

export const useTheme = () => useSyncExternalStore(subscribe, read, () => "system" as Theme);
