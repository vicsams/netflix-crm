import { useId, useState } from "react";
import { differenceInCalendarDays } from "date-fns";
import ActiveAccountActions from "@/features/streaming-services/components/active-accounts/ActiveAccountActions";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Separator } from "@/shared/components/ui/separator";
import { copyToClipboard } from "@/shared/lib/clipboard";
import { pickAccessibleAccentColor } from "@/shared/lib/color";
import { formatDate } from "@/shared/lib/date";
import { formatMoney } from "@/shared/lib/money";
import { formatPin } from "@/shared/lib/pin";
import { formatAccessCredentials } from "@/features/subscriptions/lib/credentials";
import {
  Item,
  ItemContent,
  ItemDescription,
} from "@/shared/components/ui/item";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import UpdateScreenDialog from "./UpdateScreenDialog";
import type { ScreenProps } from "@/features/streaming-services/types/screen";
import type { ActiveAccountProps } from "@/features/streaming-services/types/activeAccount";
import { AlertTriangle, ChevronDown, Copy } from "lucide-react";
import useIsMobile from "@/shared/hooks/useIsMobile";

function CopyButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="text-muted-foreground hover:text-foreground size-6 min-h-6 min-w-6 shrink-0"
    >
      <Copy aria-hidden="true" className="size-3.5" />
    </Button>
  );
}

export function getAccountExpirationAlert(expirationDate: Date | string) {
  const days = differenceInCalendarDays(new Date(expirationDate), new Date());
  if (days < 0) {
    return { kind: "expired" as const, label: "Vencida" };
  }
  if (days === 0) {
    return { kind: "soon" as const, label: "Vence hoy" };
  }
  if (days <= 3) {
    return {
      kind: "soon" as const,
      label: `Vence en ${days} ${days === 1 ? "día" : "días"}`,
    };
  }
  return null;
}

export function getAccountScreenStats(activeAccount: ActiveAccountProps) {
  const screens = activeAccount.screens ?? [];
  const total = screens.length;
  const occupied = screens.filter(
    (screen) => (screen.occupants?.length ?? 0) > 0,
  ).length;
  const free = Math.max(0, total - occupied);
  return { total, occupied, free };
}

export default function ActiveAccountCard({
  activeAccount,
}: {
  activeAccount: ActiveAccountProps;
}) {
  const screensId = useId();
  const [showScreens, setShowScreens] = useState(false);
  const [selectedScreen, setSelectedScreen] = useState<ScreenProps | null>(
    null,
  );
  const isMobile = useIsMobile();

  const handleCopyProfile = (screen: ScreenProps) => {
    const textToCopy = formatAccessCredentials({
      email: activeAccount.email,
      password: activeAccount.password,
      profileName: screen.profileName,
      profilePIN: screen.profilePIN,
    });
    copyToClipboard(textToCopy, "Datos del perfil copiados");
  };

  // Matches --muted (#23242d) in globals.css: prefer the service background
  // color when it has acceptable contrast (>= 3:1); otherwise use textColor
  const serviceColor = activeAccount.service
    ? pickAccessibleAccentColor(
        "#23242d",
        activeAccount.service.backgroundColor,
        activeAccount.service.textColor,
      )
    : null;

  const { total: totalScreens, free: freeScreens } =
    getAccountScreenStats(activeAccount);
  const expiryAlert = getAccountExpirationAlert(activeAccount.expirationDate);

  return (
    <Item
      className="bg-muted hover:bg-secondary/90 border-border/60 col-span-1 flex-col items-stretch gap-0 overflow-hidden rounded-lg border border-l-4 p-0 transition-colors"
      style={serviceColor ? { borderLeftColor: serviceColor } : undefined}
    >
      <div className="border-border/60 flex items-center justify-between gap-2 border-b py-2 pr-2 pl-3.5">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <p
            className={`truncate text-sm font-semibold ${
              activeAccount.service
                ? "text-foreground"
                : "text-muted-foreground"
            }`}
          >
            {activeAccount.service?.serviceName ?? "Sin servicio"}
          </p>
          {totalScreens > 0 && (
            <Badge
              variant="outline"
              className={
                freeScreens > 0
                  ? "border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0 text-[11px] font-medium text-emerald-400"
                  : "border-border bg-background/40 text-muted-foreground px-1.5 py-0 text-[11px] font-medium"
              }
            >
              {freeScreens}/{totalScreens}{" "}
              {freeScreens === 1 ? "libre" : "libres"}
            </Badge>
          )}
          {expiryAlert && (
            <Badge
              variant="outline"
              className={
                expiryAlert.kind === "expired"
                  ? "border-destructive/50 bg-destructive/15 text-destructive gap-1 px-1.5 py-0 text-[11px] font-medium"
                  : "gap-1 border-amber-500/50 bg-amber-500/15 px-1.5 py-0 text-[11px] font-medium text-amber-400"
              }
            >
              <AlertTriangle aria-hidden="true" className="size-3" />
              {expiryAlert.label}
            </Badge>
          )}
        </div>
        <ActiveAccountActions activeAccount={activeAccount} />
      </div>

      <ItemContent className="p-3.5">
        <div className="flex w-full flex-col justify-between sm:flex-row">
          <div className="min-w-0">
            <ItemDescription className="text-foreground flex items-center gap-1">
              <span className="font-semibold">Correo:</span>
              <span className="truncate">{activeAccount.email}</span>
              <CopyButton
                label="Copiar correo"
                onClick={() =>
                  copyToClipboard(activeAccount.email, "Correo copiado")
                }
              />
            </ItemDescription>
            <ItemDescription className="text-foreground flex items-center gap-1">
              <span className="font-semibold">Contraseña:</span>
              <span className="truncate">{activeAccount.password}</span>
              <CopyButton
                label="Copiar contraseña"
                onClick={() =>
                  copyToClipboard(activeAccount.password, "Contraseña copiada")
                }
              />
            </ItemDescription>
            <ItemDescription className="text-foreground">
              <span className="font-semibold">Expiración:</span>{" "}
              {formatDate(new Date(activeAccount.expirationDate).toISOString())}
            </ItemDescription>
            {typeof activeAccount.costAmount === "number" &&
              activeAccount.costAmount > 0 && (
                <ItemDescription className="text-foreground">
                  <span className="font-semibold">Costo:</span>{" "}
                  {formatMoney(activeAccount.costAmount / 100)}{" "}
                  {activeAccount.costCurrency === "BS" ? "Bs" : "USDT"}
                </ItemDescription>
              )}
          </div>
        </div>

        {activeAccount.screens && activeAccount.screens.length > 0 && (
          <div className="text-sm">
            <Button
              type="button"
              variant="link"
              size="sm"
              aria-expanded={showScreens}
              aria-controls={screensId}
              className="text-muted-foreground hover:text-lumina-crimson-light flex h-8 cursor-pointer items-center gap-1 px-0!"
              onClick={() => setShowScreens(!showScreens)}
            >
              <span>
                {showScreens ? "Ocultar" : "Mostrar"} pantallas (
                {activeAccount.screens.length}/5)
              </span>
              <ChevronDown
                aria-hidden="true"
                className={`h-4 w-4 transition-transform duration-300 motion-reduce:transition-none ${showScreens ? "rotate-180" : ""}`}
              />
            </Button>

            <div
              id={screensId}
              inert={!showScreens}
              className={`grid w-full grid-cols-1 gap-2 overflow-hidden transition-[height,opacity,margin] duration-300 ease-out motion-reduce:transition-none ${
                showScreens ? "mt-2 h-auto opacity-100" : "mt-0 h-0 opacity-0"
              }`}
            >
              {activeAccount.screens.map((screen) => {
                const screenPayload: ScreenProps = {
                  ...screen,
                  activeAccountId: activeAccount.id,
                };
                const occupants = screen.occupants ?? [];
                const occupantLabel =
                  occupants.length > 0
                    ? occupants.map((o) => o.clientName).join(", ")
                    : null;

                const editButton = (
                  <button
                    type="button"
                    className="focus-visible:outline-ring flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-l-lg py-1.5 pr-2 pl-3 text-left text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2"
                    onClick={() => setSelectedScreen(screenPayload)}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate">{screen.profileName}</span>
                        <Separator orientation="vertical" className="h-3.5" />
                        <span className="text-muted-foreground shrink-0 text-xs">
                          PIN: {formatPin(screen.profilePIN)}
                        </span>
                      </div>
                      <p
                        className={`truncate text-[11px] font-normal ${
                          occupantLabel
                            ? "text-muted-foreground"
                            : "text-emerald-400"
                        }`}
                      >
                        {occupantLabel ? `En uso: ${occupantLabel}` : "Libre"}
                      </p>
                    </div>
                  </button>
                );

                return (
                  <div
                    key={screen.id}
                    className="group text-foreground bg-background/40 border-border/70 flex items-center justify-between gap-1 rounded-lg border transition-colors"
                  >
                    {isMobile ? (
                      editButton
                    ) : (
                      <Tooltip>
                        <TooltipTrigger asChild>{editButton}</TooltipTrigger>
                        <TooltipContent>
                          <p>Actualizar &quot;{screen.profileName}&quot;</p>
                        </TooltipContent>
                      </Tooltip>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Copiar datos del perfil ${screen.profileName}`}
                      className="hover:bg-accent! h-7 min-h-7 w-7 min-w-7 shrink-0 rounded-md"
                      onClick={() => handleCopyProfile(screenPayload)}
                    >
                      <Copy aria-hidden="true" className="h-4 w-4" />
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {(!activeAccount.screens || activeAccount.screens.length === 0) && (
          <div className="text-muted-foreground mt-2 text-sm">
            Sin pantallas registradas
          </div>
        )}
      </ItemContent>

      {selectedScreen && (
        <UpdateScreenDialog
          screen={selectedScreen}
          open={!!selectedScreen}
          onOpenChange={(isOpen) => !isOpen && setSelectedScreen(null)}
        />
      )}
    </Item>
  );
}
