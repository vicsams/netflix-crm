"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  isToolUIPart,
  lastAssistantMessageIsCompleteWithApprovalResponses,
} from "ai";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUp, ChevronLeft, Square } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Spinner } from "@/shared/components/ui/spinner";
import { Textarea } from "@/shared/components/ui/textarea";
import MessageParts from "@/features/assistant/components/MessageParts";
import VoiceRecordButton, {
  MAX_RECORDING_SECONDS,
  type VoiceRecordingState,
} from "@/features/assistant/components/VoiceRecordButton";
import { TOOL_CHANGED_RECORDS } from "@/features/assistant/lib/tool-meta";
import {
  refreshAfterChange,
  type ChangedRecord,
} from "@/shared/lib/refresh";
import type { AssistantUIMessage } from "@/features/assistant/types/assistant";

const STARTER_PROMPTS = [
  "¿Qué suscripciones vencen esta semana?",
  "Cuentas con pantallas libres",
  "¿Cuánto vendí y gané este mes?",
  "Crea un cliente nuevo",
  "Renueva una suscripción por 1 mes",
];

const MAX_MESSAGE_LENGTH = 1000;

function readError(error: Error) {
  try {
    const parsed = JSON.parse(error.message) as { message?: unknown };
    if (typeof parsed.message === "string") return parsed.message;
  } catch {
    // Not JSON: already a readable message
  }
  return error.message || "Ocurrió un error al responder. Intenta de nuevo.";
}

export default function ChatConversation({
  chatId,
  initialMessages,
  onFirstMessage,
}: {
  chatId: string;
  initialMessages: AssistantUIMessage[];
  onFirstMessage?: () => void;
}) {
  const queryClient = useQueryClient();
  const [input, setInput] = useState("");
  const [voiceState, setVoiceState] = useState<VoiceRecordingState>({
    recording: false,
    transcribing: false,
    elapsedSeconds: 0,
    cancelling: false,
  });
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const handleTranscribed = useCallback((transcript: string) => {
    setInput((prev) => {
      const next = prev.trim() ? `${prev.trim()} ${transcript}` : transcript;
      return next.slice(0, MAX_MESSAGE_LENGTH);
    });
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  }, []);

  const formatTimer = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${mins}:${String(rem).padStart(2, "0")}`;
  };

  // Sends either the latest user text message or only the user's approval
  // decisions for a server-persisted assistant message
  const [transport] = useState(
    () =>
      new DefaultChatTransport<AssistantUIMessage>({
        api: "/api/chat",
        prepareSendMessagesRequest: ({ id, messages }) => {
          const last = messages.at(-1);
          if (last?.role === "assistant") {
            const approvals = last.parts.flatMap((part) => {
              if (
                isToolUIPart(part) &&
                part.state === "approval-responded" &&
                part.approval &&
                typeof part.approval.approved === "boolean"
              ) {
                return [
                  {
                    approvalId: part.approval.id,
                    approved: part.approval.approved,
                    ...(part.approval.reason
                      ? { reason: part.approval.reason }
                      : {}),
                  },
                ];
              }
              return [];
            });

            if (approvals.length > 0) {
              return {
                body: {
                  id,
                  approvalContinuation: {
                    messageId: last.id,
                    approvals,
                  },
                },
              };
            }
          }

          return { body: { id, message: last } };
        },
      }),
  );

  const {
    messages,
    sendMessage,
    addToolApprovalResponse,
    status,
    stop,
    error,
    regenerate,
  } = useChat<AssistantUIMessage>({
    id: chatId,
    messages: initialMessages,
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    onFinish: ({ message }) => {
      queryClient.invalidateQueries({ queryKey: ["assistantChats"] });

      // Refresh any dashboard tables/cards affected by completed write tools
      const changed = new Set<ChangedRecord>();
      for (const part of message.parts) {
        if (!isToolUIPart(part) || part.state !== "output-available") continue;
        const toolName = part.type.replace(/^tool-/, "");
        const output = part.output as { ok?: boolean } | null | undefined;
        if (output && output.ok === false) continue;
        const records = TOOL_CHANGED_RECORDS[toolName];
        if (records) {
          for (const record of records) changed.add(record);
        }
      }
      if (changed.size > 0) {
        void refreshAfterChange(queryClient, ...changed);
      }
    },
  });

  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    if (messages.length === 0) onFirstMessage?.();
    sendMessage({ text: trimmed });
    setInput("");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        {messages.length === 0 && (
          <div className="flex flex-1 flex-col justify-end gap-3">
            <p className="text-muted-foreground text-sm">
              Pregúntame sobre tus datos o pídeme ejecutar acciones en el panel
              (crear/editar clientes, servicios, suscripciones, renovaciones y
              finanzas). Siempre te pediré confirmación antes de acciones
              financieras o destructivas.
            </p>
            <div className="flex flex-wrap gap-2">
              {STARTER_PROMPTS.map((prompt) => (
                <Button
                  key={prompt}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-auto rounded-full px-3 py-1.5 text-xs whitespace-normal"
                  onClick={() => send(prompt)}
                >
                  {prompt}
                </Button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message) => (
          <MessageParts
            key={message.id}
            message={message}
            busy={busy}
            onApprovalResponse={addToolApprovalResponse}
          />
        ))}

        {status === "submitted" && (
          <p className="text-muted-foreground flex items-center gap-2 text-xs">
            <Spinner />
            Pensando…
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="border-destructive/30 bg-destructive/5 text-destructive flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
          >
            <span>{readError(error)}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => regenerate()}
            >
              Reintentar
            </Button>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      <form
        className="flex flex-col gap-2 border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        {(voiceState.recording || voiceState.transcribing) && (
          <div
            role="status"
            aria-live="polite"
            className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-xs ${
              voiceState.cancelling
                ? "border-rose-500/40 bg-rose-500/12 text-rose-300"
                : "border-primary/40 bg-primary/12 text-foreground"
            }`}
          >
            {voiceState.transcribing ? (
              <span className="flex items-center gap-2">
                <Spinner />
                Transcribiendo nota de voz…
              </span>
            ) : (
              <>
                <span className="flex items-center gap-2 font-medium tabular-nums">
                  <span className="size-2 animate-pulse rounded-full bg-rose-500" />
                  {formatTimer(voiceState.elapsedSeconds)} /{" "}
                  {formatTimer(MAX_RECORDING_SECONDS)}
                </span>
                <span className="flex items-center gap-1 text-[11px] opacity-90">
                  {voiceState.cancelling ? (
                    "Suelta para cancelar"
                  ) : (
                    <>
                      <ChevronLeft aria-hidden="true" className="size-3.5" />
                      Desliza a la izquierda para cancelar
                    </>
                  )}
                </span>
              </>
            )}
          </div>
        )}

        <div className="flex items-end gap-2">
          <Textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                send(input);
              }
            }}
            placeholder="Pregunta o indica una acción…"
            aria-label="Mensaje para el asistente"
            enterKeyHint="send"
            maxLength={MAX_MESSAGE_LENGTH}
            rows={1}
            className="max-h-32 min-h-10 resize-none"
          />
          {!busy && (
            <VoiceRecordButton
              disabled={busy}
              onTranscribed={handleTranscribed}
              onStateChange={setVoiceState}
            />
          )}
          {busy ? (
            <Button
              type="button"
              size="icon"
              variant="outline"
              onClick={() => stop()}
              aria-label="Detener respuesta"
            >
              <Square className="size-4" />
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon"
              disabled={!input.trim() || voiceState.recording || voiceState.transcribing}
              aria-label="Enviar mensaje"
            >
              <ArrowUp className="size-4" />
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
