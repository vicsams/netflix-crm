import type { ScreenOccupant } from "./screen";

export type AccountCostCurrency = "BS" | "USDT";

export type ActiveAccountScreen = {
  id: string;
  profileName: string;
  profilePIN: number;
  occupants?: ScreenOccupant[];
};

export type ActiveAccountProps = {
  id: string;
  email: string;
  password: string;
  serviceId?: string | null;
  service?: {
    id: string;
    serviceName: string;
    textColor?: string | null;
    backgroundColor?: string | null;
  } | null;
  expirationDate: Date;
  costAmount?: number | null;
  costCurrency?: AccountCostCurrency | null;
  screens?: ActiveAccountScreen[];
};

export interface ActiveAccountActionsProps {
  activeAccount: ActiveAccountProps;
}

export type CreateAccountFormValues = {
  email: string;
  password: string;
  serviceId: string;
};

export type UpdateActiveAccountDialogProps = {
  activeAccount: ActiveAccountProps;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};
