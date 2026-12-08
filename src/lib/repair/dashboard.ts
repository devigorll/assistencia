import type { ServiceStatus } from "@/lib/repair/status";

/** Retorno da função SQL repair_dashboard (migration 0019). */
export type RepairDashboard = {
  open_count: number; late_count: number;
  by_status: { status: ServiceStatus; count: number }[];
  opened_in_period: number; completed_in_period: number; delivered_in_period: number;
  services_revenue: number; services_refunds: number; avg_ticket: number; avg_days_to_complete: number;
  daily: { day: string; revenue: number; opened: number; completed: number }[];
  payments: { name: string; total: number; count: number }[];
  top_services: { name: string; qty: number; revenue: number }[];
  late_orders: { id: string; code: string; status: ServiceStatus; estimated_completion_at: string; customer: string; device: string }[];
  low_stock: number; out_of_stock: number;
};

type Pay = { name: string; total: number; count: number };

/** Junta as formas de pagamento dos serviços e das vendas de produtos (mesmo nome = soma). */
export function mergePayments(a: Pay[], b: Pay[]): Pay[] {
  const map = new Map<string, Pay>();
  for (const p of [...a, ...b]) {
    const cur = map.get(p.name) ?? { name: p.name, total: 0, count: 0 };
    cur.total += Number(p.total); cur.count += Number(p.count);
    map.set(p.name, cur);
  }
  return [...map.values()].sort((x, y) => y.total - x.total);
}

/** Série diária única: serviços (OS) + produtos (vendas), alinhadas por dia. */
export function mergeDaily(services: { day: string; revenue: number }[], products: { day: string; revenue: number }[]) {
  const days = new Map<string, { day: string; services: number; products: number }>();
  for (const d of services) days.set(d.day, { day: d.day, services: Number(d.revenue), products: 0 });
  for (const d of products) {
    const cur = days.get(d.day) ?? { day: d.day, services: 0, products: 0 };
    cur.products = Number(d.revenue);
    days.set(d.day, cur);
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}
