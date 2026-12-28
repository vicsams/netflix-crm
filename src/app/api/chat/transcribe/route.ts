import { NextResponse } from "next/server";
import { APICallError, generateText } from "ai";
import { google } from "@ai-sdk/google";
import { requireUser } from "@/shared/lib/session";
import { assistantModelChain } from "@/features/assistant/server/model";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_AUDIO_BYTES = 4 * 1024 * 1024; // 4 MB (~60 s of compressed voice)
const MAX_TRANSCRIPT_LENGTH = 1000;

const ALLOWED_BASE_MIME_TYPES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "audio/aac",
  "audio/x-m4a",
  "audio/m4a",
]);

const TRANSCRIPTION_PROMPT = `Transcribe el audio a español de forma precisa para el asistente de Lumina Play (un CRM de venta de cuentas de streaming en Venezuela).

Reglas estrictas:
- Devuelve ÚNICAMENTE el texto transcrito, sin comillas, sin prefijos ("Transcripción:"), sin comentarios ni Markdown.
- Corrige la ortografía de nombres de servicios cuando se mencionen: Netflix, HBO Max, Prime Video, Crunchyroll, Disney+, Spotify, Apple Music, YouTube Music, Apple TV+, Paramount+, Binance.
- Normaliza monedas como "Bs" o "USDT" y números/teléfonos en dígitos claros.
- Limpia muletillas obvias ("eh", "este", "mmm") pero NUNCA inventes ni agregues palabras o datos que no estén en el audio.
- Si el audio es solo silencio o ruido ininteligible, responde exactamente con una cadena vacía.`;

function normalizeMimeType(rawType: string): string | null {
  const base = rawType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!base) return null;
  if (base === "audio/x-m4a" || base === "audio/m4a") return "audio/mp4";
  return ALLOWED_BASE_MIME_TYPES.has(base) ? base : null;
}

function isRetryableError(error: unknown) {
  if (!APICallError.isInstance(error)) return true;
  const status = error.statusCode;
  return (
    status === undefined || status === 408 || status === 429 || status >= 500
  );
}

export async function POST(req: Request) {
  try {
    const { response } = await requireUser(req);
    if (response) return response;

    if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
      return NextResponse.json(
        { message: "El asistente no está configurado." },
        { status: 503 },
      );
    }

    const formData = await req.formData();
    const audio = formData.get("audio");

    if (!(audio instanceof File)) {
      return NextResponse.json(
        { message: "No se recibió ningún archivo de audio." },
        { status: 400 },
      );
    }

    if (audio.size === 0) {
      return NextResponse.json(
        { message: "La grabación está vacía. Intenta hablar un poco más." },
        { status: 400 },
      );
    }

    if (audio.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        {
          message:
            "El audio supera el tamaño máximo permitido (60 segundos / 4 MB).",
        },
        { status: 400 },
      );
    }

    const mediaType = normalizeMimeType(audio.type) ?? "audio/webm";
    const audioBytes = new Uint8Array(await audio.arrayBuffer());
    const chain = assistantModelChain();

    let lastError: unknown;
    for (const [index, modelId] of chain.entries()) {
      const isLast = index === chain.length - 1;
      try {
        const result = await generateText({
          model: google(modelId),
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: TRANSCRIPTION_PROMPT },
                {
                  type: "file",
                  mediaType,
                  data: audioBytes,
                },
              ],
            },
          ],
          maxRetries: 0,
        });

        const text = result.text.trim().slice(0, MAX_TRANSCRIPT_LENGTH);
        return NextResponse.json({ text }, { status: 200 });
      } catch (error) {
        if (!isRetryableError(error) || isLast) {
          lastError = error;
          break;
        }
        lastError = error;
        console.warn(
          `Audio transcription failed on ${modelId}; trying ${chain[index + 1]}`,
        );
      }
    }

    console.error("Audio transcription failed:", lastError);
    return NextResponse.json(
      {
        message:
          "No se pudo transcribir el audio en este momento. Intenta de nuevo.",
      },
      { status: 502 },
    );
  } catch (error) {
    console.error("POST /api/chat/transcribe error:", error);
    return NextResponse.json(
      { message: "Error al procesar el audio. Intenta de nuevo." },
      { status: 500 },
    );
  }
}
