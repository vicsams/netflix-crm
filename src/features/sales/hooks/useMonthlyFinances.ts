"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchSales } from "@/features/sales/services/sales";
import { fetchCosts } from "@/features/sales/services/costs";

// Queries a month's sales and costs together so the dashboard cards and the
// Finanzas tab share the same cached data and stay in sync on every mutation
export function useMonthlyFinances(month: string) {
  const salesQuery = useQuery({
    queryKey: ["sales", month],
    queryFn: () => fetchSales(month),
  });

  const costsQuery = useQuery({
    queryKey: ["costs", month],
    queryFn: () => fetchCosts(month),
  });

  const salesBs = salesQuery.data?.totals.grossBs ?? 0;
  const salesUsdt = salesQuery.data?.totals.grossUsdt ?? 0;
  const salesCount = salesQuery.data?.totals.count ?? 0;
  const newSalesCount = salesQuery.data?.totals.newCount ?? 0;
  const renewalSalesCount = salesQuery.data?.totals.renewalCount ?? 0;

  const costsBs = costsQuery.data?.totals.amountBs ?? 0;
  const costsUsdt = costsQuery.data?.totals.amountUsdt ?? 0;
  const costsCount = costsQuery.data?.totals.count ?? 0;

  const profitBs = salesBs - costsBs;
  const profitUsdt = salesUsdt - costsUsdt;
  const marginPercent =
    salesUsdt > 0 ? Math.round((profitUsdt / salesUsdt) * 100) : null;

  return {
    salesQuery,
    costsQuery,
    isLoading: salesQuery.isLoading || costsQuery.isLoading,
    isError: salesQuery.isError || costsQuery.isError,
    salesBs,
    salesUsdt,
    salesCount,
    newSalesCount,
    renewalSalesCount,
    costsBs,
    costsUsdt,
    costsCount,
    profitBs,
    profitUsdt,
    marginPercent,
  };
}
