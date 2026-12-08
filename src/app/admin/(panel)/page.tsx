import Link from "next/link";
import { Suspense } from "react";
import { CalendarClock, CheckCircle2, Clock, PackageMinus, PackageX, Smartphone, Timer, TrendingUp, Truck, Wallet, Wrench } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatBRL } from "@/lib/format";
import { fmtDay } from "@/lib/dates";
import { getDashboard, parseDashboardRange } from "@/lib/admin/dashboard";
import { mergeDaily, mergePayments, type RepairDashboard } from "@/lib/repair/dashboard";
import { STATUS_LABEL } from "@/lib/repair/status";
import { requireRole } from "@/lib/auth/require-staff";
import { PageHeader } from "@/components/admin/page-header";
import { PeriodPresets } from "@/components/admin/period-presets";
import { RankedBars } from "@/components/admin/ranked-bars";
import { PaymentsChart } from "@/components/admin/dashboard-charts";
import { OsFlowChart, RevenueStackChart } from "@/components/repair/dashboard-charts";
import { MetricValue } from "@/components/admin/metric-value";
import { Movements } from "@/components/admin/cash-movements";
import { Delta, Kpi, Panel } from "@/components/admin/dashboard-kit";
import { StatusBadge } from "@/components/repair/status-badge";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireRole(["admin", "manager", "staff"]); // técnico usa a lista de OS; o banco também recusa o financeiro
  const sp = await searchParams;
  const { de, ate, prevDe, prevAte } = parseDashboardRange(sp);
  const supabase = await createClient();

  const [cur, prev, prod, prodPrev, alerts] = await Promise.all([
    supabase.rpc("repair_dashboard", { p_from: de, p_to: ate }),
    supabase.rpc("repair_dashboard", { p_from: prevDe, p_to: prevAte }),
    getDashboard(supabase, de, ate),          // vendas de produtos (função já existente da loja, sem alterações)
    getDashboard(supabase, prevDe, prevAte),
    supabase.rpc("repair_stock_alerts", { p_kind: "internal" }),   // componentes de uso interno a repor (0021)
  ]);
  const partsToRestock = alerts.error ? null : ((alerts.data ?? []) as unknown[]).length;
  const r = (cur.data as RepairDashboard | null) ?? null;
  const rp = (prev.data as RepairDashboard | null) ?? null;
  const p = prod.data;
  const pp = prodPrev.data;
  const err = cur.error ?? prod.error;

  const servicesRev = Number(r?.services_revenue ?? 0);
  const productsRev = Number(p?.revenue ?? 0);
  const total = servicesRev + productsRev;
  const byStatus = new Map((r?.by_status ?? []).map((x) => [x.status, Number(x.count)]));
  const count = (s: keyof typeof STATUS_LABEL) => byStatus.get(s) ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" subtitle="Ordens de serviço, faturamento e estoque, com dados reais do banco." />

      {err && (
        <p role="alert" className="rounded-xl bg-bad/15 p-4 text-sm font-medium text-bad">
          Não foi possível carregar os indicadores. Tente novamente; se persistir, confira se todas as migrações do banco foram aplicadas.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="adm-hero adm-fit-box p-5">
          <p className="flex items-center gap-2 text-sm font-semibold opacity-90"><TrendingUp size={16} /> Faturamento no período</p>
          <MetricValue text={formatBRL(total)} className="mt-2 [--fit-max:2.25rem]" />
          <p className="mt-1 text-sm opacity-90">{formatBRL(servicesRev)} em serviços · {formatBRL(productsRev)} em produtos</p>
        </div>
        <Link href="/admin/os" className="adm-hero adm-fit-box block p-5 transition active:scale-[0.99]">
          <p className="flex items-center gap-2 text-sm font-semibold opacity-90"><Wrench size={16} /> Ordens de serviço em aberto</p>
          <MetricValue text={String(r?.open_count ?? 0)} className="mt-2 [--fit-max:2.25rem]" />
          <p className="mt-1 text-sm opacity-90">{r?.late_count ?? 0} {(r?.late_count ?? 0) === 1 ? "atrasada" : "atrasadas"} · {count("awaiting_evaluation")} aguardando avaliação</p>
        </Link>
      </div>

      <section className="adm-card space-y-4 p-4 sm:p-5" aria-label="Filtro de período">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-bold text-ink">Período analisado</h2>
          <p className="text-xs text-muted">{fmtDay(de)} a {fmtDay(ate)} · comparado com {fmtDay(prevDe)} a {fmtDay(prevAte)}</p>
        </div>
        <PeriodPresets basePath="/admin" current={{ de, ate }} />
        <form method="get" className="grid grid-cols-2 gap-3 sm:flex sm:items-end">
          <label className="text-xs font-medium text-muted">De<input type="date" name="de" defaultValue={de} className="adm-input mt-1" /></label>
          <label className="text-xs font-medium text-muted">Até<input type="date" name="ate" defaultValue={ate} className="adm-input mt-1" /></label>
          <button className="adm-btn adm-btn-primary col-span-2 sm:col-span-1">Aplicar período</button>
        </form>
      </section>

      <section aria-label="Ordens de serviço" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Kpi label="OS em aberto" value={String(r?.open_count ?? 0)} icon={Wrench} href="/admin/os" sub="agora" />
        <Kpi label="OS atrasadas" value={String(r?.late_count ?? 0)} icon={CalendarClock} tone={(r?.late_count ?? 0) > 0 ? "bad" : "good"} href="/admin/os?atrasadas=1" sub="previsão vencida" />
        <Kpi label="Aguardando aprovação" value={String(count("awaiting_approval"))} icon={Clock} tone="warn" href="/admin/os?status=awaiting_approval" sub="orçamento enviado" />
        <Kpi label="Aguardando peças" value={String(count("awaiting_parts"))} icon={Truck} tone="warn" href="/admin/os?status=awaiting_parts" sub="parado por falta de peça" />
        <Kpi label="Concluídas" value={String(r?.completed_in_period ?? 0)} icon={CheckCircle2} tone="good" delta={<Delta cur={r?.completed_in_period ?? 0} prev={rp?.completed_in_period ?? 0} />} sub="no período" />
        <Kpi label="Entregues" value={String(r?.delivered_in_period ?? 0)} icon={Smartphone} delta={<Delta cur={r?.delivered_in_period ?? 0} prev={rp?.delivered_in_period ?? 0} />} sub="no período" />
        <Kpi label="Ticket médio (OS)" value={formatBRL(Number(r?.avg_ticket ?? 0))} icon={Wallet} delta={<Delta cur={Number(r?.avg_ticket ?? 0)} prev={Number(rp?.avg_ticket ?? 0)} />} sub="por OS entregue" />
        <Kpi label="Tempo médio" value={`${String(r?.avg_days_to_complete ?? 0).replace(".", ",")} dias`} icon={Timer} sub="da abertura à conclusão" />
        <Kpi label="Serviços" value={formatBRL(servicesRev)} icon={Wrench} tone="good" delta={<Delta cur={servicesRev} prev={Number(rp?.services_revenue ?? 0)} />} sub="recebido no período" />
        <Kpi label="Produtos" value={formatBRL(productsRev)} icon={TrendingUp} tone="good" delta={<Delta cur={productsRev} prev={Number(pp?.revenue ?? 0)} />} sub="vendas líquidas" />
        {partsToRestock !== null && <Kpi label="Peças a repor" value={String(partsToRestock)} icon={Wrench} tone={partsToRestock > 0 ? "warn" : undefined} href="/admin/estoque?tipo=interno&nivel=baixo" sub="uso interno, no mínimo ou abaixo" />}
        <Kpi label="Produtos com estoque baixo" value={String(r?.low_stock ?? 0)} icon={PackageMinus} tone="warn" href="/admin/estoque?nivel=baixo" sub="à venda" />
        <Kpi label="Produtos esgotados" value={String(r?.out_of_stock ?? 0)} icon={PackageX} tone="bad" href="/admin/estoque?nivel=zerado" sub="à venda, sem estoque" />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Faturamento por dia" hint="Serviços (OS) e produtos (vendas)"><RevenueStackChart data={mergeDaily((r?.daily ?? []).map((d) => ({ day: d.day, revenue: d.revenue })), p?.daily ?? [])} /></Panel>
        <Panel title="Ordens abertas × concluídas" hint="Movimento diário da oficina"><OsFlowChart data={(r?.daily ?? []).map((d) => ({ day: d.day, opened: d.opened, completed: d.completed }))} /></Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="OS por status" hint="Situação atual de todas as ordens">
          <RankedBars color="var(--c1)" empty="Nenhuma ordem de serviço ainda."
            items={(r?.by_status ?? []).filter((x) => Number(x.count) > 0).sort((a, b) => b.count - a.count).map((x) => ({ name: STATUS_LABEL[x.status], value: Number(x.count), label: String(x.count) }))} />
        </Panel>
        <Panel title="Serviços mais realizados" hint="Por faturamento, nas OS concluídas do período">
          <RankedBars color="var(--c2)" empty="Sem serviços concluídos no período."
            items={(r?.top_services ?? []).map((i) => ({ name: i.name, value: Number(i.revenue), label: formatBRL(Number(i.revenue)), sub: `${i.qty} un.` }))} />
        </Panel>
        <Panel title="Formas de pagamento" hint="Serviços e produtos juntos">
          <PaymentsChart data={mergePayments(r?.payments ?? [], p?.payments ?? [])} />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="OS atrasadas" hint="Previsão de conclusão vencida (as 5 mais antigas)">
          {(r?.late_orders ?? []).length === 0 ? (
            <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">Nenhuma OS atrasada. Bom trabalho!</p>
          ) : (
            <ul className="divide-y divide-line">
              {r!.late_orders.map((o) => (
                <li key={o.id}>
                  <Link href={`/admin/os/${o.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 transition hover:bg-surface-2">
                    <span className="min-w-0"><span className="font-bold text-ink">{o.code}</span> <span className="text-sm text-muted">· {o.customer} · {o.device}</span></span>
                    <span className="flex items-center gap-2 text-xs text-muted">previsto {fmtDay(o.estimated_completion_at)} <StatusBadge status={o.status} short /></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Produtos mais vendidos" hint="Vendas de produtos no período">
          <RankedBars color="var(--c3)" empty="Sem vendas de produtos no período."
            items={(p?.top_products ?? []).map((i) => ({ name: i.name, value: Number(i.revenue), label: formatBRL(Number(i.revenue)), sub: `${i.qty} un.` }))} />
        </Panel>
      </div>

      <Suspense fallback={<div className="adm-card h-16 animate-pulse" aria-hidden="true" />}>
        <Movements supabase={supabase} de={de} ate={ate} />
      </Suspense>
    </div>
  );
}
