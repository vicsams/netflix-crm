import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { sendMail } from "@/shared/lib/mailer";
// If your Prisma file is located elsewhere, you can change the path
import prisma from "@/shared/lib/db";
import TwitchResetPasswordEmail from "@/features/auth/emails/ResetPassword";
import VerifyEmail from "@/features/auth/emails/VerifyEmail";

// Where verification links send the user back to (see sendVerificationEmail)
export const VERIFIED_CALLBACK_URL = "/verify-email?verified=1";

export const auth = betterAuth({
  secret: process.env.BETTER_AUTH_SECRET,
  database: prismaAdapter(prisma, {
    provider: "postgresql", // or "mysql", "postgresql", ...etc
  }),

  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    sendResetPassword: async ({ user, url, token }) => {
      const host =
        process.env.NEXT_PUBLIC_APP_URL ??
        (process.env.VERCEL_URL
          ? `https://${process.env.VERCEL_URL}`
          : "http://localhost:3000");

      const resetUrl = url ?? `${host}/reset-password?token=${token}`;

      try {
        await sendMail({
          to: user.email!,
          subject: "Restablece tu contraseña · Lumina Play",
          react: TwitchResetPasswordEmail({
            resetUrl,
            username: user.name!,
            updatedDate: new Date(),
          }),
        });
      } catch (error) {
        console.error("Failed to send reset password email:", error);
      }
    },

    onPasswordReset: async ({ user }) => {
      // your logic here
      console.log(`Password for user ${user.email} has been reset.`);
    },
  },

  emailVerification: {
    // Signing in with an unverified email sends a fresh link (the sign-in
    // screen tells the user one is on its way)
    sendOnSignIn: true,
    // Clicking the link signs the user in, so they land in the dashboard
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      // Every link returns to /verify-email, whichever flow sent it: Better
      // Auth redirects there on success, or with ?error= when the link
      // expired or is invalid, and that page handles both
      const link = new URL(url);
      link.searchParams.set("callbackURL", VERIFIED_CALLBACK_URL);

      try {
        await sendMail({
          to: user.email!,
          subject: "Verifica tu correo · Lumina Play",
          react: VerifyEmail({
            verificationUrl: link.toString(),
            username: user.name ?? undefined,
          }),
        });
      } catch (error) {
        console.error("Failed to send verification email:", error);
      }
    },
  },

  plugins: [nextCookies()],
});
