"use client";

import { useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Settings2, Send } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Label } from "@/shared/components/ui/label";
import { Textarea } from "@/shared/components/ui/textarea";
import { Input } from "@/shared/components/ui/input";
import { Button } from "@/shared/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { formatWhatsAppNumber, toWhatsAppNumber } from "@/shared/lib/phone";
import { getDerivedStatus } from "@/features/subscriptions/lib/status";
import { updateClientStatus } from "@/features/subscriptions/services/subscriptions";
import { refreshAfterChange } from "@/shared/lib/refresh";
import { getErrorMessage } from "@/shared/lib/errors";
import { useUserPreferences } from "@/features/account/hooks/useUserPreferences";
import {
  renderWhatsAppTemplate,
  WHATSAPP_TEMPLATE_META,
} from "@/features/account/lib/whatsapp-templates";
import WhatsAppTemplatesDialog from "@/features/account/components/WhatsAppTemplatesDialog";
import type { WhatsAppTemplateKey } from "@/shared/lib/schemas";
import type {
  ClientStatus,
  ClientStatusMessageDialogProps,
} from "@/features/subscriptions/types/clientStatus";

function getDefaultTemplateKey(clientStatus: ClientStatus): WhatsAppTemplateKey {
  const derived = getDerivedStatus(clientStatus);
  if (derived === "EXPIRED") return "EXPIRED";
  if (derived === "NEAR_EXPIRATION") return "NEAR_EXPIRATION";
  return "ACTIVE";
}

export default function ClientStatusMessageDialog({
  open,
  onOpenChange,
  clientStatus,
}: ClientStatusMessageDialogProps) {
  const idPrefix = useId();
  const queryClient = useQueryClient();
  const { preferences } = useUserPreferences();

  const phoneNumber =
    clientStatus.client?.phoneNumber ?? clientStatus.phoneNumber ?? "";
  const whatsAppNumber = toWhatsAppNumber(phoneNumber);
  const derivedStatus = getDerivedStatus(clientStatus);
  const isDueOrExpired =
    derivedStatus === "NEAR_EXPIRATION" || derivedStatus === "EXPIRED";

  const [templateKey, setTemplateKey] = useState<WhatsAppTemplateKey>(() =>
    getDefaultTemplateKey(clientStatus),
  );
  const [message, setMessage] = useState("");
  const [markReminded, setMarkReminded] = useState(isDueOrExpired);
  const [showTemplatesEditor, setShowTemplatesEditor] = useState(false);

  // The parent opens the dialog by setting `open`, which doesn't call
  // onOpenChange, so start a fresh message whenever it opens
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      const nextKey = getDefaultTemplateKey(clientStatus);
      setTemplateKey(nextKey);
      setMessage(
        renderWhatsAppTemplate(
          preferences.whatsappTemplates[nextKey],
          clientStatus,
        ),
      );
      setMarkReminded(isDueOrExpired);
    }
  }

  const reminderMutation = useMutation({
    mutationFn: () =>
      updateClientStatus(clientStatus.id, {
        reminderSentAt: new Date().toISOString(),
      }),
    onSuccess: () => {
      refreshAfterChange(queryClient, "subscription");
    },
    onError: (err) => {
      toast.error(
        getErrorMessage(err, "No se pudo guardar la marca de recordatorio"),
      );
    },
  });

  const handleSelectTemplate = (key: WhatsAppTemplateKey) => {
    setTemplateKey(key);
    setMessage(
      renderWhatsAppTemplate(preferences.whatsappTemplates[key], clientStatus),
    );
    setMarkReminded(key === "NEAR_EXPIRATION" || key === "EXPIRED");
  };

  const handleSendMessage = () => {
    if (!whatsAppNumber) return;

    const chatUrl = `https://wa.me/${whatsAppNumber}?text=${encodeURIComponent(message.trim())}`;
    window.open(chatUrl, "_blank", "noopener,noreferrer");

    if (markReminded) {
      reminderMutation.mutate();
    }
    onOpenChange(false);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Enviar mensaje</DialogTitle>
            <DialogDescription>
              Elige una plantilla o edita el texto para abrir el chat del
              cliente en WhatsApp.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor={`${idPrefix}-whatsapp-phone`}>
                Número de teléfono
              </Label>
              <Input
                id={`${idPrefix}-whatsapp-phone`}
                value={phoneNumber}
                disabled
              />
              {whatsAppNumber ? (
                <p className="text-muted-foreground mt-1 text-xs">
                  Se abrirá el chat con {formatWhatsAppNumber(whatsAppNumber)}
                </p>
              ) : (
                <p className="text-destructive mt-1 text-sm">
                  {phoneNumber.trim()
                    ? "El número no es válido para WhatsApp. Edita el cliente e incluye el código de país (ej: +58 414 1234567)."
                    : "El cliente no tiene número de teléfono registrado."}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor={`${idPrefix}-template-select`}>Plantilla</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowTemplatesEditor(true)}
                  className="text-muted-foreground h-7 gap-1 px-2 text-xs"
                >
                  <Settings2 aria-hidden="true" className="size-3.5" />
                  Editar plantillas
                </Button>
              </div>
              <Select
                value={templateKey}
                onValueChange={(value) =>
                  handleSelectTemplate(value as WhatsAppTemplateKey)
                }
              >
                <SelectTrigger
                  id={`${idPrefix}-template-select`}
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {WHATSAPP_TEMPLATE_META.map((meta) => (
                    <SelectItem key={meta.key} value={meta.key}>
                      {meta.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor={`${idPrefix}-whatsapp-message`}>Mensaje</Label>
              <Textarea
                id={`${idPrefix}-whatsapp-message`}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Escribe el mensaje a enviar"
                rows={6}
              />
            </div>

            <label
              htmlFor={`${idPrefix}-mark-reminded`}
              className="flex cursor-pointer items-center gap-2 text-sm select-none"
            >
              <input
                id={`${idPrefix}-mark-reminded`}
                type="checkbox"
                checked={markReminded}
                onChange={(e) => setMarkReminded(e.target.checked)}
                className="accent-primary size-4 rounded"
              />
              <span>Marcar suscripción como &quot;Recordatorio enviado&quot;</span>
            </label>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => onOpenChange(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={handleSendMessage}
                disabled={!whatsAppNumber}
                className="bg-green-700 text-white hover:bg-green-800"
              >
                <span>Enviar Mensaje</span>
                <Send aria-hidden="true" size={16} />
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <WhatsAppTemplatesDialog
        open={showTemplatesEditor}
        onOpenChange={(nextOpen) => {
          setShowTemplatesEditor(nextOpen);
          if (!nextOpen) {
            const latest = queryClient.getQueryData<{
              whatsappTemplates?: Record<WhatsAppTemplateKey, string>;
            }>(["userPreferences"]);
            const updatedTemplate = latest?.whatsappTemplates?.[templateKey];
            if (updatedTemplate) {
              setMessage(
                renderWhatsAppTemplate(updatedTemplate, clientStatus),
              );
            }
          }
        }}
      />
    </>
  );
}
