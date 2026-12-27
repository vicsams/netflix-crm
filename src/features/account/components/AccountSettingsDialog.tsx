"use client";

import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bell, KeyRound, Mail, MessageSquareText, User } from "lucide-react";
import { toast } from "sonner";
import { authClient } from "@/shared/lib/auth-client";
import {
  changePasswordSchema,
  updateProfileSchema,
  type ChangePasswordValues,
  type UpdateProfileValues,
} from "@/shared/lib/schemas";
import { getErrorMessage } from "@/shared/lib/errors";
import { refreshAfterChange } from "@/shared/lib/refresh";
import { useUserPreferences } from "@/features/account/hooks/useUserPreferences";
import {
  triggerDigestPreview,
  updateUserPreferences,
} from "@/features/account/services/preferences";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { PasswordInput } from "@/shared/components/ui/password-input";
import { Label } from "@/shared/components/ui/label";
import { Spinner } from "@/shared/components/ui/spinner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shared/components/ui/tabs";

type AccountSettingsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenTemplates: () => void;
};

export default function AccountSettingsDialog({
  open,
  onOpenChange,
  onOpenTemplates,
}: AccountSettingsDialogProps) {
  const idPrefix = useId();
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  const { preferences } = useUserPreferences();

  const [profileSaving, setProfileSaving] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);

  const profileForm = useForm<UpdateProfileValues>({
    resolver: zodResolver(updateProfileSchema),
    values: {
      name: session?.user?.name ?? "",
    },
  });

  const passwordForm = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
      revokeOtherSessions: false,
    },
  });

  const digestToggleMutation = useMutation({
    mutationFn: (enabled: boolean) =>
      updateUserPreferences({ dailyDigestEnabled: enabled }),
    onSuccess: (updated) => {
      toast.success(
        updated.dailyDigestEnabled
          ? "Resumen diario por correo activado"
          : "Resumen diario por correo desactivado",
      );
      refreshAfterChange(queryClient, "preferences");
    },
    onError: (err) => {
      toast.error(
        getErrorMessage(err, "No se pudo actualizar la preferencia"),
      );
    },
  });

  const previewDigestMutation = useMutation({
    mutationFn: triggerDigestPreview,
    onSuccess: (res) => {
      toast.success(res.message);
    },
    onError: (err) => {
      toast.error(
        getErrorMessage(err, "No se pudo enviar el correo de prueba"),
      );
    },
  });

  const handleProfileSubmit = async (values: UpdateProfileValues) => {
    setProfileSaving(true);
    try {
      const { error } = await authClient.updateUser({
        name: values.name.trim(),
      });
      if (error) {
        toast.error(error.message ?? "No se pudo actualizar el nombre");
        return;
      }
      toast.success("Perfil actualizado");
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo actualizar el perfil"));
    } finally {
      setProfileSaving(false);
    }
  };

  const handlePasswordSubmit = async (values: ChangePasswordValues) => {
    setPasswordSaving(true);
    try {
      const { error } = await authClient.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
        revokeOtherSessions: values.revokeOtherSessions,
      });
      if (error) {
        toast.error(error.message ?? "No se pudo cambiar la contraseña");
        return;
      }
      toast.success("Contraseña actualizada");
      passwordForm.reset();
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo cambiar la contraseña"));
    } finally {
      setPasswordSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Configuración de cuenta</DialogTitle>
          <DialogDescription>
            Administra tu perfil, seguridad y notificaciones automáticas.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="profile" className="w-full gap-4">
          <TabsList className="w-full">
            <TabsTrigger value="profile" className="text-xs sm:text-sm">
              <User aria-hidden="true" />
              <span>Perfil</span>
            </TabsTrigger>
            <TabsTrigger value="security" className="text-xs sm:text-sm">
              <KeyRound aria-hidden="true" />
              <span>Seguridad</span>
            </TabsTrigger>
            <TabsTrigger value="notifications" className="text-xs sm:text-sm">
              <Bell aria-hidden="true" />
              <span>Avisos</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="profile">
            <form
              onSubmit={profileForm.handleSubmit(handleProfileSubmit)}
              className="space-y-4"
            >
              <div>
                <Label htmlFor={`${idPrefix}-account-name`}>Nombre</Label>
                <Input
                  id={`${idPrefix}-account-name`}
                  aria-invalid={!!profileForm.formState.errors.name}
                  {...profileForm.register("name")}
                />
                {profileForm.formState.errors.name && (
                  <p className="text-destructive mt-1 text-xs">
                    {profileForm.formState.errors.name.message}
                  </p>
                )}
              </div>

              <div>
                <Label htmlFor={`${idPrefix}-account-email`}>Correo</Label>
                <Input
                  id={`${idPrefix}-account-email`}
                  value={session?.user?.email ?? ""}
                  disabled
                  readOnly
                />
              </div>

              <div className="flex justify-end">
                <Button type="submit" disabled={profileSaving}>
                  {profileSaving ? (
                    <>
                      <Spinner />
                      Guardando
                    </>
                  ) : (
                    "Guardar nombre"
                  )}
                </Button>
              </div>
            </form>
          </TabsContent>

          <TabsContent value="security">
            <form
              onSubmit={passwordForm.handleSubmit(handlePasswordSubmit)}
              className="space-y-4"
            >
              <div>
                <Label htmlFor={`${idPrefix}-current-password`}>
                  Contraseña actual
                </Label>
                <PasswordInput
                  id={`${idPrefix}-current-password`}
                  autoComplete="current-password"
                  aria-invalid={!!passwordForm.formState.errors.currentPassword}
                  {...passwordForm.register("currentPassword")}
                />
                {passwordForm.formState.errors.currentPassword && (
                  <p className="text-destructive mt-1 text-xs">
                    {passwordForm.formState.errors.currentPassword.message}
                  </p>
                )}
              </div>

              <div>
                <Label htmlFor={`${idPrefix}-new-password`}>
                  Nueva contraseña
                </Label>
                <PasswordInput
                  id={`${idPrefix}-new-password`}
                  autoComplete="new-password"
                  aria-invalid={!!passwordForm.formState.errors.newPassword}
                  {...passwordForm.register("newPassword")}
                />
                {passwordForm.formState.errors.newPassword && (
                  <p className="text-destructive mt-1 text-xs">
                    {passwordForm.formState.errors.newPassword.message}
                  </p>
                )}
              </div>

              <div>
                <Label htmlFor={`${idPrefix}-confirm-password`}>
                  Confirmar nueva contraseña
                </Label>
                <PasswordInput
                  id={`${idPrefix}-confirm-password`}
                  autoComplete="new-password"
                  aria-invalid={!!passwordForm.formState.errors.confirmPassword}
                  {...passwordForm.register("confirmPassword")}
                />
                {passwordForm.formState.errors.confirmPassword && (
                  <p className="text-destructive mt-1 text-xs">
                    {passwordForm.formState.errors.confirmPassword.message}
                  </p>
                )}
              </div>

              <label
                htmlFor={`${idPrefix}-revoke-sessions`}
                className="flex cursor-pointer items-center gap-2 text-sm select-none"
              >
                <input
                  id={`${idPrefix}-revoke-sessions`}
                  type="checkbox"
                  className="accent-primary size-4 rounded"
                  {...passwordForm.register("revokeOtherSessions")}
                />
                <span>Cerrar sesión en otros dispositivos</span>
              </label>

              <div className="flex justify-end">
                <Button type="submit" disabled={passwordSaving}>
                  {passwordSaving ? (
                    <>
                      <Spinner />
                      Actualizando
                    </>
                  ) : (
                    "Cambiar contraseña"
                  )}
                </Button>
              </div>
            </form>
          </TabsContent>

          <TabsContent value="notifications" className="space-y-4">
            <div className="bg-muted/70 border-border/60 space-y-3 rounded-lg border p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-semibold">
                    Resumen diario por correo (8:00 a. m. VET)
                  </p>
                  <p className="text-muted-foreground text-xs">
                    Recibe cada mañana en{" "}
                    <span className="text-foreground font-medium">
                      {session?.user?.email}
                    </span>{" "}
                    la lista de cuentas matrices y suscripciones próximas a
                    vencer (próximos 3 días) o recién vencidas. Solo se envía si
                    hay novedades.
                  </p>
                </div>
                <input
                  id={`${idPrefix}-daily-digest-toggle`}
                  type="checkbox"
                  aria-label="Activar resumen diario por correo"
                  checked={preferences.dailyDigestEnabled}
                  disabled={digestToggleMutation.isPending}
                  onChange={(e) =>
                    digestToggleMutation.mutate(e.target.checked)
                  }
                  className="accent-primary mt-1 size-4 shrink-0 cursor-pointer rounded"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-muted-foreground text-xs">
                  {preferences.lastDigestSentDate
                    ? `Último envío automático: ${preferences.lastDigestSentDate}`
                    : "Aún no se ha enviado un resumen automático"}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={previewDigestMutation.isPending}
                  onClick={() => previewDigestMutation.mutate()}
                >
                  {previewDigestMutation.isPending ? (
                    <>
                      <Spinner />
                      Enviando...
                    </>
                  ) : (
                    <>
                      <Mail aria-hidden="true" className="size-3.5" />
                      Enviar resumen de prueba
                    </>
                  )}
                </Button>
              </div>
            </div>

            <div className="bg-muted/70 border-border/60 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold">Plantillas de WhatsApp</p>
                <p className="text-muted-foreground text-xs">
                  Personaliza tus mensajes de bienvenida, cobro y renovación.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  onOpenChange(false);
                  onOpenTemplates();
                }}
              >
                <MessageSquareText aria-hidden="true" className="size-3.5" />
                Editar plantillas
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
