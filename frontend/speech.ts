/** Minimal types for the browser speech recognition API. */
export type RecognitionEvent = { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> };
export type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  abort(): void;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

export function createRecognition(): Recognition | null {
  const w = window as unknown as Record<string, new () => Recognition>;
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) return null;
  const r = new Ctor();
  r.lang = "en-US";
  r.continuous = true;
  r.interimResults = true;
  return r;
}

function pickVoice() {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.replace("_", "-").startsWith("en"));
  const score = (v: SpeechSynthesisVoice) =>
    (/natural|neural|premium|enhanced/i.test(v.name) ? 8 : 0) +
    (/google us english|samantha|aria|jenny/i.test(v.name) ? 4 : 0) +
    (/en-us/i.test(v.lang.replace("_", "-")) ? 1 : 0);
  return voices.sort((a, b) => score(b) - score(a))[0];
}

export const clean = (s: string) => s.replace(/[*_`#|>]/g, " ").replace(/\s+/g, " ").trim();

/** Speaks text sentence by sentence while it is still arriving. */
export class Speaker {
  private buffer = "";
  private pending = new Set<SpeechSynthesisUtterance>();
  private closed = true;
  onIdle: () => void = () => {};
  onStart: () => void = () => {};

  open() {
    this.cancel();
    this.closed = false;
  }
  push(text: string) {
    this.buffer += text;
    // A sentence ends at . ! ? followed by a space, so "69.3 million" stays whole.
    for (let m; (m = this.buffer.match(/^([\s\S]*?[.!?])\s+/)); ) {
      this.say(m[1]);
      this.buffer = this.buffer.slice(m[0].length);
    }
  }
  close() {
    this.say(this.buffer);
    this.buffer = "";
    this.closed = true;
    if (!this.pending.size) this.onIdle();
  }
  say(text: string) {
    const line = clean(text);
    if (!line) return;
    const u = new SpeechSynthesisUtterance(line);
    const voice = pickVoice();
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? "en-US";
    u.rate = 1.05;
    u.onstart = () => this.pending.has(u) && this.onStart();
    u.onend = u.onerror = () => {
      if (this.pending.delete(u) && !this.pending.size && this.closed) this.onIdle();
    };
    this.pending.add(u);
    speechSynthesis.speak(u);
  }
  cancel() {
    this.pending.clear();
    this.buffer = "";
    this.closed = true;
    speechSynthesis.cancel();
  }
}
