import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import { fetch } from "expo/fetch";
import { mobileAppUrl } from "@/lib/env";
import { supabase } from "@/lib/supabase";

export async function pickPlan() {
  const result = await getDocumentAsync({
    type: ["application/pdf", "image/png", "image/jpeg", "image/webp"],
    copyToCacheDirectory: true,
  });
  if (result.canceled) return null;
  const asset = result.assets[0]!;
  const mediaType = asset.mimeType || ({
    pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  } as Record<string, string>)[asset.name.split(".").pop()?.toLowerCase() ?? ""];
  const file = new File(asset.uri);
  if (!mediaType || !file.size || file.size > 10 * 1024 * 1024) {
    throw new Error("Choose a PDF, PNG, JPEG or WebP file up to 10 MB.");
  }
  return { file, mediaType, name: asset.name };
}

export type SelectedPlan = NonNullable<Awaited<ReturnType<typeof pickPlan>>>;

type MultipartFile = {
  name: string;
  type: string;
  bytes: () => Promise<Uint8Array>;
};

export async function uploadPlan(walkthroughId: string, userId: string, plan: SelectedPlan, preview?: string) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session || session.user.id !== userId) throw new Error("Sign in again to upload the plan.");
  // Expo fetch accepts file-like parts with bytes(). React Native's Blob rejects typed arrays.
  const form = new FormData() as FormData & { append(key: string, file: MultipartFile): void };
  form.append("name", plan.name.replace(/\.[^.]+$/, "").slice(0, 120) || "Floor plan");
  form.append("file", { name: plan.name, type: plan.mediaType, bytes: () => plan.file.bytes() });
  if (preview) {
    form.append("preview", {
      name: "first-page.jpg",
      type: "image/jpeg",
      bytes: async () => Uint8Array.from(atob(preview), (character) => character.charCodeAt(0)),
    });
  }
  const response = await fetch(new URL(`/api/agent/walkthroughs/${walkthroughId}/floors`, mobileAppUrl()).href, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}` },
    body: form,
  });
  const result = await response.json();
  if (!response.ok || typeof result.floorId !== "string") {
    throw new Error(typeof result.error === "string" ? result.error : "Couldn’t upload the floor plan.");
  }
  return result.floorId as string;
}
