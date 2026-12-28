import axiosInstance from "@/shared/lib/axiosInstance";
import type {
  AssistantChatSummary,
  AssistantUIMessage,
} from "@/features/assistant/types/assistant";

export async function fetchAssistantChats(): Promise<AssistantChatSummary[]> {
  const response = await axiosInstance.get("/chat");
  return response.data;
}

export async function fetchAssistantChat(
  id: string,
): Promise<{ id: string; title: string; messages: AssistantUIMessage[] }> {
  const response = await axiosInstance.get(`/chat/${id}`);
  return response.data;
}

export async function deleteAssistantChat(id: string) {
  const response = await axiosInstance.delete(`/chat/${id}`);
  return response.data;
}

export async function transcribeAssistantAudio(
  audio: Blob,
  filename: string,
): Promise<string> {
  const formData = new FormData();
  formData.append("audio", audio, filename);
  const response = await axiosInstance.post<{ text: string }>(
    "/chat/transcribe",
    formData,
    {
      headers: { "Content-Type": "multipart/form-data" },
    },
  );
  return response.data.text ?? "";
}
