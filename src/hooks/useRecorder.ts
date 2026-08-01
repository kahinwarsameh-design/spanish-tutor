"use client";

import { useCallback, useRef, useState } from "react";

export type RecorderState = "idle" | "requesting" | "recording" | "error";

/**
 * Push-to-talk microphone recording via MediaRecorder.
 * Returns a Blob when stopped. Audio is sent to the server for
 * transcription and never persisted.
 */
export function useRecorder() {
  const [state, setState] = useState<RecorderState>("idle");
  const [error, setError] = useState<string | null>(null);
  const mediaRecorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);

  const start = useCallback(async () => {
    setError(null);
    setState("requesting");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4" // iOS Safari
          : "";
      const recorder = new MediaRecorder(stream.current, mimeType ? { mimeType } : undefined);
      chunks.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.current.push(e.data);
      };
      recorder.start();
      mediaRecorder.current = recorder;
      setState("recording");
    } catch (err) {
      setState("error");
      setError(
        err instanceof DOMException && err.name === "NotAllowedError"
          ? "Microphone access was denied. Allow it in your browser settings."
          : "Could not access the microphone."
      );
    }
  }, []);

  const stop = useCallback((): Promise<Blob | null> => {
    return new Promise((resolve) => {
      const recorder = mediaRecorder.current;
      if (!recorder || recorder.state === "inactive") {
        setState("idle");
        resolve(null);
        return;
      }
      recorder.onstop = () => {
        const blob = new Blob(chunks.current, { type: recorder.mimeType || "audio/webm" });
        stream.current?.getTracks().forEach((t) => t.stop());
        stream.current = null;
        mediaRecorder.current = null;
        setState("idle");
        resolve(blob.size > 200 ? blob : null); // ignore accidental taps
      };
      recorder.stop();
    });
  }, []);

  const cancel = useCallback(() => {
    const recorder = mediaRecorder.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.onstop = null;
      recorder.stop();
    }
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    mediaRecorder.current = null;
    setState("idle");
  }, []);

  return { state, error, start, stop, cancel };
}
