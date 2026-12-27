import type { Metadata } from "next";
import { auth } from "@/shared/lib/auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import ServicesSection from "@/features/streaming-services/components/service-management/ServicesSection";
import ActiveAccountsSection from "@/features/streaming-services/components/active-accounts/ActiveAccountsSection";
import MonthlyFinanceCards from "@/features/sales/components/MonthlyFinanceCards";
import ClientStatusTable from "@/features/subscriptions/components/ClientStatusTable";
import ClientsTable from "@/features/clients/components/ClientsTable";
import SalesSection from "@/features/sales/components/SalesSection";
import VerifiedToast from "@/features/auth/components/VerifiedToast";
import { LayoutDashboard, TrendingUp, Users } from "lucide-react";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shared/components/ui/tabs";

export const metadata: Metadata = {
  title: "Panel | Lumina Play",
};

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ verified?: string }>;
}) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect("/signin");
  }

  const { verified } = await searchParams;

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-10 pb-4 outline-none max-sm:mx-4"
    >
      {verified && <VerifiedToast message="¡Correo verificado! Bienvenido." />}
      <Tabs defaultValue="panel-principal" className="w-full gap-4">
        <TabsList className="w-full justify-start overflow-x-auto sm:w-fit">
          <TabsTrigger
            value="panel-principal"
            className="px-2.5 text-xs sm:flex-none sm:px-4 sm:text-sm"
          >
            <LayoutDashboard aria-hidden="true" />
            <span>
              Panel<span className="max-sm:hidden"> Principal</span>
            </span>
          </TabsTrigger>
          <TabsTrigger
            value="clientes"
            className="px-2.5 text-xs sm:flex-none sm:px-4 sm:text-sm"
          >
            <Users aria-hidden="true" />
            <span>Clientes</span>
          </TabsTrigger>
          <TabsTrigger
            value="finanzas"
            className="px-2.5 text-xs sm:flex-none sm:px-4 sm:text-sm"
          >
            <TrendingUp aria-hidden="true" />
            <span>Finanzas</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="panel-principal">
          <div className="grid grid-cols-4 gap-4 max-sm:grid-cols-1 max-sm:gap-x-0 max-sm:gap-y-4">
            <MonthlyFinanceCards />
            <ServicesSection />
            <ActiveAccountsSection />
            <ClientStatusTable />
          </div>
        </TabsContent>

        <TabsContent value="clientes">
          <ClientsTable />
        </TabsContent>

        <TabsContent value="finanzas">
          <SalesSection />
        </TabsContent>
      </Tabs>
    </main>
  );
}
