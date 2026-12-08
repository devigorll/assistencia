import type { SupabaseClient } from "@supabase/supabase-js";
import { escapeLike } from "@/lib/security/urls";
import { isServiceStatus, type ServiceStatus } from "@/lib/repair/status";
import type { OsDetail, PartOption, OsListRow, PaymentMethod, ServiceCatalogItem, TeamMember } from "@/lib/repair/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);

export type OsFilters = { status: ServiceStatus | "open" | "all"; q: string; tecnico: string; atrasadas: boolean };

/** Lê e valida os filtros da URL (nada vindo da URL é usado sem validação). */
export function parseOsFilters(sp: Record<string, string | undefined>): OsFilters {
  const status = sp.status === "all" ? "all" : isServiceStatus(sp.status) ? sp.status : "open";
  return {
    status,
    q: (sp.q ?? "").trim().slice(0, 60),
    tecnico: isUuid(sp.tecnico) ? sp.tecnico : "",
    atrasadas: sp.atrasadas === "1",
  };
}

const LIST_SELECT = "id, code, status, source, reported_problem, total, paid_amount, opened_at, estimated_completion_at, technician_id, customers!service_orders_customer_fk(name, phone), devices!service_orders_device_fk(brand, model)";

export async function listServiceOrders(supabase: SupabaseClient, f: OsFilters, limit = 200) {
  const digits = f.q.replace(/\D/g, "");
  const byCode = /^(os-?)?\d{1,6}$/i.test(f.q);
  const byPhone = !byCode && digits.length >= 8;
  const byName = !byCode && !byPhone && f.q.length >= 2;

  // Busca por nome ou telefone do cliente exige "inner join" (filtra pela tabela de clientes)
  const select = byName || byPhone ? LIST_SELECT.replace("customers!service_orders_customer_fk(", "customers!service_orders_customer_fk!inner(") : LIST_SELECT;
  let q = supabase.from("service_orders").select(select).order("opened_at", { ascending: false }).limit(limit);

  if (f.status === "open") q = q.not("status", "in", "(delivered,cancelled)");
  else if (f.status !== "all") q = q.eq("status", f.status);
  if (f.tecnico) q = q.eq("technician_id", f.tecnico);
  if (f.atrasadas) {
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    q = q.lt("estimated_completion_at", today).in("status", ["awaiting_evaluation", "in_analysis", "awaiting_approval", "awaiting_parts", "in_repair"]);
  }
  if (byCode) q = q.ilike("code", `%${escapeLike(digits)}%`);
  if (byPhone) q = q.ilike("customers.phone_norm", `%${escapeLike(digits)}%`);
  if (byName) q = q.ilike("customers.name", `%${escapeLike(f.q.replace(/[,()]/g, " "))}%`);

  const { data, error } = await q;
  return { rows: (data ?? []) as unknown as OsListRow[], error: error?.message ?? null };
}

const DETAIL_SELECT = [
  "*",
  "customers!service_orders_customer_fk(id, name, phone, email)",
  "devices!service_orders_device_fk(id, brand, model, color, imei, serial, accessories)",
  "service_order_items(id, position, kind, variant_id, description, quantity, unit_price, unit_cost, stock_consumed)",
  "service_order_events(id, type, from_status, to_status, message, visible_to_customer, created_by, created_at)",
  "service_order_payments(id, payment_method_name, kind, amount, note, created_at)",
].join(", ");

export async function getServiceOrder(supabase: SupabaseClient, id: string) {
  if (!isUuid(id)) return { order: null as OsDetail | null, error: null };
  const { data, error } = await supabase.from("service_orders").select(DETAIL_SELECT).eq("id", id).maybeSingle();
  if (!data) return { order: null as OsDetail | null, error: error?.message ?? null };
  const o = data as unknown as OsDetail;
  o.service_order_items = [...(o.service_order_items ?? [])].sort((a, b) => a.position - b.position);
  o.service_order_events = [...(o.service_order_events ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
  o.service_order_payments = [...(o.service_order_payments ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
  return { order: o, error: null };
}

export async function loadTeam(supabase: SupabaseClient, storeId: string): Promise<TeamMember[]> {
  // Equipe = membros ativos da empresa atual (inclui quem tem outra empresa como principal)
  const { data } = await supabase.from("store_members").select("user_id, full_name, role").eq("store_id", storeId).eq("is_active", true).order("full_name");
  return ((data ?? []) as { user_id: string; full_name: string; role: string }[]).map((m) => ({ id: m.user_id, full_name: m.full_name, role: m.role }));
}

export async function loadPaymentMethods(supabase: SupabaseClient): Promise<PaymentMethod[]> {
  const { data } = await supabase.from("payment_methods").select("id, name").eq("is_active", true).order("name");
  return (data ?? []) as PaymentMethod[];
}

export async function loadServiceCatalog(supabase: SupabaseClient, onlyActive = false): Promise<ServiceCatalogItem[]> {
  let q = supabase.from("service_catalog").select("id, name, description, price, estimated_minutes, warranty_days, is_active, position").order("position").order("name");
  if (onlyActive) q = q.eq("is_active", true);
  const { data } = await q;
  return (data ?? []) as ServiceCatalogItem[];
}

type ComponentRow = { variant_id: string; name: string; label: string; category: string | null; stock: number; compatibility: string | null };

/** Componentes de uso interno para a OS (função do banco: sem custo, liberada também ao técnico). Antes da 0021: lista vazia. */
export async function loadComponents(supabase: SupabaseClient): Promise<PartOption[]> {
  const { data, error } = await supabase.rpc("repair_list_components", { p_include_archived: false });
  if (error) return [];
  return ((data ?? []) as ComponentRow[]).map((c) => ({
    id: c.variant_id, label: c.label ? `${c.name} — ${c.label}` : c.name, stock: c.stock, price: 0,
    kind: "internal" as const, compatibility: c.compatibility, category: c.category,
  }));
}

/** Junta componentes internos e produtos de venda numa lista única de peças (internos primeiro). */
export function mergeParts(components: PartOption[], sale: { id: string; label: string; price: number; stock: number }[]): PartOption[] {
  const seen = new Set(components.map((c) => c.id));
  return [
    ...components,
    ...sale.filter((s) => !seen.has(s.id)).map((s) => ({ id: s.id, label: s.label, stock: s.stock, price: Number(s.price), kind: "sale" as const, compatibility: null, category: null })),
  ];
}

/** Busca de peça: nome, variação, categoria ou compatibilidade, sem acento e sem diferenciar maiúsculas. */
export function filterParts(parts: PartOption[], q: string, kind: "internal" | "sale" | "all" = "all", limit = 8): PartOption[] {
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const terms = norm(q).split(/\s+/).filter(Boolean);
  return parts
    .filter((p) => kind === "all" || p.kind === kind)
    .filter((p) => {
      const hay = norm(`${p.label} ${p.category ?? ""} ${p.compatibility ?? ""}`);
      return terms.every((t) => hay.includes(t));
    })
    .slice(0, limit);
}
