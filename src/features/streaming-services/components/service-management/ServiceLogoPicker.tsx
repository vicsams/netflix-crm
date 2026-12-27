"use client";

import { useRef, useState } from "react";
import { Upload, X } from "lucide-react";
import { toast } from "sonner";
import {
  PREDEFINED_SERVICES,
  type PredefinedService,
} from "@/features/streaming-services/lib/predefined-services";
import { uploadServiceLogo } from "@/features/streaming-services/services/service-management/services";
import ServiceLogo from "@/features/streaming-services/components/ServiceLogo";
import { Button } from "@/shared/components/ui/button";
import { Label } from "@/shared/components/ui/label";
import { Spinner } from "@/shared/components/ui/spinner";
import { getErrorMessage } from "@/shared/lib/errors";
import { cn } from "@/shared/lib/utils";

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const ACCEPTED_TYPES = "image/png,image/jpeg,image/webp,image/svg+xml";

type ServiceLogoPickerProps = {
  serviceName: string;
  imageUrl?: string | null;
  onChangeLogo: (url: string | null) => void;
  onSelectPredefined?: (preset: PredefinedService) => void;
};

export default function ServiceLogoPicker({
  serviceName,
  imageUrl,
  onChangeLogo,
  onSelectPredefined,
}: ServiceLogoPickerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > MAX_FILE_BYTES) {
      toast.error("La imagen no puede superar los 2 MB.");
      return;
    }

    setUploading(true);
    try {
      const url = await uploadServiceLogo(file);
      onChangeLogo(url);
      toast.success("Logo subido");
    } catch (error) {
      toast.error(getErrorMessage(error, "No se pudo subir el logo"));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label>Servicios predefinidos</Label>
        <div className="grid grid-cols-5 gap-1.5 max-sm:grid-cols-2">
          {PREDEFINED_SERVICES.map((preset) => {
            const selected = imageUrl === preset.logoUrl;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  onChangeLogo(preset.logoUrl);
                  onSelectPredefined?.(preset);
                }}
                className={cn(
                  "bg-muted/70 hover:bg-muted border-border/60 focus-visible:outline-ring flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border px-1.5 py-2 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                  selected && "border-primary bg-primary/10 ring-primary/50 ring-1",
                )}
              >
                <ServiceLogo
                  serviceName={preset.name}
                  imageUrl={preset.logoUrl}
                  size="sm"
                />
                <span className="w-full truncate text-[11px] font-medium">
                  {preset.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="bg-muted/50 border-border/60 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <ServiceLogo
            serviceName={serviceName || "Servicio"}
            imageUrl={imageUrl}
            size="md"
          />
          <div className="min-w-0">
            <p className="truncate text-xs font-medium">
              {imageUrl ? "Logo seleccionado" : "Sin logo seleccionado"}
            </p>
            <p className="text-muted-foreground text-[11px]">
              PNG, JPG, WebP o SVG (máx. 2 MB)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_TYPES}
            onChange={handleFileChange}
            className="hidden"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="h-8 gap-1.5 text-xs"
          >
            {uploading ? (
              <>
                <Spinner />
                Subiendo…
              </>
            ) : (
              <>
                <Upload aria-hidden="true" className="size-3.5" />
                Subir logo
              </>
            )}
          </Button>
          {imageUrl && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Quitar logo"
              title="Quitar logo"
              disabled={uploading}
              onClick={() => onChangeLogo(null)}
              className="size-8"
            >
              <X aria-hidden="true" className="size-4" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
