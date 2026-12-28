"use client";

import { isToolUIPart } from "ai";
import { Check, ShieldAlert, X } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Spinner } from "@/shared/components/ui/spinner";
import {
  TOOL_APPROVAL_TITLES,
  TOOL_LABELS,
} from "@/features/assistant/lib/tool-meta";
import { ToolResult } from "@/features/assistant/components/ToolResults";
import type {
  AssistantToolName,
  AssistantUIMessage,
} from "@/features/assistant/types/assistant";

export type ApprovalResponseHandler = (response: {
  id: string;
  approved: boolean;
  reason?: string;
}) => void;

const READ_ONLY_TOOLS = new Set<string>([
  "buscarSuscripciones",
  "listarClientes",
  "listarCuentas",
  "listarServicios",
  "resumenGanancias",
  "listarCostos",
  "listarVentas",
]);

export default function MessageParts({
  message,
  busy = false,
  onApprovalResponse,
}: {
  message: AssistantUIMessage;
  busy?: boolean;
  onApprovalResponse?: ApprovalResponseHandler;
}) {
  if (message.role === "user") {
    return (
      <div className="bg-muted ml-auto w-fit max-w-[85%] rounded-xl rounded-br-sm px-3 py-2 text-sm whitespace-pre-wrap">
        {message.parts.map((part) => (part.type === "text" ? part.text : ""))}
      </div>
    );
  }

  // When the assistant performed (or requested approval for) an action in this
  // message, hide intermediate read-only lookup tables so only confirmation
  // cards and action receipts (e.g. "Suscripción creada") are shown
  const hasActionTool = message.parts.some((part) => {
    if (!isToolUIPart(part)) return false;
    const toolName = part.type.replace(/^tool-/, "");
    return !READ_ONLY_TOOLS.has(toolName);
  });

  return (
    <div className="flex w-full flex-col gap-2">
      {message.parts.map((part, index) => {
        if (part.type === "text") {
          return (
            <p key={index} className="text-sm whitespace-pre-wrap">
              {part.text}
            </p>
          );
        }

        if (!isToolUIPart(part)) return null;

        const name = part.type.replace(/^tool-/, "") as AssistantToolName;
        if (hasActionTool && READ_ONLY_TOOLS.has(name)) {
          return null;
        }
        switch (part.state) {
          case "approval-requested": {
            const approval = part.approval;
            if (approval.isAutomatic) {
              return (
                <p
                  key={index}
                  className="text-muted-foreground flex items-center gap-2 text-xs"
                >
                  <Spinner />
                  {TOOL_LABELS[name] ?? "Validando acción…"}
                </p>
              );
            }

            return (
              <div
                key={index}
                className="border-amber-500/40 bg-amber-500/10 space-y-2.5 rounded-lg border p-3 text-sm"
              >
                <div className="flex items-start gap-2">
                  <ShieldAlert
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-amber-400"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-foreground text-xs font-semibold">
                      {TOOL_APPROVAL_TITLES[name] ?? "Confirmar acción"}
                    </p>
                    {approval.requestReason && (
                      <p className="text-foreground/90 text-xs whitespace-pre-wrap leading-relaxed">
                        {approval.requestReason}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy || !onApprovalResponse}
                    onClick={() =>
                      onApprovalResponse?.({
                        id: approval.id,
                        approved: false,
                        reason: "Cancelado por el usuario",
                      })
                    }
                    className="h-8 gap-1 text-xs"
                  >
                    <X aria-hidden="true" className="size-3.5" />
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || !onApprovalResponse}
                    onClick={() =>
                      onApprovalResponse?.({
                        id: approval.id,
                        approved: true,
                      })
                    }
                    className="h-8 gap-1 text-xs"
                  >
                    <Check aria-hidden="true" className="size-3.5" />
                    Confirmar
                  </Button>
                </div>
              </div>
            );
          }

          case "approval-responded":
            return (
              <p
                key={index}
                className="text-muted-foreground flex items-center gap-2 text-xs"
              >
                <Spinner />
                {part.approval.approved
                  ? (TOOL_LABELS[name] ?? "Ejecutando acción…")
                  : "Cancelando acción…"}
              </p>
            );

          case "output-denied":
            return (
              <div
                key={index}
                className="bg-muted/70 border-border/60 text-muted-foreground rounded-lg border px-3 py-2 text-xs"
              >
                <span className="font-medium text-foreground">
                  Acción no ejecutada
                </span>
                {part.approval?.reason ? `: ${part.approval.reason}` : "."}
              </div>
            );

          case "output-available":
            return <ToolResult key={index} name={name} output={part.output} />;

          case "output-error":
            return (
              <p key={index} className="text-destructive text-xs">
                No se pudo completar la operación: {part.errorText}
              </p>
            );

          default:
            return (
              <p
                key={index}
                className="text-muted-foreground flex items-center gap-2 text-xs"
              >
                <Spinner />
                {TOOL_LABELS[name] ?? "Procesando…"}
              </p>
            );
        }
      })}
    </div>
  );
}
