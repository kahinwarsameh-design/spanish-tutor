"use client";

import { useCallback, useRef, useState } from "react";

/**
 * Plays tutor speech from the TTS endpoint. Keeps the last utterance so
 * "repeat" and "repeat slower" don't re-hit the API unless speed changes.
 */
export function useTutorAudio(baseSpeed: number) {
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastText = useRef<string | null>(null);
  const cache = useRef<Map<string, string>>(new Map()); // "text@speed" → object URL

  const stop = useCallback(() => {
    audioRef.current?.pause();
    audioRef.current = null;
    setPlaying(false);
  }, []);

  const play = useCallback(
    async (text: string, speedOverride?: number) => {
      stop();
      const speed = speedOverride ?? baseSpeed;
      lastText.current = text;
      const key = `${text}@${speed}`;
      setLoading(true);
      try {
        let url = cache.current.get(key);
        if (!url) {
          const res = await fetch("/api/speech/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text, speed }),
          });
          if (!res.ok) throw new Error("TTS failed");
          const blob = await res.blob();
          url = URL.createObjectURL(blob);
          cache.current.set(key, url);
        }
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => setPlaying(false);
        audio.onerror = () => setPlaying(false);
        setPlaying(true);
        await audio.play();
      } catch {
        setPlaying(false);
        // Non-fatal: the transcript is still visible.
      } finally {
        setLoading(false);
      }
    },
    [baseSpeed, stop]
  );

  const repeat = useCallback(() => {
    if (lastText.current) play(lastText.current);
  }, [play]);

  const repeatSlower = useCallback(() => {
    if (lastText.current) play(lastText.current, Math.max(0.55, baseSpeed - 0.3));
  }, [play, baseSpeed]);

  return { play, repeat, repeatSlower, stop, playing, loading, hasLast: () => !!lastText.current };
}
