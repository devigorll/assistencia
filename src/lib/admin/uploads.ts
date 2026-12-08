// Envio de imagens ao Storage (bucket "media"). Usado por fotos de produto e imagens de categoria.
// Cada loja escreve só na própria pasta: <store_id>/<pasta>/<uuid>.<ext> (regra reforçada pelo banco).
import type { SupabaseClient } from "@supabase/supabase-js";
import { BUCKET, IMAGE_TYPES, MAX_IMAGE_BYTES, storagePathFromUrl } from "@/lib/admin/products";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };

/** Mensagem de erro (ou null se o arquivo é aceito). O banco valida de novo: tipo e 5 MB. */
export function validateImage(file: File): string | null {
  if (!IMAGE_TYPES.includes(file.type)) return `“${file.name}”: use JPG, PNG, WebP ou AVIF.`;
  if (file.size > MAX_IMAGE_BYTES) return `“${file.name}”: o arquivo passa de 5 MB.`;
  return null;
}

export const imagePath = (storeId: string, folder: string, file: File) => `${storeId}/${folder}/${crypto.randomUUID()}.${EXT[file.type]}`;

export async function uploadImage(supabase: SupabaseClient, path: string, file: File) {
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false, cacheControl: "31536000" });
  if (error) throw new Error(error.message);
  return { path, url: supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl };
}

/** Apaga o arquivo antigo a partir da URL (melhor esforço: se falhar, só sobra um arquivo órfão). */
export async function removeImageByUrl(supabase: SupabaseClient, url: string | null | undefined) {
  const path = url ? storagePathFromUrl(url) : null;
  if (path) await supabase.storage.from(BUCKET).remove([path]);
}

export const removeImageByPath = (supabase: SupabaseClient, path: string) => supabase.storage.from(BUCKET).remove([path]);
