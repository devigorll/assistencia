import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MessageCircle, Plus } from "lucide-react";
import { requireRole } from "@/lib/auth/require-staff";
import { createClient } from "@/lib/supabase/server";
import { formatBRL } from "@/lib/format";
import { fmtDay } from "@/lib/dates";
import { isUuid } from "@/lib/repair/data";
import { whatsappHref } from "@/lib/security/urls";
import { normalizeWhatsApp } from "@/lib/whatsapp";
import type { ServiceStatus } from "@/lib/repair/status";
import { StatusBadge } from "@/components/repair/status-badge";
import { CustomerForm } from "@/components/repair/customer-form";

export const dynamic = "force-dynamic";

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(["admin", "manager", "staff"]);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const { data: c } = await supabase.from("customers").select("id, name, phone, email, document, notes").eq("id", id).maybeSingle();
  if (!c) notFound();
  const [{ data: devices }, { data: orders }] = await Promise.all([
    supabase.from("devices").select("id, brand, model, color, imei").eq("customer_id", id).order("created_at", { ascending: false }),
    supabase.from("service_orders").select("id, code, status, total, opened_at, reported_problem").eq("customer_id", id).order("opened_at", { ascending: false }).limit(50),
  ]);
  const wa = whatsappHref(normalizeWhatsApp(c.phone));
  const os = (orders ?? []) as { id: string; code: string; status: ServiceStatus; total: number; opened_at: string; reported_problem: string }[];

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link href="/admin/clientes" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-ink"><ArrowLeft size={16} /> Clientes</Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="min-w-0 break-words text-2xl font-black tracking-tight text-ink sm:text-3xl">{c.name}</h1>
        <div className="flex gap-2">
          {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="adm-btn"><MessageCircle size={16} /> WhatsApp</a>}
          <Link href="/admin/os/nova" className="adm-btn adm-btn-primary"><Plus size={16} /> Nova OS</Link>
        </div>
      </div>
      <CustomerForm initial={{ id: c.id, name: c.name, phone: c.phone, email: c.email, document: c.document, notes: c.notes }} />

      <section className="adm-card space-y-3 p-4 sm:p-5">
        <h2 className="text-base font-bold text-ink">Aparelhos</h2>
        {(devices ?? []).length === 0 ? <p className="text-sm text-muted">Nenhum aparelho cadastrado.</p> : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {(devices ?? []).map((d) => <li key={d.id} className="rounded-xl bg-surface-2 p-3 text-sm"><p className="font-bold text-ink">{d.brand} {d.model}</p><p className="break-all text-muted">{[d.color, d.imei && `IMEI ${d.imei}`].filter(Boolean).join(" · ") || "—"}</p></li>)}
          </ul>
        )}
      </section>

      <section className="adm-card space-y-3 p-4 sm:p-5">
        <h2 className="text-base font-bold text-ink">Histórico de ordens de serviço</h2>
        {os.length === 0 ? <p className="text-sm text-muted">Nenhuma ordem de serviço ainda.</p> : (
          <ul className="divide-y divide-line">
            {os.map((o) => (
              <li key={o.id}><Link href={`/admin/os/${o.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 transition hover:bg-surface-2">
                <span className="min-w-0"><span className="font-black text-accent">{o.code}</span> <span className="text-sm text-muted">· {fmtDay(o.opened_at.slice(0, 10))} · {o.reported_problem.slice(0, 60)}</span></span>
                <span className="flex items-center gap-3"><span className="text-sm font-bold text-ink">{formatBRL(Number(o.total))}</span><StatusBadge status={o.status} short /></span>
              </Link></li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
