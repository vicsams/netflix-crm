import { NextResponse } from "next/server";
import {
  APICallError,
  convertToModelMessages,
  createIdGenerator,
  safeValidateUIMessages,
  stepCountIs,
  streamText,
} from "ai";
import * as z from "zod";
import prisma from "@/shared/lib/db";
import { requireUser } from "@/shared/lib/session";
import {
  createAssistantToolApprovals,
  createAssistantTools,
} from "@/features/assistant/server/tools";
import { buildInstructions } from "@/features/assistant/server/instructions";
import {
  assistantModel,
  StartTimeoutError,
} from "@/features/assistant/server/model";
import {
  applyApprovalResponses,
  findChat,
  HISTORY_LIMIT,
  isOverHourlyLimit,
  loadMessages,
  openChat,
  saveAssistantMessage,
  saveUserMessage,
} from "@/features/assistant/server/chats";
import type { AssistantUIMessage } from "@/features/assistant/types/assistant";

// Prisma (pg) needs the Node runtime. A healthy answer takes a few seconds;
// 60 s leaves room for multi-step agent actions and model fallbacks
export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_MESSAGE_LENGTH = 1000;

const userMessageRequestSchema = z.object({
  id: z.string().min(1).max(100),
  message: z.object({
    id: z.string().min(1).max(100),
    role: z.literal("user"),
    parts: z.array(z.object({ type: z.string(), text: z.string().optional() })),
  }),
});

const approvalContinuationRequestSchema = z.object({
  id: z.string().min(1).max(100),
  approvalContinuation: z.object({
    messageId: z.string().min(1).max(100),
    approvals: z
      .array(
        z.object({
          approvalId: z.string().min(1).max(200),
          approved: z.boolean(),
          reason: z.string().max(300).optional(),
        }),
      )
      .min(1)
      .max(20),
  }),
});

const requestSchema = z.union([
  userMessageRequestSchema,
  approvalContinuationRequestSchema,
]);

const generateMessageId = createIdGenerator({ prefix: "msg", size: 16 });

const BUSY_MESSAGE =
  "El asistente está saturado. Intenta de nuevo en un minuto.";

function errorMessage(error: unknown) {
  if (error instanceof StartTimeoutError) return BUSY_MESSAGE;
  if (APICallError.isInstance(error)) {
    const status = error.statusCode ?? 0;
    if (status === 429 || status >= 500) {
      console.error("Gemini unavailable:", status, error.message);
      return BUSY_MESSAGE;
    }
    if (error.statusCode === 400 || error.statusCode === 403) {
      console.error("Gemini rejected the request:", error.message);
      return "El asistente no está disponible en este momento.";
    }
  }
  console.error("Assistant error:", error);
  return "Ocurrió un error al responder. Intenta de nuevo.";
}

export async function POST(req: Request) {
  try {
    return await answer(req);
  } catch (error) {
    console.error("Assistant request failed:", error);
    const tablesMissing =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2021";
    return NextResponse.json(
      {
        message: tablesMissing
          ? "El asistente aún no está listo: falta crear sus tablas en la base de datos."
          : "Ocurrió un error al responder. Intenta de nuevo.",
      },
      { status: tablesMissing ? 503 : 500 },
    );
  }
}

async function answer(req: Request) {
  const { userId, response } = await requireUser(req);
  if (response) return response;

  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return NextResponse.json(
      { message: "El asistente no está configurado." },
      { status: 503 },
    );
  }

  const parsed = requestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ message: "Datos inválidos" }, { status: 400 });
  }

  let chatId: string;
  let fallbackMessages: AssistantUIMessage[] = [];

  if ("approvalContinuation" in parsed.data) {
    const existingChat = await findChat(userId, parsed.data.id);
    if (!existingChat) {
      return NextResponse.json(
        { message: "Conversación no encontrada" },
        { status: 404 },
      );
    }

    const applied = await applyApprovalResponses(
      existingChat.id,
      parsed.data.approvalContinuation.messageId,
      parsed.data.approvalContinuation.approvals,
    );
    if (!applied) {
      return NextResponse.json(
        { message: "No se encontró la solicitud de confirmación pendiente." },
        { status: 409 },
      );
    }
    chatId = existingChat.id;
  } else {
    // Keep only the typed text: nothing else from the client is trusted
    const text = parsed.data.message.parts
      .flatMap((part) => (part.type === "text" && part.text ? [part.text] : []))
      .join("\n")
      .trim();
    if (!text || text.length > MAX_MESSAGE_LENGTH) {
      return NextResponse.json(
        {
          message: `Escribe un mensaje de hasta ${MAX_MESSAGE_LENGTH} caracteres.`,
        },
        { status: 400 },
      );
    }
    const userMessage: AssistantUIMessage = {
      id: parsed.data.message.id,
      role: "user",
      parts: [{ type: "text", text }],
    };

    if (await isOverHourlyLimit(userId)) {
      return NextResponse.json(
        {
          message:
            "Llegaste al límite de mensajes por hora del asistente. Intenta más tarde.",
        },
        { status: 429 },
      );
    }

    const chat = await openChat(userId, parsed.data.id, text);
    if (!chat) {
      return NextResponse.json(
        { message: "Conversación no encontrada" },
        { status: 404 },
      );
    }

    await saveUserMessage(chat.id, userMessage);
    chatId = chat.id;
    fallbackMessages = [userMessage];
  }

  const history = await loadMessages(chatId, HISTORY_LIMIT);
  const tools = createAssistantTools(userId);
  const toolApproval = createAssistantToolApprovals(userId);
  const approvalSecret =
    process.env.TOOL_APPROVAL_SECRET?.trim() ||
    process.env.BETTER_AUTH_SECRET?.trim();

  // Saved messages are validated against today's tools; if an old one no
  // longer fits (e.g. a tool changed), answer with just the new message
  const validated = await safeValidateUIMessages<AssistantUIMessage>({
    messages: history,
    tools,
  });
  const messages = validated.success
    ? validated.data
    : fallbackMessages.length > 0
      ? fallbackMessages
      : history;

  const result = streamText({
    model: assistantModel(),
    instructions: buildInstructions(),
    // With `tools`, earlier tool results are re-summarized by toModelOutput,
    // so phone numbers and emails from saved rows never reach the model
    messages: await convertToModelMessages(messages, { tools }),
    tools,
    toolApproval,
    ...(approvalSecret && {
      experimental_toolApprovalSecret: approvalSecret,
    }),
    stopWhen: stepCountIs(8),
    // assistantModel() already moves on to the next model; retrying the whole
    // chain would only push the answer past maxDuration
    maxRetries: 0,
  });

  // Finish (and save) the answer even if the user closes the panel
  void result.consumeStream();

  return result.toUIMessageStreamResponse({
    originalMessages: messages,
    generateMessageId,
    onEnd: async ({ responseMessage }) => {
      await saveAssistantMessage(chatId, responseMessage);
    },
    onError: errorMessage,
  });
}

export async function GET(req: Request) {
  const { userId, response } = await requireUser(req);
  if (response) return response;

  const chats = await prisma.chat.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    take: 50,
    select: { id: true, title: true, updatedAt: true },
  });

  return NextResponse.json(
    chats.map((chat) => ({ ...chat, updatedAt: chat.updatedAt.toISOString() })),
  );
}
