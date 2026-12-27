import {
  Body,
  Button,
  Column,
  Container,
  Head,
  Html,
  Link,
  Preview,
  Row,
  Section,
  Tailwind,
  Text,
} from "@react-email/components";

interface VerifyEmailProps {
  verificationUrl: string;
  username?: string;
}

export const VerifyEmail = ({
  verificationUrl,
  username,
}: VerifyEmailProps) => {
  return (
    <Html lang="es">
      <Head />
      <Tailwind>
        <Body className="bg-[#efeef1] font-sans">
          <Preview>Verifica tu correo electrónico · Lumina Play</Preview>
          <Container className="mx-auto my-[30px] max-w-[580px] bg-white">
            <Section className="px-[30px] pt-[28px] pb-[18px]">
              <Text className="m-0 text-[22px] font-bold text-[#0c0d12]">
                Lumina Play
              </Text>
            </Section>
            <Section className="w-full">
              <Row>
                <Column className="w-[249px] [border-bottom:1px_solid_rgb(238,238,238)]" />
                <Column className="w-[102px] [border-bottom:2px_solid_rgb(165,29,53)]" />
                <Column className="w-[249px] [border-bottom:1px_solid_rgb(238,238,238)]" />
              </Row>
            </Section>
            <Section className="px-[30px] py-[20px]">
              <Text className="text-[14px] leading-[1.6] text-[#1f2028]">
                Hola{username ? ` ${username}` : ""},
              </Text>
              <Text className="text-[14px] leading-[1.6] text-[#1f2028]">
                Para activar tu cuenta en Lumina Play, confirma tu dirección de
                correo electrónico haciendo clic en el siguiente botón:
              </Text>
              <Section className="my-[24px] text-center">
                <Button
                  href={verificationUrl}
                  className="rounded-md bg-[#a51d35] px-5 py-3 text-[14px] font-semibold text-[#f8f2e2] no-underline"
                >
                  Verificar correo
                </Button>
              </Section>
              <Text className="text-[12px] leading-[1.5] text-[#6b7280]">
                Si el botón no funciona, copia y pega este enlace en tu
                navegador:{" "}
                <Link href={verificationUrl} className="break-all underline">
                  {verificationUrl}
                </Link>
              </Text>
              <Text className="text-[14px] leading-[1.6] text-[#1f2028]">
                Si no creaste esta cuenta, puedes ignorar este correo.
              </Text>
              <Text className="text-[14px] leading-[1.6] text-[#1f2028]">
                Atentamente,
                <br />
                El equipo de Lumina Play
              </Text>
            </Section>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
};

VerifyEmail.PreviewProps = {
  username: "Usuario",
  verificationUrl: "https://netflix-crm.vercel.app/verify-email?verified=1",
} as VerifyEmailProps;

export default VerifyEmail;
