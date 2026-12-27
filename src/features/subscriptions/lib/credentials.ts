import { formatPin } from "@/shared/lib/pin";

type AccessCredentialsInput = {
  email?: string | null;
  password?: string | null;
  profileName?: string | null;
  profilePIN?: number | null;
};

export function formatAccessCredentials({
  email,
  password,
  profileName,
  profilePIN,
}: AccessCredentialsInput) {
  const lines = [
    `Correo electrónico: ${email?.trim() || "-"}`,
    `Contraseña: ${password?.trim() || "-"}`,
    `Perfil: ${profileName?.trim() || "-"}`,
    `PIN: ${formatPin(profilePIN)}`,
  ];
  return lines.join("\n");
}
