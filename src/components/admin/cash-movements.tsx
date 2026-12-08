import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatBRL } from "@/lib/format";
import { fmtDateTime, fmtDay } from "@/lib/dates";
import { ADJUST_KIND_LABEL } from "@/lib/admin/sales";
import { getMovements, type Movement } from "@/lib/admin/dashboard";
import { CollapsibleSection } from "@/components/admin/collapsible-section";

const txLabel = (m: Movement) => (m.type === "income" ? "Entrada" : ADJUST_KIND_LABEL[m.sale_adjustments?.kind ?? ""] ?? "Estorno");
const txTone = (m: Movement) => (m.type === "income" ? "bg-good/15 text-good" : "bg-warn/15 text-warn");

type Day = { day: string; revenue: number; sales: number; orders: number };

/** Resumo diário em tabela (valores exatos que o gráfico só mostra ao passar o mouse). Só dias com movimento. */
export function DailySummary({ daily }: { daily: Day[] }) {
  const rows = daily.filter((d) => d.sales > 0 || Number(d.revenue) !== 0).reverse();
  return (
    <CollapsibleSection title="Resumo diário do período">
      {rows.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">Sem movimentações no período.</p>
      ) : (
        <div className="mt-4 max-h-96 overflow-auto rounded-xl border border-line">
          <table className="adm-table">
            <thead><tr><th>Dia</th><th>Vendas</th><th className="text-right">Total</th></tr></thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.day}><td className="font-medium">{fmtDay(d.day)}</td><td>{d.sales}</td><td className="text-right font-bold">{formatBRL(Number(d.revenue))}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </CollapsibleSection>
  );
}

/** Livro-caixa do período: cada entrada, estorno e desconto retroativo (antes ficava na página Controle de caixa). */
export async function Movements({ supabase, de, ate }: { supabase: SupabaseClient; de: string; ate: string }) {
  const { data: tx, error } = await getMovements(supabase, de, ate);
  return (
    <CollapsibleSection title="Movimentações financeiras (vendas de produtos)">
      {error ? (
        <p role="alert" className="mt-4 rounded-xl bg-bad/15 p-4 text-sm font-medium text-bad">Não foi possível carregar as movimentações. Tente novamente.</p>
      ) : tx.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">Nenhuma movimentação no período.</p>
      ) : (
        <div className="mt-4">
          {/* Celular: cartões */}
          <ul className="space-y-3 md:hidden">
            {tx.map((m) => (
              <li key={m.id} className="flex items-start justify-between gap-3 rounded-xl border border-line bg-surface-2 p-4">
                <div className="min-w-0">
                  <p className="font-bold text-ink">{m.description ?? txLabel(m)}</p>
                  <p className="text-xs text-muted">{fmtDateTime(m.created_at)} · {m.payment_methods?.name ?? "—"}</p>
                  <span className={`adm-badge mt-2 ${txTone(m)}`}>{txLabel(m)}</span>
                </div>
                <p className="shrink-0 text-lg font-black text-ink">{formatBRL(Number(m.amount))}</p>
              </li>
            ))}
          </ul>
          {/* Tablet e computador: tabela */}
          <div className="hidden max-h-[28rem] overflow-auto rounded-xl border border-line md:block">
            <table className="adm-table">
              <thead><tr><th>Data</th><th>Tipo</th><th>Descrição</th><th>Pagamento</th><th className="text-right">Valor</th></tr></thead>
              <tbody>
                {tx.map((m) => (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap">{fmtDateTime(m.created_at)}</td>
                    <td><span className={`adm-badge ${txTone(m)}`}>{txLabel(m)}</span></td>
                    <td>{m.description ?? "—"}</td>
                    <td>{m.payment_methods?.name ?? "—"}</td>
                    <td className="text-right font-bold">{formatBRL(Number(m.amount))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted">
            Até as 100 movimentações mais recentes do período. Para ver todas as vendas, use o <Link href="/admin/vendas" className="font-semibold text-accent underline">Histórico de vendas</Link>.
          </p>
        </div>
      )}
    </CollapsibleSection>
  );
}
