import type { Metadata } from "next";
import { redirect } from "next/navigation";
import ResetPasswordForm from "@/features/auth/components/ResetPasswordForm";

export const metadata: Metadata = {
  title: "Restablecer contraseña | Lumina Play",
};

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams?: Promise<{ token?: string }> | { token?: string };
}) {
  const resolvedSearchParams = await Promise.resolve(searchParams);
  const token = resolvedSearchParams?.token;

  if (!token) redirect("/forgot-password");

  return (
    <main>
      <ResetPasswordForm token={token} />
    </main>
  );
}
