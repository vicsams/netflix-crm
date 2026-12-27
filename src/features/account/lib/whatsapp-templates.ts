import { formatDate } from "@/shared/lib/date";
import { formatPin } from "@/shared/lib/pin";
import type { ClientStatus } from "@/features/subscriptions/types/clientStatus";
import type {
  WhatsAppTemplateKey,
  WhatsAppTemplatesMap,
} from "@/shared/lib/schemas";

export const DEFAULT_WHATSAPP_TEMPLATES: WhatsAppTemplatesMap = {
  WELCOME:
    "Hola {cliente}, aquí tienes los datos de acceso de tu suscripción de {servicio}:\n\nCorreo: {correo}\nContraseña: {contrasena}\nPerfil: {perfil}\nPIN: {pin}\n\nVálida hasta el {vencimiento}. ¡Que la disfrutes!",
  NEAR_EXPIRATION:
    "Hola {cliente}, tu suscripción de {servicio} vence el {vencimiento}. ¿Deseas renovarla para no perder el acceso?",
  EXPIRED:
    "Hola {cliente}, tu suscripción de {servicio} venció el {vencimiento}. ¿Deseas renovarla?",
  ACTIVE:
    "Hola {cliente}, te recordamos que tu suscripción de {servicio} está activa hasta el {vencimiento}.",
};

export const WHATSAPP_TEMPLATE_META: {
  key: WhatsAppTemplateKey;
  label: string;
  description: string;
}[] = [
  {
    key: "WELCOME",
    label: "Bienvenida / Acceso",
    description: "Entrega de credenciales al crear o cambiar una suscripción.",
  },
  {
    key: "NEAR_EXPIRATION",
    label: "Por vencer",
    description: "Aviso preventivo cuando la suscripción está cerca de expirar.",
  },
  {
    key: "EXPIRED",
    label: "Vencida",
    description: "Recordatorio de cobro o renovación tras la fecha de vencimiento.",
  },
  {
    key: "ACTIVE",
    label: "Recordatorio activa",
    description: "Mensaje informativo para suscripciones vigentes.",
  },
];

export const WHATSAPP_TEMPLATE_VARIABLES: {
  token: string;
  label: string;
  sample: string;
}[] = [
  { token: "{cliente}", label: "Cliente", sample: "María González" },
  { token: "{servicio}", label: "Servicio", sample: "Netflix" },
  { token: "{vencimiento}", label: "Vencimiento", sample: "30 de enero de 2027" },
  { token: "{monto}", label: "Monto", sample: "3.500,00 Bs" },
  { token: "{correo}", label: "Correo", sample: "cuenta@ejemplo.com" },
  { token: "{contrasena}", label: "Contraseña", sample: "ClaveSegura123" },
  { token: "{perfil}", label: "Perfil", sample: "Perfil 2" },
  { token: "{pin}", label: "PIN", sample: "0421" },
];

export function mergeWhatsAppTemplates(
  saved?: Partial<Record<WhatsAppTemplateKey, unknown>> | null,
): WhatsAppTemplatesMap {
  return {
    WELCOME:
      typeof saved?.WELCOME === "string" && saved.WELCOME.trim()
        ? saved.WELCOME
        : DEFAULT_WHATSAPP_TEMPLATES.WELCOME,
    NEAR_EXPIRATION:
      typeof saved?.NEAR_EXPIRATION === "string" &&
      saved.NEAR_EXPIRATION.trim()
        ? saved.NEAR_EXPIRATION
        : DEFAULT_WHATSAPP_TEMPLATES.NEAR_EXPIRATION,
    EXPIRED:
      typeof saved?.EXPIRED === "string" && saved.EXPIRED.trim()
        ? saved.EXPIRED
        : DEFAULT_WHATSAPP_TEMPLATES.EXPIRED,
    ACTIVE:
      typeof saved?.ACTIVE === "string" && saved.ACTIVE.trim()
        ? saved.ACTIVE
        : DEFAULT_WHATSAPP_TEMPLATES.ACTIVE,
  };
}

export function renderWhatsAppTemplate(
  template: string,
  clientStatus: ClientStatus,
) {
  const name = clientStatus.client?.clientName ?? clientStatus.clientName ?? "";
  const service = clientStatus.service?.serviceName ?? "streaming";
  const expiration = clientStatus.expirationDate
    ? formatDate(clientStatus.expirationDate)
    : "sin fecha definida";
  const amount =
    typeof clientStatus.amount === "number"
      ? `${(clientStatus.amount / 100).toFixed(2)} Bs`
      : "-";
  const email = clientStatus.activeAccount?.email ?? "-";
  const password = clientStatus.activeAccount?.password ?? "-";
  const profile = clientStatus.screen?.profileName ?? "-";
  const pin = formatPin(clientStatus.screen?.profilePIN);

  const replacements: Record<string, string> = {
    "{cliente}": name,
    "{servicio}": service,
    "{vencimiento}": expiration,
    "{monto}": amount,
    "{correo}": email,
    "{contrasena}": password,
    "{perfil}": profile,
    "{pin}": pin,
  };

  return template.replace(
    /\{(cliente|servicio|vencimiento|monto|correo|contrasena|perfil|pin)\}/g,
    (match) => replacements[match] ?? match,
  );
}

export function renderTemplateSample(template: string) {
  const replacements: Record<string, string> = Object.fromEntries(
    WHATSAPP_TEMPLATE_VARIABLES.map((v) => [v.token, v.sample]),
  );
  return template.replace(
    /\{(cliente|servicio|vencimiento|monto|correo|contrasena|perfil|pin)\}/g,
    (match) => replacements[match] ?? match,
  );
}
