import { fmtDateTime } from "@/lib/dates";
import { MOVEMENT_LABEL } from "@/lib/admin/products";

export type Movement = {
  id: string; type: string; quantity_before: number; quantity_change: number; quantity_after: number;
  reason: string | null; created_at: string; product_variants: { label: string; size: string; color: string } | null;
};

const mvLabel = (m: Movement) => (m.product_variants ? m.product_variants.label || [m.product_variants.color, m.product_variants.size].filter(Boolean).join(" / ") || "—" : "—");

/** Últimas movimentações de um item (entradas, saídas, ajustes, vendas e uso em OS). */
export function MovementHistory({ movements }: { movements: Movement[] }) {
  return (
      <section className="adm-card space-y-4 p-4 sm:p-5">
        <h2 className="text-base font-bold text-ink">Histórico de movimentações</h2>
        {movements.length === 0 ? <p className="text-sm text-muted">Nenhuma movimentação registrada ainda.</p> : (
          <>
            <ul className="space-y-2 md:hidden">
              {movements.map((m) => (
                <li key={m.id} className="rounded-xl border border-line bg-surface-2 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-bold text-ink">{MOVEMENT_LABEL[m.type] ?? m.type} · {mvLabel(m)}</p>
                    <p className="shrink-0 font-black text-ink">{m.quantity_change > 0 ? "+" : ""}{m.quantity_change}</p>
                  </div>
                  <p className="text-xs text-muted">{m.quantity_before} → {m.quantity_after} · {fmtDateTime(m.created_at)}{m.reason ? ` · ${m.reason}` : ""}</p>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-hidden rounded-xl border border-line md:block">
              <table className="adm-table">
                <thead><tr><th>Data</th><th>Variação</th><th>Tipo</th><th className="text-right">Antes</th><th className="text-right">Mov.</th><th className="text-right">Depois</th><th>Motivo</th></tr></thead>
                <tbody>
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td className="whitespace-nowrap">{fmtDateTime(m.created_at)}</td>
                      <td>{mvLabel(m)}</td>
                      <td>{MOVEMENT_LABEL[m.type] ?? m.type}</td>
                      <td className="text-right">{m.quantity_before}</td>
                      <td className="text-right font-bold">{m.quantity_change > 0 ? "+" : ""}{m.quantity_change}</td>
                      <td className="text-right">{m.quantity_after}</td>
                      <td className="text-muted">{m.reason ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted">Últimas 30 movimentações.</p>
          </>
        )}
      </section>
  );
}
