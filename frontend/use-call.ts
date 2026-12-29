"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clean, createRecognition, Speaker, type Recognition } from "./speech";

export type Phase = "idle" | "listening" | "thinking" | "speaking";
type Ask = (question: string, onText: (t: string) => void, signal: AbortSignal) => Promise<string | null>;

const FINAL_PAUSE_MS = 350;
const INTERIM_PAUSE_MS = 1100;
const FILLER_AFTER_MS = 900;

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
  const request = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const askRef = useRef(ask);
  useEffect(() => {
    askRef.current = ask;
  });

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  const stopMic = useCallback(() => {
    clearTimeout(timer.current);
    const r = recognition.current;
    recognition.current = null;
    if (r) {
      r.onresult = r.onerror = r.onend = null;
      r.abort();
    }
  }, []);

  const listen = useCallback(() => {
    if (phaseRef.current === "idle") return;
    stopMic();
    setPhase("listening");
    if (mutedRef.current) return;

    const open = () => {
      const r = createRecognition();
      if (!r) return;
      recognition.current = r;
      r.onresult = (e) => {
        let heard = "";
        let allFinal = true;
        for (let i = 0; i < e.results.length; i++) {
          heard += e.results[i][0].transcript + " ";
          allFinal &&= e.results[i].isFinal;
        }
        heard = heard.replace(/\s+/g, " ").trim();
        if (!heard) return;
        setProblem("");
        setCaption(heard);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void send(heard), allFinal ? FINAL_PAUSE_MS : INTERIM_PAUSE_MS);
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
        if (phaseRef.current === "listening" && !mutedRef.current) setTimeout(() => phaseRef.current === "listening" && !recognition.current && !mutedRef.current && open(), 250);
      };
      try {
        r.start();
      } catch {
        recognition.current = null;
      }
    };

    const send = async (question: string) => {
      stopMic();
      setPhase("thinking");
      const abort = new AbortController();
      request.current = abort;
      const voice = speaker.current!;
      voice.open();
      let spoken = "";
      const filler = setTimeout(() => !spoken && voice.say("Let me check that."), FILLER_AFTER_MS);
      const error = await askRef.current(
        question,
        (t) => {
          if (abort.signal.aborted) return;
          spoken += t;
          setCaption(clean(spoken));
          voice.push(t);
        },
        abort.signal,
      );
      clearTimeout(filler);
      if (abort.signal.aborted) return;
      if (error) {
        setCaption(error);
        voice.push(` ${error}`);
      }
      voice.close();
    };

    open();
  }, [setPhase, stopMic]);

  const start = useCallback(() => {
    if (!createRecognition() || !("speechSynthesis" in window)) {
      setProblem("Calls need Chrome or Edge. You can still type your questions here.");
      return false;
    }
    setProblem("");
    mutedRef.current = false;
    setMutedState(false);
    const voice = (speaker.current = new Speaker());
    voice.onStart = () => phaseRef.current !== "idle" && setPhase("speaking");
    voice.onIdle = () => listen();
    setStartedAt(Date.now());
    setPhase("speaking");
    const hello = "Hi, I have the Lincoln estimate open. What would you like to know?";
    setCaption(hello);
    voice.open();
    voice.push(hello);
    voice.close();
    return true;
  }, [listen, setPhase]);

  const interrupt = useCallback(() => {
    if (phaseRef.current !== "speaking" && phaseRef.current !== "thinking") return;
    request.current?.abort();
    speaker.current?.cancel();
    setCaption("");
    listen();
  }, [listen]);

  const end = useCallback(() => {
    setPhase("idle");
    request.current?.abort();
    speaker.current?.cancel();
    stopMic();
    setCaption("");
  }, [setPhase, stopMic]);

  const toggleMute = useCallback(() => {
    mutedRef.current = !mutedRef.current;
    setMutedState(mutedRef.current);
    setProblem("");
    if (phaseRef.current !== "listening") return;
    if (mutedRef.current) stopMic();
    else listen();
  }, [listen, stopMic]);

  useEffect(() => end, [end]);

  return { phase, caption, muted, problem, startedAt, start, interrupt, end, toggleMute };
}
