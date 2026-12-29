"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GREETING } from "@/agent/types";
import { clean, createRecognition, hesitating, meaningful, RESUMED, Speaker, VoiceActivity, type Recognition } from "./speech";
import { spoken, wantsExact } from "./spoken";

export type Phase = "idle" | "listening" | "thinking" | "speaking";
type Ask = (question: string, onText: (t: string) => void, signal: AbortSignal) => Promise<string | null>;
export type Call = ReturnType<typeof useCall>;

// Quiet needed before answering: longer when the words sound unfinished.
const PAUSE_MS = 1300;
const HESITATION_MS = 3200;
/** Steady background noise can't hold a turn open for longer than this. */
const MAX_HOLD_MS = 9000;
const FILLER_AFTER_MS = 2500;

const words = (s: string) => meaningful(s).split(" ").filter(Boolean).length;

export function useCall(ask: Ask) {
  const [phase, setPhaseState] = useState<Phase>("idle");
  const [caption, setCaption] = useState("");
  const [muted, setMutedState] = useState(false);
  const [problem, setProblem] = useState("");
  const [startedAt, setStartedAt] = useState(0);

  const phaseRef = useRef<Phase>("idle");
  const mutedRef = useRef(false);
  const recognition = useRef<Recognition | null>(null);
  const speaker = useRef<Speaker | null>(null);
  const activity = useRef<VoiceActivity | null>(null);
  const request = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  /** What the caller has said this turn, and when words last arrived. */
  const heard = useRef({ text: "", at: 0 });
  const askRef = useRef(ask);
  useEffect(() => {
    askRef.current = ask;
  });

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  const stopMic = useCallback(() => {
    clearInterval(timer.current);
    const r = recognition.current;
    recognition.current = null;
    if (r) {
      r.onresult = r.onerror = r.onend = null;
      r.abort();
    }
  }, []);

  /** Answers what was heard. The microphone stays open until Timmy starts to speak. */
  const answer = useCallback(async () => {
    clearInterval(timer.current);
    setPhase("thinking");
    const abort = new AbortController();
    request.current = abort;
    const voice = speaker.current!;
    voice.open();
    const exact = (voice.exact = wantsExact(heard.current.text));
    const show = (s: string) => setCaption(exact ? s : spoken(s));
    let said = "";
    const filler = setTimeout(() => !said && voice.say("One sec, let me look."), FILLER_AFTER_MS);
    const error = await askRef.current(
      heard.current.text,
      (t) => {
        if (abort.signal.aborted) return;
        said += t;
        // A figure at the very end may still be arriving, so it waits for the next words.
        show(clean(said).replace(/\$?\d[\d,.]*\s*\w*$/, ""));
        voice.push(t);
      },
      abort.signal,
    );
    clearTimeout(filler);
    if (abort.signal.aborted) return;
    show(clean(said));
    if (error) {
      setCaption(error);
      voice.push(` ${error}`);
    }
    voice.close();
  }, [setPhase]);

  /** Waits for the caller to really finish: no new words, no voice, and a complete thought. */
  const waitForEnd = useCallback(() => {
    clearInterval(timer.current);
    timer.current = setInterval(() => {
      const { text, at } = heard.current;
      if (!meaningful(text)) return;
      const now = Date.now();
      const quiet = now - Math.max(at, activity.current?.lastVoice ?? 0);
      if (quiet >= (hesitating(text) ? HESITATION_MS : PAUSE_MS) || now - at > MAX_HOLD_MS) void answer();
    }, 100);
  }, [answer]);

  const listen = useCallback(() => {
    if (phaseRef.current === "idle") return;
    stopMic();
    setPhase("listening");
    heard.current = { text: "", at: 0 };
    if (mutedRef.current) return;

    const open = () => {
      const r = createRecognition();
      if (!r) return;
      recognition.current = r;
      // Recognition can restart mid-sentence, so earlier words are carried over.
      const before = heard.current.text;
      r.onresult = (e) => {
        let text = before;
        for (let i = 0; i < e.results.length; i++) text += ` ${e.results[i][0].transcript}`;
        text = text.replace(/\s+/g, " ").trim();
        if (!text || text === heard.current.text) return;
        const more = words(text) > words(heard.current.text);
        if (phaseRef.current === "thinking") {
          if (!more) return;
          // The caller carried on talking: drop the early answer and keep listening.
          request.current?.abort(RESUMED);
          speaker.current?.cancel();
          setPhase("listening");
          waitForEnd();
        }
        heard.current = { text, at: Date.now() };
        setProblem("");
        setCaption(text);
      };
      r.onerror = ({ error }) => {
        if (error === "not-allowed" || error === "service-not-allowed")
          setProblem("The microphone is blocked. Allow it in the address bar, then unmute.");
        else if (error === "audio-capture") setProblem("No microphone was found.");
        else if (error === "network") setProblem("Speech recognition lost its connection. Retrying.");
        else return;
        if (error !== "network") {
          mutedRef.current = true;
          setMutedState(true);
        }
      };
      // Browsers end recognition after a silence, so reopen it while listening.
      r.onend = () => {
        if (recognition.current !== r) return;
        recognition.current = null;
        const wanted = () => (phaseRef.current === "listening" || phaseRef.current === "thinking") && !recognition.current && !mutedRef.current;
        setTimeout(() => wanted() && open(), 150);
      };
      try {
        r.start();
      } catch {
        recognition.current = null;
      }
    };
    open();
    waitForEnd();
  }, [setPhase, stopMic, waitForEnd]);

  const start = useCallback(() => {
    if (!createRecognition() || !("speechSynthesis" in window)) {
      setProblem("Calls need Chrome or Edge. You can still type your questions here.");
      return false;
    }
    setProblem("");
    mutedRef.current = false;
    setMutedState(false);
    activity.current = new VoiceActivity();
    void activity.current.start();
    const voice = (speaker.current = new Speaker());
    voice.onStart = () => {
      if (phaseRef.current === "idle") return;
      stopMic();
      setPhase("speaking");
    };
    voice.onIdle = () => listen();
    setStartedAt(Date.now());
    setPhase("speaking");
    setCaption(GREETING);
    voice.open();
    voice.push(GREETING);
    voice.close();
    return true;
  }, [listen, setPhase, stopMic]);

  /** Stops Timmy and listens again. While listening, sends what was heard without waiting. */
  const interrupt = useCallback(() => {
    if (phaseRef.current === "listening") {
      if (meaningful(heard.current.text)) void answer();
      return;
    }
    if (phaseRef.current === "idle") return;
    request.current?.abort();
    speaker.current?.cancel();
    setCaption("");
    listen();
  }, [answer, listen]);

  const end = useCallback(() => {
    setPhase("idle");
    request.current?.abort();
    speaker.current?.dispose();
    speaker.current = null;
    activity.current?.stop();
    activity.current = null;
    stopMic();
    setCaption("");
  }, [setPhase, stopMic]);

  const toggleMute = useCallback(() => {
    mutedRef.current = !mutedRef.current;
    setMutedState(mutedRef.current);
    setProblem("");
    if (mutedRef.current) {
      if (phaseRef.current !== "speaking") stopMic();
    } else if (phaseRef.current === "listening") listen();
  }, [listen, stopMic]);

  useEffect(() => end, [end]);

  return { phase, caption, muted, problem, startedAt, start, interrupt, end, toggleMute };
}
