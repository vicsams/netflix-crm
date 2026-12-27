"use client";

import { useQuery } from "@tanstack/react-query";
import {
  fetchUserPreferences,
  type UserPreferences,
} from "@/features/account/services/preferences";
import { DEFAULT_WHATSAPP_TEMPLATES } from "@/features/account/lib/whatsapp-templates";

export function useUserPreferences() {
  const query = useQuery<UserPreferences>({
    queryKey: ["userPreferences"],
    queryFn: fetchUserPreferences,
    staleTime: 5 * 60 * 1000,
  });

  return {
    ...query,
    preferences: query.data ?? {
      dailyDigestEnabled: true,
      lastDigestSentDate: null,
      whatsappTemplates: DEFAULT_WHATSAPP_TEMPLATES,
    },
  };
}
