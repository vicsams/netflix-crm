import axiosInstance from "@/shared/lib/axiosInstance";
import type {
  UpdateUserPreferencesValues,
  WhatsAppTemplatesMap,
} from "@/shared/lib/schemas";

export type UserPreferences = {
  dailyDigestEnabled: boolean;
  lastDigestSentDate: string | null;
  whatsappTemplates: WhatsAppTemplatesMap;
};

export async function fetchUserPreferences(): Promise<UserPreferences> {
  const response = await axiosInstance.get("/account/preferences");
  return response.data;
}

export async function updateUserPreferences(
  data: UpdateUserPreferencesValues,
): Promise<UserPreferences> {
  const response = await axiosInstance.put("/account/preferences", data);
  return response.data;
}

export async function triggerDigestPreview(): Promise<{
  sent: boolean;
  message: string;
  accountsCount: number;
  subscriptionsCount: number;
}> {
  const response = await axiosInstance.post("/account/digest-preview");
  return response.data;
}
