import { cache } from "react";
import { createPublicClient } from "@/lib/supabase/public";
import type { ServiceCatalogItem } from "@/lib/repair/types";

/** Serviços ativos da empresa (leitura pública liberada pelo RLS: só ativos, só de empresa com o módulo ligado). */
export const getPublicServices = cache(async (storeId: string): Promise<ServiceCatalogItem[]> => {
  const { data } = await createPublicClient()
    .from("service_catalog")
    .select("id, name, description, price, estimated_minutes, warranty_days, is_active, position")
    .eq("store_id", storeId).eq("is_active", true).order("position").order("name");
  return (data ?? []) as ServiceCatalogItem[];
});

export const UUID_IN_TEXT = /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;
/** Extrai o código de acompanhamento de um link colado ou do próprio código. */
export const extractToken = (text: string): string | null => text.match(UUID_IN_TEXT)?.[0]?.toLowerCase() ?? null;

export function fmtMinutes(min: number | null): string | null {
  if (!min) return null;
  if (min < 60) return `${min} min`;
  if (min < 1440) return `~${Math.round(min / 60)} h`;
  return `~${Math.round(min / 1440)} dia${Math.round(min / 1440) > 1 ? "s" : ""}`;
}
