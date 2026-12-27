import { useId, useState } from "react";
import ActiveAccountActions from "@/features/streaming-services/components/active-accounts/ActiveAccountActions";
import { Button } from "@/shared/components/ui/button";
import { Separator } from "@/shared/components/ui/separator";
import { copyToClipboard } from "@/shared/lib/clipboard";
import { formatDate } from "@/shared/lib/date";
import { formatMoney } from "@/shared/lib/money";
import { formatPin } from "@/shared/lib/pin";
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
import { ChevronDown, Copy } from "lucide-react";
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
      className="text-muted-foreground hover:text-foreground min-h-6 min-w-6 size-6 shrink-0"
    >
      <Copy aria-hidden="true" className="size-3.5" />
    </Button>
  );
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
    const textToCopy = `Correo electrónico: ${activeAccount.email}
Contraseña: ${activeAccount.password}
Perfil: ${screen.profileName}
PIN: ${formatPin(screen.profilePIN)}`;
    copyToClipboard(textToCopy, "Datos del perfil copiados");
  };

  const serviceColor = activeAccount.service?.backgroundColor ?? null;

  return (
    <Item
      className="bg-muted hover:bg-secondary/90 border-border/60 col-span-1 flex-col items-stretch gap-0 overflow-hidden rounded-lg border border-l-4 p-0 transition-colors"
      style={serviceColor ? { borderLeftColor: serviceColor } : undefined}
    >
      {/* Subtle header: small color indicator dot + service name + actions menu */}
      <div className="border-border/60 flex items-center justify-between gap-2 border-b py-2 pr-2 pl-3.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="size-2.5 shrink-0 rounded-full border border-white/10"
            style={
              serviceColor ? { backgroundColor: serviceColor } : undefined
            }
          />
          <p
            className={`truncate text-sm font-semibold ${
              activeAccount.service ? "text-foreground" : "text-muted-foreground"
            }`}
          >
            {activeAccount.service?.serviceName ?? "Sin servicio"}
          </p>
        </div>
        <ActiveAccountActions activeAccount={activeAccount} />
      </div>

      <ItemContent className="p-3.5">
        <div className="flex w-full flex-col justify-between sm:flex-row">
          <div>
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
                const screenPayload = {
                  ...screen,
                  activeAccountId: activeAccount.id,
                };
                const editButton = (
                  <button
                    type="button"
                    className="focus-visible:outline-ring flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-l-lg py-1.5 pr-2 pl-3 text-left text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2"
                    onClick={() => setSelectedScreen(screenPayload)}
                  >
                    <span className="truncate">{screen.profileName}</span>
                    <Separator orientation="vertical" className="h-4" />
                    <span className="text-muted-foreground shrink-0 text-xs">
                      PIN: {formatPin(screen.profilePIN)}
                    </span>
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
