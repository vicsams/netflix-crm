import type { QueryClient } from "@tanstack/react-query";

export type ChangedRecord =
  | "service"
  | "account"
  | "screen"
  | "client"
  | "subscription"
  | "sale"
  | "cost"
  | "preferences";

// Every cached list that displays each kind of record (including through
// cascading deletes), so a change refreshes all the places that show it:
// - services: their own list, account cards and the subscriptions table
// - accounts: their cards, subscriptions table, profile dropdowns
// - screens: account cards, subscriptions table, profile dropdowns
// - clients: their table, history drawer and the subscriptions table
// - subscriptions: their table, account/screen occupancy, client counts/history,
//   and the sales history (creating or renewing records a sale)
// - sales / costs: their monthly financial views and summary cards
// - preferences: WhatsApp templates and daily digest settings
const AFFECTED_QUERIES: Record<ChangedRecord, string[]> = {
  service: ["services", "activeAccounts", "clientStatuses", "clients"],
  account: ["activeAccounts", "screens", "clientStatuses", "clients"],
  screen: ["screens", "activeAccounts", "clientStatuses"],
  client: ["clients", "clientStatuses", "clientHistory"],
  subscription: [
    "clientStatuses",
    "clients",
    "clientHistory",
    "activeAccounts",
    "screens",
    "sales",
  ],
  sale: ["sales", "clientHistory"],
  cost: ["costs"],
  preferences: ["userPreferences"],
};

// Refetches every list affected by the changed records. Keys match by prefix,
// so "screens" also covers ["screens", accountId] and "sales"/"costs" cover
// ["sales", month] and ["costs", month]
export function refreshAfterChange(
  queryClient: QueryClient,
  ...changed: ChangedRecord[]
) {
  const keys = new Set(changed.flatMap((record) => AFFECTED_QUERIES[record]));
  return Promise.all(
    [...keys].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
  );
}
