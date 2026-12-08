import Link from "next/link";
import { Plus, Wrench } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/require-staff";
import { formatBRL } from "@/lib/format";
import { fmtDay, todayISO } from "@/lib/dates";
import { listServiceOrders, loadTeam, parseOsFilters, type OsFilters } from "@/lib/repair/data";
import { STATUSES, STATUS_SHORT, isOpen } from "@/lib/repair/status";
import { PageHeader } from "@/components/admin/page-header";
import { StatusBadge } from "@/components/repair/status-badge";

export const dynamic = "force-dynamic";

function href(f: OsFilters, patch: Partial<OsFilters>) {
  const n = { ...f, ...patch };
  const qs = new URLSearchParams();
  if (n.status !== "open") qs.set("status", n.status);
  if (n.q) qs.set("q", n.q);
  if (n.tecnico) qs.set("tecnico", n.tecnico);
  if (n.atrasadas) qs.set("atrasadas", "1");
  const s = qs.toString();
  return s ? `/admin/os?${s}` : "/admin/os";
}

export default async function ServiceOrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const profile = await requireStaff();
  const f = parseOsFilters(await searchParams);
  const supabase = await createClient();
  const [{ rows, error }, team] = await Promise.all([listServiceOrders(supabase, f), loadTeam(supabase, profile.store_id)]);
  const techs = team.filter((t) => ["technician", "admin", "manager"].includes(t.role));
  const techName = new Map(team.map((t) => [t.id, t.full_name]));
  const today = todayISO();
  const canCreate = profile.role !== "technician";

  const chip = (label: string, on: boolean, to: string) => (
    <Link key={label} href={to} className={`adm-chip whitespace-nowrap ${on ? "!bg-accent !text-accent-ink" : ""}`} aria-current={on ? "true" : undefined}>{label}</Link>
  );

  return (
    <div className="space-y-5">
      <PageHeader title="Ordens de serviço" subtitle="Acompanhe cada aparelho da entrada à entrega."
        actions={canCreate ? <Link href="/admin/os/nova" className="adm-btn adm-btn-primary"><Plus size={16} /> Nova OS</Link> : undefined} />

      <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
        <div className="flex w-max gap-2">
          {chip("Em aberto", f.status === "open", href(f, { status: "open" }))}
          {chip("Todas", f.status === "all", href(f, { status: "all" }))}
          {STATUSES.map((s) => chip(STATUS_SHORT[s], f.status === s, href(f, { status: s })))}
        </div>
      </div>

      <form method="get" className="adm-card grid grid-cols-2 gap-3 p-4 lg:grid-cols-4">
        {f.status !== "open" && <input type="hidden" name="status" value={f.status} />}
        <label className="col-span-2 text-xs font-medium text-muted">Buscar por nº da OS, cliente ou telefone
          <input name="q" defaultValue={f.q} maxLength={60} placeholder="Ex.: OS-0012, Maria, 11 98888-7777" className="adm-input mt-1" />
        </label>
        <label className="text-xs font-medium text-muted">Técnico
          <select name="tecnico" defaultValue={f.tecnico} className="adm-input mt-1">
            <option value="">Todos</option>
            {techs.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
          </select>
        </label>
        <label className="flex items-end gap-2 pb-2 text-sm font-medium text-ink">
          <input type="checkbox" name="atrasadas" value="1" defaultChecked={f.atrasadas} className="size-5 accent-[var(--accent)]" /> Só atrasadas
        </label>
        <button className="adm-btn adm-btn-primary col-span-2 lg:col-span-4">Filtrar</button>
      </form>

      {error ? (
        <p role="alert" className="rounded-xl bg-bad/15 p-4 text-sm font-semibold text-bad">Não foi possível carregar as ordens de serviço. Tente novamente.</p>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line p-10 text-center">
          <Wrench className="mx-auto text-muted" size={32} />
          <p className="mt-3 font-semibold text-ink">Nenhuma ordem de serviço encontrada</p>
          <p className="text-sm text-muted">Ajuste os filtros{canCreate ? " ou abra uma nova OS." : "."}</p>
        </div>
      ) : (
        <>
          <ul className="space-y-3 md:hidden">
            {rows.map((o) => {
              const late = o.estimated_completion_at && o.estimated_completion_at < today && isOpen(o.status) && o.status !== "completed";
              return (
                <li key={o.id}>
                  <Link href={`/admin/os/${o.id}`} className="adm-card block space-y-2 p-4 transition active:scale-[0.99]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-lg font-black text-ink">{o.code}</span>
                      <StatusBadge status={o.status} short />
                    </div>
                    <p className="font-semibold text-ink">{o.customers?.name ?? "—"} <span className="font-normal text-muted">· {o.devices ? `${o.devices.brand} ${o.devices.model}` : "—"}</span></p>
                    <p className="line-clamp-2 text-sm text-muted">{o.reported_problem}</p>
                    <div className="flex items-center justify-between text-xs text-muted">
                      <span className={late ? "font-bold text-bad" : ""}>{o.estimated_completion_at ? `${late ? "Atrasada · " : "Previsão "}${fmtDay(o.estimated_completion_at)}` : "Sem previsão"}</span>
                      <span className="font-bold text-ink">{formatBRL(Number(o.total))}</span>
                    </div>
                    {o.source === "site" && <span className="adm-badge bg-accent/15 text-accent">Solicitação pelo site</span>}
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="hidden overflow-x-auto rounded-xl border border-line md:block">
            <table className="adm-table">
              <thead><tr><th>OS</th><th>Cliente</th><th>Aparelho</th><th>Problema</th><th>Status</th><th>Técnico</th><th>Previsão</th><th className="text-right">Total</th></tr></thead>
              <tbody>
                {rows.map((o) => {
                  const late = o.estimated_completion_at && o.estimated_completion_at < today && isOpen(o.status) && o.status !== "completed";
                  return (
                    <tr key={o.id}>
                      <td className="whitespace-nowrap"><Link href={`/admin/os/${o.id}`} className="font-black text-accent underline-offset-4 hover:underline">{o.code}</Link>{o.source === "site" && <span className="adm-badge ml-2 bg-accent/15 text-accent">Site</span>}</td>
                      <td className="font-semibold">{o.customers?.name ?? "—"}</td>
                      <td className="whitespace-nowrap">{o.devices ? `${o.devices.brand} ${o.devices.model}` : "—"}</td>
                      <td className="max-w-xs"><span className="line-clamp-1 text-muted">{o.reported_problem}</span></td>
                      <td><StatusBadge status={o.status} short /></td>
                      <td className="whitespace-nowrap text-muted">{o.technician_id ? techName.get(o.technician_id) ?? "—" : "—"}</td>
                      <td className={`whitespace-nowrap ${late ? "font-bold text-bad" : "text-muted"}`}>{o.estimated_completion_at ? fmtDay(o.estimated_completion_at) : "—"}{late ? " ⚠" : ""}</td>
                      <td className="text-right font-bold">{formatBRL(Number(o.total))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted">{rows.length} {rows.length === 1 ? "ordem" : "ordens"} (máximo de 200 por consulta).</p>
        </>
      )}
    </div>
  );
}
