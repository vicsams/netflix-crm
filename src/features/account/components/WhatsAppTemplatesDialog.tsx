"use client";

import { useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import {
  DEFAULT_WHATSAPP_TEMPLATES,
  renderTemplateSample,
  WHATSAPP_TEMPLATE_META,
  WHATSAPP_TEMPLATE_VARIABLES,
} from "@/features/account/lib/whatsapp-templates";
import { updateUserPreferences } from "@/features/account/services/preferences";
import { useUserPreferences } from "@/features/account/hooks/useUserPreferences";
import type {
  WhatsAppTemplateKey,
  WhatsAppTemplatesMap,
} from "@/shared/lib/schemas";
import { refreshAfterChange } from "@/shared/lib/refresh";
import { getErrorMessage } from "@/shared/lib/errors";
import { Button } from "@/shared/components/ui/button";
import { Label } from "@/shared/components/ui/label";
import { Textarea } from "@/shared/components/ui/textarea";
import { Spinner } from "@/shared/components/ui/spinner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";

type WhatsAppTemplatesDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export default function WhatsAppTemplatesDialog({
  open,
  onOpenChange,
}: WhatsAppTemplatesDialogProps) {
  const idPrefix = useId();
  const queryClient = useQueryClient();
  const { preferences } = useUserPreferences();

  const [activeKey, setActiveKey] = useState<WhatsAppTemplateKey>("WELCOME");
  const [drafts, setDrafts] = useState<WhatsAppTemplatesMap>(
    preferences.whatsappTemplates,
  );
  const [prevOpen, setPrevOpen] = useState(open);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setDrafts(preferences.whatsappTemplates);
    }
  }

  const mutation = useMutation({
    mutationFn: (templates: WhatsAppTemplatesMap) =>
      updateUserPreferences({ whatsappTemplates: templates }),
    onSuccess: () => {
      toast.success("Plantillas de WhatsApp guardadas");
      refreshAfterChange(queryClient, "preferences");
      onOpenChange(false);
    },
    onError: (err) => {
      toast.error(
        getErrorMessage(err, "No se pudieron guardar las plantillas"),
      );
    },
  });

  const activeMeta =
    WHATSAPP_TEMPLATE_META.find((m) => m.key === activeKey) ??
    WHATSAPP_TEMPLATE_META[0];
  const currentText = drafts[activeKey];

  const handleInsertVariable = (token: string) => {
    setDrafts((prev) => ({
      ...prev,
      [activeKey]: prev[activeKey]
        ? `${prev[activeKey]}${prev[activeKey].endsWith(" ") || prev[activeKey].endsWith("\n") ? "" : " "}${token}`
        : token,
    }));
  };

  const handleResetActive = () => {
    setDrafts((prev) => ({
      ...prev,
      [activeKey]: DEFAULT_WHATSAPP_TEMPLATES[activeKey],
    }));
  };

  const handleSave = () => {
    const hasEmpty = Object.values(drafts).some((text) => !text.trim());
    if (hasEmpty) {
      toast.error("Ninguna plantilla puede quedar vacía");
      return;
    }
    mutation.mutate(drafts);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Plantillas de WhatsApp</DialogTitle>
          <DialogDescription>
            Personaliza tus mensajes base. Puedes insertar variables que se
            rellenan automáticamente con los datos de cada suscripción.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div
            role="group"
            aria-label="Seleccionar plantilla"
            className="flex flex-wrap gap-1.5"
          >
            {WHATSAPP_TEMPLATE_META.map((meta) => {
              const selected = activeKey === meta.key;
              return (
                <Button
                  key={meta.key}
                  type="button"
                  size="sm"
                  variant={selected ? "default" : "outline"}
                  aria-pressed={selected}
                  onClick={() => setActiveKey(meta.key)}
                  className="h-8 rounded-full px-3 text-xs"
                >
                  {meta.label}
                </Button>
              );
            })}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor={`${idPrefix}-template-editor`}>
                {activeMeta.label}
              </Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleResetActive}
                className="text-muted-foreground h-7 gap-1 px-2 text-xs"
              >
                <RotateCcw aria-hidden="true" className="size-3.5" />
                Restaurar defecto
              </Button>
            </div>
            <p className="text-muted-foreground text-xs">
              {activeMeta.description}
            </p>
            <Textarea
              id={`${idPrefix}-template-editor`}
              rows={6}
              value={currentText}
              onChange={(e) =>
                setDrafts((prev) => ({
                  ...prev,
                  [activeKey]: e.target.value,
                }))
              }
            />
          </div>

          <div className="space-y-1.5">
            <span className="text-muted-foreground block text-xs font-medium">
              Variables disponibles (clic para insertar):
            </span>
            <div className="flex flex-wrap gap-1.5">
              {WHATSAPP_TEMPLATE_VARIABLES.map((v) => (
                <button
                  key={v.token}
                  type="button"
                  onClick={() => handleInsertVariable(v.token)}
                  className="bg-muted hover:bg-accent border-border/60 focus-visible:outline-ring cursor-pointer rounded-md border px-2 py-1 font-mono text-xs transition-colors focus-visible:outline-2"
                >
                  {v.token}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-muted/60 border-border/60 space-y-1 rounded-lg border p-3">
            <span className="text-muted-foreground block text-[11px] font-semibold tracking-wide uppercase">
              Vista previa de ejemplo
            </span>
            <p className="text-foreground whitespace-pre-wrap text-xs leading-relaxed">
              {renderTemplateSample(currentText)}
            </p>
          </div>
        </div>

        <DialogFooter className="flex-row justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={mutation.isPending}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={handleSave}
            disabled={mutation.isPending}
          >
            {mutation.isPending ? (
              <>
                <Spinner />
                Guardando
              </>
            ) : (
              "Guardar plantillas"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
