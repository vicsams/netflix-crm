import type { Metadata } from "next";
import ForgotPasswordForm from "@/features/auth/components/ForgotPasswordForm";

export const metadata: Metadata = {
  title: "Recuperar contraseña | Lumina Play",
};

export default function Page() {
  return (
    <main>
      <ForgotPasswordForm />
    </main>
  );
}
