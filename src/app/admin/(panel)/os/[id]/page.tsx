import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MessageCircle, Printer } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/require-staff";
import { fmtDateTime, fmtDay } from "@/lib/dates";
import { whatsappHref } from "@/lib/security/urls";
import { normalizeWhatsApp } from "@/lib/whatsapp";
import { loadCatalog } from "@/lib/admin/catalog";
import { getServiceOrder, loadPaymentMethods, loadServiceCatalog, loadTeam } from "@/lib/repair/data";
import { StatusBadge } from "@/components/repair/status-badge";
import { OsInfoForm } from "@/components/repair/os-info-form";
import { OsItemsEditor } from "@/components/repair/os-items-editor";
import { OsActions } from "@/components/repair/os-actions";
import { OsPayments } from "@/components/repair/os-payments";
import { OsTimeline } from "@/components/repair/os-timeline";

export const dynamic = "force-dynamic";

export default async function ServiceOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const profile = await requireStaff();
  const { id } = await params;
  const supabase = await createClient();
  const { order } = await getServiceOrder(supabase, id);
  if (!order) notFound();

  const technician = profile.role === "technician";
  const [team, methods, services, { catalog }] = await Promise.all([
    loadTeam(supabase, profile.store_id), loadPaymentMethods(supabase), loadServiceCatalog(supabase, true), loadCatalog(supabase),
  ]);
  const techs = team.filter((t) => ["technician", "admin", "manager"].includes(t.role));
  const names = Object.fromEntries(team.map((t) => [t.id, t.full_name]));
  const wa = whatsappHref(normalizeWhatsApp(order.customers?.phone));
  // os formulários recomeçam com os dados novos sempre que algo muda na OS (após salvar ou mudar status)
  const stamp = `${order.id}-${order.updated_at}-${order.service_order_items.length}-${order.service_order_events.length}-${order.service_order_payments.length}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/admin/os" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-ink"><ArrowLeft size={16} /> Ordens de serviço</Link>
        <Link href={`/admin/os/${order.id}/imprimir`} target="_blank" className="adm-btn"><Printer size={16} /> Imprimir comprovante</Link>
      </div>

      {/* Cabeçalho da OS */}
      <section className="adm-card space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-black tracking-tight text-ink sm:text-3xl">{order.code}</h1>
          <StatusBadge status={order.status} />
          {order.source === "site" && <span className="adm-badge bg-accent/15 text-accent">Solicitação pelo site</span>}
          {order.parent_service_order_id && <Link href={`/admin/os/${order.parent_service_order_id}`} className="adm-badge bg-warn/15 text-warn underline-offset-2 hover:underline">Retorno em garantia</Link>}
        </div>
        <div className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wide text-muted">Cliente</p>
            <p className="font-bold text-ink">{order.customers?.name ?? "—"}</p>
            <p className="text-muted">{order.customers?.phone}</p>
            {order.customers?.email && <p className="break-all text-muted">{order.customers.email}</p>}
            {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1.5 font-semibold text-accent underline-offset-4 hover:underline"><MessageCircle size={14} /> WhatsApp</a>}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wide text-muted">Aparelho</p>
            <p className="font-bold text-ink">{order.devices ? `${order.devices.brand} ${order.devices.model}` : "—"}</p>
            {order.devices?.color && <p className="text-muted">Cor: {order.devices.color}</p>}
            {order.devices?.imei && <p className="break-all text-muted">IMEI/série: {order.devices.imei}</p>}
            {order.devices?.accessories && <p className="text-muted">Acessórios: {order.devices.accessories}</p>}
          </div>
          <dl className="space-y-0.5 text-muted">
            <p className="text-xs font-bold uppercase tracking-wide">Datas</p>
            <div className="flex justify-between gap-3"><dt>Aberta</dt><dd className="text-ink">{fmtDateTime(order.opened_at)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Previsão</dt><dd className="text-ink">{order.estimated_completion_at ? fmtDay(order.estimated_completion_at) : "—"}</dd></div>
            {order.completed_at && <div className="flex justify-between gap-3"><dt>Concluída</dt><dd className="text-ink">{fmtDateTime(order.completed_at)}</dd></div>}
            {order.delivered_at && <div className="flex justify-between gap-3"><dt>Entregue</dt><dd className="text-ink">{fmtDateTime(order.delivered_at)}</dd></div>}
            {order.warranty_until && <div className="flex justify-between gap-3"><dt>Garantia até</dt><dd className="text-ink">{fmtDay(order.warranty_until)}</dd></div>}
            {order.technician_id && <div className="flex justify-between gap-3"><dt>Técnico</dt><dd className="text-ink">{names[order.technician_id] ?? "—"}</dd></div>}
          </dl>
        </div>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-5">
          <OsInfoForm key={`info-${stamp}`} order={order} team={techs} role={profile.role} />
          <OsItemsEditor key={`items-${stamp}`} order={order} parts={catalog} services={services} />
        </div>
        <div className="min-w-0 space-y-5">
          <OsActions key={`act-${stamp}`} order={order} role={profile.role} />
          {!technician && <OsPayments key={`pay-${stamp}`} order={order} methods={methods} role={profile.role} />}
          <OsTimeline key={`tl-${stamp}`} order={order} names={names} />
        </div>
      </div>
    </div>
  );
}
