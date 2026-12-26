import type { ReactElement } from "react";
import { render } from "@react-email/components";
import nodemailer, { type Transporter } from "nodemailer";

const globalForMailer = globalThis as typeof globalThis & {
  mailerTransporter?: Transporter;
};

function getGmailCredentials() {
  const user = process.env.GMAIL_USER?.trim();
  // Google displays App Passwords in 4-char groups with spaces; strip them
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "");

  if (!user || !pass) return null;
  return { user, pass };
}

export function getEmailFrom() {
  const configured = process.env.EMAIL_FROM?.trim();
  if (configured) return configured;

  const user = process.env.GMAIL_USER?.trim();
  return user ? `Lumina Play <${user}>` : "Lumina Play";
}

export function getTransporter(): Transporter | null {
  const credentials = getGmailCredentials();
  if (!credentials) return null;

  if (!globalForMailer.mailerTransporter) {
    globalForMailer.mailerTransporter = nodemailer.createTransport({
      service: "gmail",
      auth: credentials,
    });
  }

  return globalForMailer.mailerTransporter;
}

type SendMailOptions = {
  to: string;
  subject: string;
  react?: ReactElement;
  html?: string;
  text?: string;
};

export async function sendMail({
  to,
  subject,
  react,
  html,
  text,
}: SendMailOptions) {
  const transporter = getTransporter();
  if (!transporter) {
    console.warn(
      "GMAIL_USER or GMAIL_APP_PASSWORD not set; skipping email send",
    );
    return;
  }

  const renderedHtml = react ? await render(react) : html;
  const renderedText = react
    ? await render(react, { plainText: true })
    : text;

  await transporter.sendMail({
    from: getEmailFrom(),
    to,
    subject,
    html: renderedHtml,
    text: renderedText,
  });
}
