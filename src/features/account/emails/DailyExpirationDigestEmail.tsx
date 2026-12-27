import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components";

export type DigestAccountItem = {
  email: string;
  serviceName: string;
  dateLabel: string;
  statusLabel: string;
  isExpired: boolean;
};

export type DigestSubscriptionItem = {
  clientName: string;
  serviceName: string;
  accountEmail: string;
  profileName: string;
  dateLabel: string;
  statusLabel: string;
  isExpired: boolean;
  reminded: boolean;
};

export type DailyExpirationDigestEmailProps = {
  userName: string;
  dateHeading: string;
  dashboardUrl: string;
  accounts: DigestAccountItem[];
  subscriptions: DigestSubscriptionItem[];
};

export function DailyExpirationDigestEmail({
  userName,
  dateHeading,
  dashboardUrl,
  accounts,
  subscriptions,
}: DailyExpirationDigestEmailProps) {
  const totalCount = accounts.length + subscriptions.length;
  const previewText =
    totalCount > 0
      ? `Resumen diario (${dateHeading}): ${accounts.length} cuenta(s) y ${subscriptions.length} suscripción(es) por atender`
      : `Resumen diario de Lumina Play (${dateHeading}): todo al día`;

  return (
    <Html lang="es">
      <Head />
      <Preview>{previewText}</Preview>
      <Body style={bodyStyle}>
        <Container style={containerStyle}>
          <Section style={headerStyle}>
            <Text style={brandStyle}>Lumina Play</Text>
            <Heading style={headingStyle}>Resumen diario de vencimientos</Heading>
            <Text style={subtitleStyle}>
              Hola {userName}, este es tu reporte del {dateHeading}.
            </Text>
          </Section>

          <Section style={contentStyle}>
            {accounts.length > 0 && (
              <Section style={sectionBlockStyle}>
                <Heading as="h2" style={sectionTitleStyle}>
                  Cuentas matrices por atender ({accounts.length})
                </Heading>
                {accounts.map((acc, idx) => (
                  <Section key={`${acc.email}-${idx}`} style={rowCardStyle}>
                    <Text style={rowPrimaryStyle}>
                      <strong>{acc.serviceName}</strong> · {acc.email}
                    </Text>
                    <Text
                      style={
                        acc.isExpired ? expiredBadgeStyle : warningBadgeStyle
                      }
                    >
                      {acc.statusLabel} ({acc.dateLabel})
                    </Text>
                  </Section>
                ))}
              </Section>
            )}

            {subscriptions.length > 0 && (
              <Section style={sectionBlockStyle}>
                <Heading as="h2" style={sectionTitleStyle}>
                  Suscripciones de clientes ({subscriptions.length})
                </Heading>
                {subscriptions.map((sub, idx) => (
                  <Section
                    key={`${sub.clientName}-${sub.accountEmail}-${idx}`}
                    style={rowCardStyle}
                  >
                    <Text style={rowPrimaryStyle}>
                      <strong>{sub.clientName}</strong> · {sub.serviceName} (
                      {sub.profileName})
                    </Text>
                    <Text style={rowSecondaryStyle}>{sub.accountEmail}</Text>
                    <Text
                      style={
                        sub.isExpired ? expiredBadgeStyle : warningBadgeStyle
                      }
                    >
                      {sub.statusLabel} ({sub.dateLabel})
                      {sub.reminded ? " · Ya recordado" : " · Pendiente de recordar"}
                    </Text>
                  </Section>
                ))}
              </Section>
            )}

            {totalCount === 0 && (
              <Text style={emptyTextStyle}>
                No tienes cuentas matrices ni suscripciones próximas a vencer o
                recién vencidas en este momento. ¡Todo está al día!
              </Text>
            )}

            <Section style={ctaWrapStyle}>
              <Button href={dashboardUrl} style={buttonStyle}>
                Abrir panel de Lumina Play
              </Button>
            </Section>

            <Hr style={hrStyle} />
            <Text style={footerStyle}>
              Puedes activar o desactivar este correo diario en cualquier momento
              desde Mi Cuenta → Configuración de cuenta.
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

const bodyStyle = {
  backgroundColor: "#0f1014",
  fontFamily:
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  margin: "0",
  padding: "24px 12px",
};

const containerStyle = {
  backgroundColor: "#171820",
  border: "1px solid #2b2d38",
  borderRadius: "12px",
  margin: "0 auto",
  maxWidth: "560px",
  overflow: "hidden" as const,
};

const headerStyle = {
  backgroundColor: "#1e1f29",
  borderBottom: "1px solid #2b2d38",
  padding: "24px 28px",
};

const brandStyle = {
  color: "#e11d48",
  fontSize: "12px",
  fontWeight: "700",
  letterSpacing: "0.08em",
  margin: "0 0 6px",
  textTransform: "uppercase" as const,
};

const headingStyle = {
  color: "#f4f4f5",
  fontSize: "20px",
  fontWeight: "700",
  margin: "0 0 6px",
};

const subtitleStyle = {
  color: "#a1a1aa",
  fontSize: "14px",
  margin: "0",
};

const contentStyle = {
  padding: "24px 28px",
};

const sectionBlockStyle = {
  marginBottom: "20px",
};

const sectionTitleStyle = {
  color: "#e4e4e7",
  fontSize: "14px",
  fontWeight: "600",
  margin: "0 0 10px",
};

const rowCardStyle = {
  backgroundColor: "#23242d",
  border: "1px solid #303240",
  borderRadius: "8px",
  marginBottom: "8px",
  padding: "10px 14px",
};

const rowPrimaryStyle = {
  color: "#f4f4f5",
  fontSize: "13px",
  margin: "0 0 2px",
};

const rowSecondaryStyle = {
  color: "#a1a1aa",
  fontSize: "12px",
  margin: "0 0 4px",
};

const warningBadgeStyle = {
  color: "#fbbf24",
  fontSize: "12px",
  fontWeight: "600",
  margin: "0",
};

const expiredBadgeStyle = {
  color: "#f87171",
  fontSize: "12px",
  fontWeight: "600",
  margin: "0",
};

const emptyTextStyle = {
  color: "#d4d4d8",
  fontSize: "14px",
  lineHeight: "1.5",
  margin: "0 0 16px",
};

const ctaWrapStyle = {
  margin: "24px 0 8px",
  textAlign: "center" as const,
};

const buttonStyle = {
  backgroundColor: "#be123c",
  borderRadius: "8px",
  color: "#ffffff",
  display: "inline-block",
  fontSize: "14px",
  fontWeight: "600",
  padding: "11px 22px",
  textDecoration: "none",
};

const hrStyle = {
  borderColor: "#2b2d38",
  margin: "20px 0 14px",
};

const footerStyle = {
  color: "#71717a",
  fontSize: "12px",
  lineHeight: "1.4",
  margin: "0",
};
