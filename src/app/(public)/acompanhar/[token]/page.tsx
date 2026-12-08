import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Check, MessageCircle } from "lucide-react";
import { createPublicClient } from "@/lib/supabase/public";
import { getStore } from "@/lib/catalog";
import { extractToken } from "@/lib/repair/public";
import { formatBRL } from "@/lib/format";
import { fmtDateTime, fmtDay } from "@/lib/dates";
import { normalizeWhatsApp } from "@/lib/whatsapp";
import { whatsappHref } from "@/lib/security/urls";
import { PROGRESS_STEPS, STATUS_CUSTOMER_TEXT, STATUS_LABEL, STATUS_SHORT, isServiceStatus, progressIndex, type ServiceStatus } from "@/lib/repair/status";
import { BudgetActions } from "@/components/shop/budget-actions";

export const dynamic = "force-dynamic";
// Página privada do cliente: nunca indexar
export const metadata: Metadata = { title: "Andamento da ordem de serviço", robots: { index: false, follow: false } };

type Tracking = {
  code: string; status: ServiceStatus; device: { brand: string; model: string };
  opened_at: string; estimated_completion_at: string | null; completed_at: string | null; delivered_at: string | null; warranty_until: string | null;
  can_respond: boolean;
  budget: { total: number; approved: boolean; items: { description: string; quantity: number; subtotal: number }[] } | null;
  events: { at: string; status: string | null; message: string | null }[];
};

export default async function TrackingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token: raw } = await params;
  const token = raw.length === 36 ? extractToken(raw) : null;
  if (!token) notFound();

  const { data, error } = await createPublicClient().rpc("track_service_order", { p_token: token });
  if (error) {
    return (
      <div className="sh-wrap max-w-xl py-24 text-center">
        <h1 className="sh-display text-3xl">Não foi possível consultar agora</h1>
        <p className="mt-3 text-muted">Aguarde alguns minutos e tente de novo.</p>
      </div>
    );
  }
  const t = data as Tracking | null;
  if (!t || !isServiceStatus(t.status)) notFound();

  const store = await getStore();
  const wa = whatsappHref(normalizeWhatsApp(store.whatsapp));
  const idx = progressIndex(t.status);
  const cancelled = t.status === "cancelled";

  return (
    <div className="sh-wrap max-w-3xl space-y-6 pb-6 pt-10 sm:pt-14">
      <div>
        <p className="sh-eyebrow mb-1">Ordem de serviço</p>
        <h1 className="sh-display text-4xl sm:text-5xl">{t.code}</h1>
        <p className="mt-1 text-lg text-muted">{t.device.brand} {t.device.model}</p>
      </div>

      <div className="rounded-2xl bg-accent p-5 text-accent-ink sm:p-6">
        <p className="text-sm font-semibold opacity-90">Situação atual</p>
        <p className="sh-display text-2xl sm:text-3xl">{STATUS_LABEL[t.status]}</p>
        <p className="mt-1 opacity-90">{STATUS_CUSTOMER_TEXT[t.status]}</p>
      </div>

      {!cancelled && (
        <ol className="grid grid-cols-6 gap-1" aria-label="Etapas do atendimento">
          {PROGRESS_STEPS.map((s, i) => {
            const done = i < idx || (i === idx && t.status === "delivered");
            const current = i === idx && t.status !== "delivered";
            return (
              <li key={s} className="flex min-w-0 flex-col items-center gap-1.5 text-center" aria-current={current ? "step" : undefined}>
                <span className={`grid size-8 place-items-center rounded-full border-2 text-xs font-bold ${done ? "border-accent bg-accent text-accent-ink" : current ? "border-accent text-accent" : "border-line text-muted"}`}>{done ? <Check size={14} /> : i + 1}</span>
                <span className={`break-words text-[11px] leading-tight sm:text-xs ${current ? "font-bold text-ink" : "text-muted"}`}>{STATUS_SHORT[s]}</span>
              </li>
            );
          })}
        </ol>
      )}

      <dl className="grid gap-3 rounded-2xl border border-line p-5 text-sm sm:grid-cols-2">
        <div className="flex justify-between gap-3"><dt className="text-muted">Aberta em</dt><dd className="font-semibold">{fmtDateTime(t.opened_at)}</dd></div>
        {t.estimated_completion_at && <div className="flex justify-between gap-3"><dt className="text-muted">Previsão</dt><dd className="font-semibold">{fmtDay(t.estimated_completion_at)}</dd></div>}
        {t.completed_at && <div className="flex justify-between gap-3"><dt className="text-muted">Concluída em</dt><dd className="font-semibold">{fmtDateTime(t.completed_at)}</dd></div>}
        {t.delivered_at && <div className="flex justify-between gap-3"><dt className="text-muted">Entregue em</dt><dd className="font-semibold">{fmtDateTime(t.delivered_at)}</dd></div>}
        {t.warranty_until && <div className="flex justify-between gap-3"><dt className="text-muted">Garantia até</dt><dd className="font-semibold">{fmtDay(t.warranty_until)}</dd></div>}
      </dl>

      {t.budget && (
        <section className="space-y-4 rounded-2xl border border-line p-5" aria-label="Orçamento">
          <h2 className="text-xl font-bold">Orçamento</h2>
          {t.budget.items.length > 0 ? (
            <ul className="divide-y divide-line text-sm">
              {t.budget.items.map((i, n) => <li key={n} className="flex justify-between gap-3 py-2"><span className="min-w-0">{i.description}{i.quantity > 1 ? ` × ${i.quantity}` : ""}</span><span className="shrink-0 font-semibold">{formatBRL(Number(i.subtotal))}</span></li>)}
            </ul>
          ) : <p className="text-sm text-muted">O orçamento ainda está sendo montado.</p>}
          <p className="flex items-baseline justify-between border-t border-line pt-3"><span className="font-bold">Total</span><span className="text-2xl font-black">{formatBRL(Number(t.budget.total))}</span></p>
          {t.can_respond ? <BudgetActions token={token} /> : t.budget.approved ? <p className="rounded-xl bg-surface-2 p-3 text-sm font-semibold">✔ Orçamento aprovado.</p> : null}
        </section>
      )}

      {t.events.length > 0 && (
        <section aria-label="Histórico">
          <h2 className="mb-3 text-xl font-bold">Histórico</h2>
          <ol className="space-y-3 border-l-2 border-line pl-4">
            {[...t.events].reverse().map((e, i) => (
              <li key={i} className="relative">
                <span className="absolute -left-[1.4rem] top-1.5 size-2.5 rounded-full bg-accent" aria-hidden="true" />
                <p className="text-sm font-semibold">{e.status && isServiceStatus(e.status) ? STATUS_LABEL[e.status] : e.message}</p>
                {e.status && e.message && <p className="text-sm text-muted">{e.message}</p>}
                <p className="text-xs text-muted">{fmtDateTime(e.at)}</p>
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="flex flex-wrap gap-2 pb-2">
        {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="sh-btn sh-btn-outline"><MessageCircle size={16} /> Falar com a assistência</a>}
        <Link href="/" className="sh-btn sh-btn-outline">Voltar ao site</Link>
      </div>
    </div>
  );
}
