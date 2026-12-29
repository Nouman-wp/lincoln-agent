import { GREETING, SPEECH_RATE } from "@/agent/types";
import { spoken } from "./spoken";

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

/** Abort reason for a question the caller had not finished asking. */
export const RESUMED = "resumed";

const FILLER = /\b(u+m+|u+h+|a{2,}h*|ah+|e+r+m*|h+m+|m{2,})\b[,.]?/gi;
const HANGING =
  /\b(and|or|but|so|then|also|because|if|the|a|an|this|these|those|my|our|its|of|for|to|in|on|at|by|per|from|with|without|between|versus|than|about|like|is|are|was|were|do|does|did|can|could|would|what|what's|which|who|where|when|why|how|how much|how many|tell me|show me|give me|compare|i|i want|i mean|let me)$/i;

export const meaningful = (s: string) => s.replace(FILLER, " ").replace(/[\s,.?!]+/g, " ").trim();

/** True when the words so far sound like the middle of a sentence. */
export function hesitating(s: string) {
  const line = s.trim();
  const endsOnFiller = line.replace(FILLER, "").trimEnd().length < line.length && new RegExp(`${FILLER.source}$`, "i").test(line);
  return endsOnFiller || HANGING.test(meaningful(line));
}

/**
 * Notices voice on the microphone, including drawn-out sounds such as "aaa" that
 * speech recognition leaves out of its text.
 */
export class VoiceActivity {
  lastVoice = 0;
  private timer?: ReturnType<typeof setInterval>;
  private stream?: MediaStream;
  private context?: AudioContext;
  private ended = false;

  async start() {
    // Phones let only one listener use the microphone, and recognition needs it.
    if (matchMedia("(pointer: coarse)").matches) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false } });
      this.stream = stream;
      if (this.ended) return this.stop();
      this.context = new AudioContext();
      const meter = this.context.createAnalyser();
      meter.fftSize = 1024;
      this.context.createMediaStreamSource(stream).connect(meter);
      const samples = new Float32Array(meter.fftSize);
      let room = 0.004;
      this.timer = setInterval(() => {
        meter.getFloatTimeDomainData(samples);
        const level = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
        if (level > Math.max(0.01, room * 3)) this.lastVoice = Date.now();
        // Follows the background noise: down quickly, up slowly.
        room += (level - room) * (level < room ? 0.2 : 0.002);
      }, 50);
    } catch {}
  }
  stop() {
    this.ended = true;
    clearInterval(this.timer);
    this.stream?.getTracks().forEach((t) => t.stop());
    if (this.context?.state !== "closed") void this.context?.close();
  }
}

/** The most natural English voice this browser has. */
function pickVoice() {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.replace("_", "-").startsWith("en"));
  const score = (v: SpeechSynthesisVoice) =>
    (/natural|neural|premium|enhanced/i.test(v.name) ? 10 : 0) +
    (/multilingual/i.test(v.name) ? 3 : 0) +
    (/andrew|brian/i.test(v.name) ? 3 : /\bava\b|emma/i.test(v.name) ? 2 : 0) +
    (/google|samantha/i.test(v.name) ? 4 : 0) +
    (/en-us/i.test(v.lang.replace("_", "-")) ? 1 : 0);
  return voices.sort((a, b) => score(b) - score(a))[0];
}

/** Fetches the greeting early, so a call opens without a wait. */
export const warmGreeting = () => void fetch("/api/speech").then((r) => r.arrayBuffer()).catch(() => {});

export const clean = (s: string) => s.replace(/[*_`#|>]/g, " ").replace(/\s+/g, " ").trim();

type Audio = ReadableStreamDefaultReader<Uint8Array>;
type Line = { text: string; audio: Promise<Audio | null> };

/** Head start before the first sound, so small network gaps are not heard. */
const LEAD_S = 0.12;

/** Speaks text sentence by sentence while it is still arriving. */
export class Speaker {
  private buffer = "";
  private queue: Line[] = [];
  private playing = false;
  private closed = true;
  /** Read figures digit for digit instead of rounding them. */
  exact = false;
  private turn = new AbortController();
  private context = new AudioContext();
  private sources = new Set<AudioBufferSourceNode>();
  // One failure keeps the browser's voice for the whole call, so it never changes midway.
  private studio = true;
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
    if (!this.playing) this.onIdle();
  }
  say(text: string) {
    const line = this.exact ? clean(text) : spoken(clean(text));
    if (!line) return;
    this.queue.push({ text: line, audio: this.load(line, this.turn.signal) });
    if (!this.playing) void this.play(this.turn.signal);
  }
  cancel() {
    this.turn.abort();
    this.turn = new AbortController();
    this.queue = [];
    this.buffer = "";
    this.playing = false;
    this.closed = true;
    this.sources.forEach((s) => s.stop());
    this.sources.clear();
    speechSynthesis.cancel();
  }
  dispose() {
    this.cancel();
    if (this.context.state !== "closed") void this.context.close();
  }

  private async load(text: string, signal: AbortSignal) {
    if (!this.studio) return null;
    try {
      const res = await (text === GREETING
        ? fetch("/api/speech", { signal })
        : fetch("/api/speech", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: text.slice(0, 600) }), signal }));
      if (res.status === 200 && res.body) return res.body.getReader();
    } catch {}
    if (!signal.aborted) this.studio = false;
    return null;
  }

  private async play(signal: AbortSignal) {
    this.playing = true;
    for (let line; (line = this.queue.shift()); ) {
      const audio = await line.audio;
      if (signal.aborted) return;
      await (audio && this.studio ? this.playAudio(audio, signal) : this.speak(line.text));
      if (signal.aborted) return;
    }
    this.playing = false;
    if (this.closed) this.onIdle();
  }
  /** Plays raw audio while it is still downloading. */
  private async playAudio(audio: Audio, signal: AbortSignal) {
    const { context } = this;
    void context.resume();
    let next = 0;
    let odd = new Uint8Array(0);
    try {
      for (let part; !(part = await audio.read()).done; ) {
        if (signal.aborted) return;
        // A sample is two bytes, and a chunk can end halfway through one.
        const bytes = new Uint8Array(odd.length + part.value.length);
        bytes.set(odd);
        bytes.set(part.value, odd.length);
        const count = bytes.length >> 1;
        odd = bytes.slice(count * 2);
        if (!count) continue;
        const view = new DataView(bytes.buffer);
        const buffer = context.createBuffer(1, count, SPEECH_RATE);
        const samples = buffer.getChannelData(0);
        for (let i = 0; i < count; i++) samples[i] = view.getInt16(i * 2, true) / 32768;
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(context.destination);
        source.onended = () => this.sources.delete(source);
        this.sources.add(source);
        if (!next) this.onStart();
        next = Math.max(next, context.currentTime + (next ? 0.02 : LEAD_S));
        source.start(next);
        next += buffer.duration;
      }
    } catch {}
    const left = (next - context.currentTime) * 1000;
    if (left > 0 && !signal.aborted) await new Promise((r) => setTimeout(r, left));
  }
  private speak(text: string) {
    return new Promise<void>((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      const voice = pickVoice();
      if (voice) u.voice = voice;
      u.lang = voice?.lang ?? "en-US";
      u.onstart = () => this.onStart();
      u.onend = u.onerror = () => resolve();
      speechSynthesis.speak(u);
    });
  }
}
