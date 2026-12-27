export type ScreenOccupant = {
  subscriptionId: string;
  clientId: string;
  clientName: string;
  expirationDate?: string | null;
  status: string;
};

export type ScreenProps = {
  id: string;
  profileName: string;
  profilePIN: number;
  activeAccountId: string;
  activeAccount?: { id: string; email: string } | null;
  occupants?: ScreenOccupant[];
};

export type UpdateScreenDialogProps = {
  screen: ScreenProps;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};
