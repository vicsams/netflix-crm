export type ServiceProps = {
  id: string;
  serviceName: string;
  price: number;
  currency: string;
  imageUrl?: string | null;
  description?: string | null;
};

export interface ServiceActionsProps {
  service: ServiceProps;
}

export type UpdateServiceDialogProps = {
  service: ServiceProps;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};
