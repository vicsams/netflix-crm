"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import { Spinner } from "@/shared/components/ui/spinner";
import { transcribeAssistantAudio } from "@/features/assistant/services/assistant";
import { getErrorMessage } from "@/shared/lib/errors";
import { cn } from "@/shared/lib/utils";

export const MAX_RECORDING_SECONDS = 60;

export type VoiceRecordingState = {
  recording: boolean;
  transcribing: boolean;
  elapsedSeconds: number;
};

function pickAudioMimeType(): { mimeType?: string; ext: string } {
  if (typeof MediaRecorder === "undefined") return { ext: "webm" };
  const candidates: { mimeType: string; ext: string }[] = [
    { mimeType: "audio/webm;codecs=opus", ext: "webm" },
    { mimeType: "audio/webm", ext: "webm" },
    { mimeType: "audio/mp4", ext: "m4a" },
    { mimeType: "audio/ogg;codecs=opus", ext: "ogg" },
  ];
  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }
  return { ext: "webm" };
}

export default function VoiceRecordButton({
  disabled = false,
  onTranscribed,
  onStateChange,
}: {
  disabled?: boolean;
  onTranscribed: (text: string) => void;
  onStateChange?: (state: VoiceRecordingState) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const cancelledRef = useRef(false);
  const extRef = useRef("webm");

  useEffect(() => {
    onStateChange?.({ recording, transcribing, elapsedSeconds });
  }, [recording, transcribing, elapsedSeconds, onStateChange]);

  const releaseResources = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    recorderRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore stop errors during unmount
        }
      }
      releaseResources();
    };
  }, [releaseResources]);

  const stopRecording = useCallback(
    (cancel: boolean) => {
      cancelledRef.current = cancel;

      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          releaseResources();
        }
      } else {
        releaseResources();
      }

      setRecording(false);
      setElapsedSeconds(0);
    },
    [releaseResources],
  );

  const startRecording = useCallback(async () => {
    if (disabled || transcribing || recording) return;

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      toast.error("Tu navegador no soporta grabación de audio.");
      return;
    }

    cancelledRef.current = false;
    chunksRef.current = [];

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        toast.error(
          "Permiso de micrófono denegado. Habilítalo en tu navegador para grabar.",
        );
      } else if (name === "NotFoundError") {
        toast.error("No se encontró ningún micrófono disponible.");
      } else {
        toast.error("No se pudo acceder al micrófono.");
      }
      return;
    }

    streamRef.current = stream;
    const { mimeType, ext } = pickAudioMimeType();
    extRef.current = ext;

    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }

    recorderRef.current = recorder;
    startTimeRef.current = Date.now();

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    recorder.onstop = async () => {
      const wasCancelled = cancelledRef.current;
      const recordedChunks = chunksRef.current;
      const finalType = recorder.mimeType || mimeType || "audio/webm";
      releaseResources();

      if (wasCancelled) return;

      const blob = new Blob(recordedChunks, { type: finalType });
      if (blob.size === 0) return;

      setTranscribing(true);
      try {
        const transcript = await transcribeAssistantAudio(
          blob,
          `nota-voz.${extRef.current}`,
        );
        if (!transcript.trim()) {
          toast.info("No se detectó voz en la grabación.");
          return;
        }
        onTranscribed(transcript.trim());
      } catch (error) {
        toast.error(
          getErrorMessage(error, "No se pudo transcribir la nota de voz."),
        );
      } finally {
        setTranscribing(false);
      }
    };

    recorder.start(250);
    setRecording(true);
    setElapsedSeconds(0);

    timerRef.current = window.setInterval(() => {
      const secs = Math.floor((Date.now() - startTimeRef.current) / 1000);
      setElapsedSeconds(secs);
      if (secs >= MAX_RECORDING_SECONDS) {
        stopRecording(false);
      }
    }, 250);
  }, [
    disabled,
    transcribing,
    recording,
    onTranscribed,
    releaseResources,
    stopRecording,
  ]);

  if (recording) {
    return (
      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          type="button"
          size="icon"
          variant="outline"
          onClick={() => stopRecording(true)}
          aria-label="Cancelar grabación"
          title="Descartar grabación"
          className="border-rose-500/40 bg-rose-500/12 text-rose-400 hover:bg-rose-500/20 hover:text-rose-300"
        >
          <Trash2 aria-hidden="true" className="size-4" />
        </Button>
        <Button
          type="button"
          size="icon"
          onClick={() => stopRecording(false)}
          aria-label="Detener y transcribir grabación"
          title="Detener y transcribir"
          className="bg-rose-600 text-white ring-4 ring-rose-500/25 hover:bg-rose-500"
        >
          <Square aria-hidden="true" className="size-3.5 fill-current" />
        </Button>
      </div>
    );
  }

  return (
    <Button
      type="button"
      size="icon"
      variant="outline"
      disabled={disabled || transcribing}
      onClick={() => void startRecording()}
      aria-label={
        transcribing
          ? "Transcribiendo nota de voz"
          : "Grabar nota de voz"
      }
      title="Grabar nota de voz"
      className={cn("shrink-0")}
    >
      {transcribing ? (
        <Spinner />
      ) : (
        <Mic aria-hidden="true" className="size-4" />
      )}
    </Button>
  );
}
