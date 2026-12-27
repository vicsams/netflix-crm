import type { Metadata } from "next";
import SignUpForm from "@/features/auth/components/SignUpForm";

export const metadata: Metadata = {
  title: "Crear cuenta | Lumina Play",
};

export default function SignUpPage() {
  return (
    <main>
      <SignUpForm />
    </main>
  );
}
