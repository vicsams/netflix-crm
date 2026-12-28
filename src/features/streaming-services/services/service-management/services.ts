import axiosInstance from "@/shared/lib/axiosInstance";

export async function fetchServices() {
  const response = await axiosInstance.get("/services");
  return response.data;
}

export async function uploadServiceLogo(file: File): Promise<string> {
  const formData = new FormData();
  formData.append("file", file);
  const response = await axiosInstance.post<{ url: string }>(
    "/services/upload-logo",
    formData,
    {
      headers: { "Content-Type": "multipart/form-data" },
    },
  );
  return response.data.url;
}

export async function createService(data: {
  serviceName: string;
  description?: string;
  price: number;
  currency?: string;
  imageUrl?: string | null;
}) {
  const response = await axiosInstance.post("/services", data);
  return response.data;
}

export async function updateService(
  id: string,
  data: {
    serviceName?: string;
    description?: string;
    price?: number;
    currency?: string;
    imageUrl?: string | null;
  },
) {
  const response = await axiosInstance.patch(`/services/${id}`, data);
  return response.data;
}

export async function deleteService(id: string) {
  const response = await axiosInstance.delete(`/services/${id}`);
  return response.data;
}
