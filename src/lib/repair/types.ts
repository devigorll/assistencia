import type { ServiceStatus } from "@/lib/repair/status";

export type ItemKind = "service" | "part" | "other";
export const ITEM_KIND_LABEL: Record<ItemKind, string> = { service: "Serviço", part: "Peça", other: "Outro" };

export type OsCustomer = { id: string; name: string; phone: string; email: string | null };
export type OsDevice = { id: string; brand: string; model: string; color: string | null; imei: string | null; serial: string | null; accessories: string | null };

export type OsItem = {
  id: string; position: number; kind: ItemKind; variant_id: string | null; description: string;
  quantity: number; unit_price: number; unit_cost: number | null; stock_consumed: boolean;
};
export type OsEvent = {
  id: string; type: "created" | "status" | "note" | "budget" | "payment" | "item"; from_status: ServiceStatus | null; to_status: ServiceStatus | null;
  message: string | null; visible_to_customer: boolean; created_by: string | null; created_at: string;
};
export type OsPayment = { id: string; payment_method_name: string; kind: "payment" | "refund"; amount: number; note: string | null; created_at: string };

export type OsRow = {
  id: string; number: number; code: string; status: ServiceStatus; source: "admin" | "site";
  reported_problem: string; defect_description: string | null; diagnosis: string | null; service_description: string | null; notes: string | null;
  technician_id: string | null; services_amount: number; parts_amount: number; discount: number; total: number; paid_amount: number;
  approved_total: number | null; budget_approved_at: string | null; budget_approved_via: string | null;
  warranty_days: number; warranty_until: string | null; parent_service_order_id: string | null; tracking_token: string;
  opened_at: string; estimated_completion_at: string | null; completed_at: string | null; delivered_at: string | null; cancelled_at: string | null; cancel_reason: string | null;
  created_at: string; updated_at: string;
};

export type OsListRow = Pick<OsRow, "id" | "code" | "status" | "source" | "reported_problem" | "total" | "paid_amount" | "opened_at" | "estimated_completion_at" | "technician_id"> & {
  customers: { name: string; phone: string } | null;
  devices: { brand: string; model: string } | null;
};

export type OsDetail = OsRow & {
  customers: OsCustomer | null;
  devices: OsDevice | null;
  service_order_items: OsItem[];
  service_order_events: OsEvent[];
  service_order_payments: OsPayment[];
};

export type TeamMember = { id: string; full_name: string; role: string };
export type PaymentMethod = { id: string; name: string };
export type ServiceCatalogItem = { id: string; name: string; description: string | null; price: number; estimated_minutes: number | null; warranty_days: number; is_active: boolean; position: number };

/** Peça que pode entrar numa OS: componente de uso interno (sem preço de venda) ou produto de venda. */
export type PartOption = { id: string; label: string; stock: number; price: number; kind: "internal" | "sale"; compatibility: string | null; category: string | null };
