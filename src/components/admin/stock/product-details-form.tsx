"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/security/errors";
import { formatBRL } from "@/lib/format";
import { parseCost, type StockDetails } from "@/lib/admin/stock";

const lbl = "block text-xs font-medium text-muted";

/** Dados internos de um produto de venda: custo, fornecedor e observações. Nunca aparecem no site. */
export function ProductDetailsForm({ productId, details, salePrice }: { productId: string; details: StockDetails | null; salePrice: number }) {
  const router = useRouter();
  const [cost, setCost] = useState(details?.cost_price != null ? Number(details.cost_price).toFixed(2).replace(".", ",") : "");
  const [supplier, setSupplier] = useState(details?.supplier ?? "");
  const [notes, setNotes] = useState(details?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const c = parseCost(cost);
  const margin = c && c > 0 && Number.isFinite(c) ? ((salePrice / c - 1) * 100) : null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (Number.isNaN(c)) { setMsg({ ok: false, text: "Custo inválido. Use, por exemplo, 18,00." }); return; }
    setBusy(true); setMsg(null);
    const { error } = await createClient().rpc("repair_set_product_details", { p_product_id: productId, p_data: { cost_price: c === null ? "" : c, supplier, notes } });
    setBusy(false);
    if (error) { setMsg({ ok: false, text: friendlyError(error) }); return; }
    setMsg({ ok: true, text: "Dados internos salvos." });
    router.refresh();
  }

  return (
    <form onSubmit={save} className="adm-card space-y-4 p-4 sm:p-5">
      <div>
        <h2 className="text-base font-bold text-ink">Dados internos</h2>
        <p className="text-xs text-muted">Só a equipe (administração e atendimento) vê. O técnico e o site não veem.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <label className={lbl}>Preço de custo (R$)<input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="Opcional" className="adm-input mt-1" /></label>
        <div className={lbl}>Margem sobre o custo
          <p className="mt-1 flex min-h-[2.75rem] items-center text-sm font-bold text-ink">{margin === null ? "—" : `${margin.toFixed(0)}% · lucro ${formatBRL(salePrice - (c as number))}`}</p>
        </div>
        <label className={`${lbl} col-span-2 sm:col-span-1`}>Fornecedor<input maxLength={120} value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Opcional" className="adm-input mt-1" /></label>
        <label className={`${lbl} col-span-2 sm:col-span-3`}>Observações internas
          <textarea maxLength={1000} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="adm-input mt-1 !h-auto" />
        </label>
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-xl p-3 text-sm font-semibold ${msg.ok ? "bg-good/15 text-good" : "bg-bad/15 text-bad"}`}>{msg.text}</p>}
      <button type="submit" disabled={busy} className="adm-btn adm-btn-primary w-full sm:w-auto"><Save size={16} /> {busy ? "Salvando..." : "Salvar dados internos"}</button>
    </form>
  );
}
