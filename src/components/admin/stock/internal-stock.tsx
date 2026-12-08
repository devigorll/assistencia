import Link from "next/link";
import { AlertTriangle, Plus, Settings2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatBRL } from "@/lib/format";
import { addDays, todayISO } from "@/lib/dates";
import { CollapsibleSection } from "@/components/admin/collapsible-section";
import { QuickAdjust } from "@/components/admin/stock/quick-adjust";
import { componentMatches, componentStock, loadCategoriesByKind, loadComponentItems } from "@/lib/admin/stock";

type SP = Record<string, string | undefined>;
type Consumption = { product_id: string; name: string; stock_kind: string; quantity: number; os_count: number; cost_total: number };

/** Aba "Uso interno": componentes usados nos reparos. Sem preço de venda; foco em quantidade, mínimo e reposição. */
export async function InternalStock({ sp, canManageCategories }: { sp: SP; canManageCategories: boolean }) {
  const supabase = await createClient();
  const today = todayISO();
  const [{ items, error }, { cats }, cons] = await Promise.all([
    loadComponentItems(supabase),
    loadCategoriesByKind(supabase, "internal"),
    supabase.rpc("repair_parts_consumption", { p_from: addDays(today, -29), p_to: today }),
  ]);

  const nivel = sp.nivel === "baixo" || sp.nivel === "zerado" ? sp.nivel : "";
  const cat = sp.cat ?? "";
  const q = (sp.q ?? "").trim();
  const arquivados = sp.arquivados === "1";

  const active = items.filter((c) => !c.is_archived);
  const restock = active.filter((c) => componentStock(c).restock);
  const out = active.filter((c) => componentStock(c).out);
  const list = items.filter((c) => {
    if (c.is_archived !== arquivados) return false;
    if (cat && c.category_id !== cat) return false;
    if (q && !componentMatches(c, q)) return false;
    const s = componentStock(c);
    if (nivel === "baixo" && !s.restock) return false;
    if (nivel === "zerado" && !s.out) return false;
    return true;
  });
  const consumption = ((cons.data ?? []) as Consumption[]).filter((c) => c.stock_kind === "internal");
  const stockValue = active.reduce((s, c) => s + componentStock(c).total * Number(c.details?.cost_price ?? 0), 0);

  const stat = "adm-card p-4 transition active:scale-[0.98]";
  const statLbl = "text-xs font-bold uppercase tracking-wide text-muted";
  const base = (o: Record<string, string>) => {
    const p = new URLSearchParams({ tipo: "interno" });
    Object.entries({ nivel, cat, q, ...o }).forEach(([k, v]) => { if (v) p.set(k, v); });
    return `/admin/estoque?${p.toString()}`;
  };

  if (error) {
    return <p role="alert" className="rounded-xl bg-bad/15 p-4 text-sm font-medium text-bad">O estoque interno precisa da migration <code>0021_stock_kinds.sql</code> no Supabase. Depois de aplicá-la, recarregue esta página.</p>;
  }

  return (
    <div className="space-y-6">
      <section aria-label="Resumo do estoque interno" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Link href={base({ nivel: "" })} className={stat}><p className={statLbl}>Componentes</p><p className="mt-2 text-3xl font-black text-ink">{active.length}</p></Link>
        <Link href={base({ nivel: "baixo" })} className={stat}><p className={statLbl}>A repor</p><p className={`mt-2 text-3xl font-black ${restock.length ? "text-warn" : "text-ink"}`}>{restock.length}</p></Link>
        <Link href={base({ nivel: "zerado" })} className={stat}><p className={statLbl}>Zerados</p><p className={`mt-2 text-3xl font-black ${out.length ? "text-bad" : "text-ink"}`}>{out.length}</p></Link>
        <div className="adm-card p-4"><p className={statLbl}>Valor em estoque</p><p className="mt-2 text-2xl font-black text-ink">{formatBRL(stockValue)}</p><p className="text-[11px] text-muted">pelo custo cadastrado</p></div>
      </section>

      {restock.length > 0 && nivel !== "baixo" && (
        <Link href={base({ nivel: "baixo" })} className="flex items-center gap-3 rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm font-semibold text-warn">
          <AlertTriangle size={18} className="shrink-0" /> {restock.length} componente(s) no estoque mínimo ou abaixo. Ver lista de reposição
        </Link>
      )}

      <form method="get" className="adm-card grid grid-cols-2 gap-3 p-4 lg:grid-cols-5">
        <input type="hidden" name="tipo" value="interno" />
        <label className="col-span-2 text-xs font-medium text-muted">Buscar<input name="q" defaultValue={q} placeholder="Nome, modelo compatível, SKU ou fornecedor" className="adm-input mt-1" /></label>
        <label className="text-xs font-medium text-muted">Categoria
          <select name="cat" defaultValue={cat} className="adm-input mt-1"><option value="">Todas</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </label>
        <label className="text-xs font-medium text-muted">Estoque
          <select name="nivel" defaultValue={nivel} className="adm-input mt-1"><option value="">Todos</option><option value="baixo">A repor</option><option value="zerado">Zerados</option></select>
        </label>
        <div className="col-span-2 flex items-end gap-2 lg:col-span-1">
          <button className="adm-btn adm-btn-primary flex-1">Filtrar</button>
          <Link href="/admin/estoque?tipo=interno" className="adm-btn">Limpar</Link>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-ink">{arquivados ? "Componentes arquivados" : "Componentes"} <span className="font-normal text-muted">({list.length})</span></h2>
        <div className="flex flex-wrap gap-2">
          {canManageCategories && <Link href="/admin/estoque/categorias?tipo=interno" className="adm-btn min-h-10"><Settings2 size={15} /> Categorias</Link>}
          <Link href={arquivados ? "/admin/estoque?tipo=interno" : "/admin/estoque?tipo=interno&arquivados=1"} className="adm-btn min-h-10">{arquivados ? "Ver ativos" : "Arquivados"}</Link>
        </div>
      </div>

      {list.length === 0 ? (
        <div className="adm-card space-y-4 border-dashed p-10 text-center">
          <p className="text-muted">{items.length === 0 ? "Nenhum componente cadastrado ainda." : "Nenhum componente neste filtro."}</p>
          <Link href="/admin/estoque/interno/novo" className="adm-btn adm-btn-primary"><Plus size={16} /> Cadastrar componente</Link>
        </div>
      ) : (
        <ul className="grid gap-3 xl:grid-cols-2">
          {list.map((c) => {
            const s = componentStock(c);
            const v = c.product_variants.find((x) => x.is_active) ?? c.product_variants[0];
            return (
              <li key={c.id} className="adm-card space-y-3 p-4">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <Link href={`/admin/estoque/interno/${c.id}`} className="block truncate font-bold text-ink hover:underline">{c.name}</Link>
                    <p className="truncate text-xs text-muted">{[c.categories?.name ?? "Sem categoria", v?.sku].filter(Boolean).join(" · ")}</p>
                    {c.details?.compatibility && <p className="mt-1 line-clamp-2 text-xs text-ink"><span className="text-muted">Compatível:</span> {c.details.compatibility}</p>}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={`text-2xl font-black leading-none ${s.out ? "text-bad" : s.restock ? "text-warn" : "text-ink"}`}>{s.total}</p>
                    <p className="mt-1 text-[11px] text-muted">mín. {s.min}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {s.out ? <span className="adm-badge bg-bad/15 text-bad">Zerado</span> : s.restock ? <span className="adm-badge bg-warn/15 text-warn">Repor</span> : <span className="adm-badge bg-good/15 text-good">OK</span>}
                  {c.details?.supplier && <span className="adm-badge bg-surface-2 text-muted">{c.details.supplier}</span>}
                  {c.details?.cost_price != null && <span className="adm-badge bg-surface-2 text-muted">custo {formatBRL(Number(c.details.cost_price))}</span>}
                </div>
                {!c.is_archived && v && c.product_variants.length === 1 && <QuickAdjust variantId={v.id} stock={v.stock} name={c.name} />}
                {c.product_variants.length > 1 && <Link href={`/admin/estoque/interno/${c.id}`} className="text-xs font-semibold text-accent">Este item tem {c.product_variants.length} variações: ajuste na página do item</Link>}
              </li>
            );
          })}
        </ul>
      )}

      <CollapsibleSection title={<>Consumo nas ordens de serviço <span className="font-normal text-muted">(últimos 30 dias)</span></>}>
        {cons.error ? <p className="mt-3 text-sm text-muted">Relatório indisponível.</p> : consumption.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Nenhuma peça baixada por OS nos últimos 30 dias.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {consumption.map((r) => (
              <li key={r.product_id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0 truncate text-ink">{r.name}</span>
                <span className="shrink-0 text-right text-muted"><strong className="text-ink">{Number(r.quantity)}</strong> un. · {Number(r.os_count)} OS{Number(r.cost_total) > 0 ? ` · ${formatBRL(Number(r.cost_total))}` : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </CollapsibleSection>
    </div>
  );
}
