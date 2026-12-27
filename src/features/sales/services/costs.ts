import axiosInstance from "@/shared/lib/axiosInstance";
import type { CostsMonth } from "@/features/sales/types/sale";

export async function fetchCosts(month: string): Promise<CostsMonth> {
  const response = await axiosInstance.get("/costs", { params: { month } });
  return response.data;
}

export type CreateCostPayload = {
  amount: number;
  currency: "BS" | "USDT";
  rate: number;
  rateSource: "BINANCE" | "CUSTOM";
  activeAccountId?: string | null;
  serviceId?: string | null;
  note?: string | null;
};

export async function createCost(data: CreateCostPayload) {
  const response = await axiosInstance.post("/costs", data);
  return response.data;
}

export async function voidCost(id: string) {
  const response = await axiosInstance.patch(`/costs/${id}/void`);
  return response.data;
}
