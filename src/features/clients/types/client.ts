export type Client = {
  id: string;
  clientName: string;
  phoneNumber: string;
  subscriptionCount: number;
  createdAt: string;
  updatedAt: string;
};

export type ClientHistorySubscription = {
  id: string;
  status: string;
  purchaseDate: string;
  expirationDate: string | null;
  amount: number | null;
  service: {
    id: string;
    serviceName: string;
    textColor: string | null;
    backgroundColor: string | null;
  };
  activeAccount: {
    id: string;
    email: string;
  };
  screen: {
    id: string;
    profileName: string;
    profilePIN: number;
  };
};

export type ClientHistorySale = {
  id: string;
  subscriptionId: string | null;
  serviceName: string;
  kind: string;
  grossBs: number;
  grossUsdt: number;
  rate: number;
  rateSource: string;
  soldAt: string;
  voidedAt: string | null;
};

export type ClientHistoryResponse = {
  client: {
    id: string;
    clientName: string;
    phoneNumber: string;
    createdAt: string;
  };
  subscriptions: ClientHistorySubscription[];
  sales: ClientHistorySale[];
  totals: {
    totalBs: number;
    totalUsdt: number;
    activeSalesCount: number;
  };
};

export interface ClientActionsProps {
  client: Client;
  onViewHistory?: (client: Client) => void;
}

export type UpdateClientDialogProps = {
  client: Client;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};
