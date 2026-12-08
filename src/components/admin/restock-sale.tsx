"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PackageCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { PinDialog } from "./pin-dialog";
import { friendlyError } from "@/lib/security/errors";

/** Venda totalmente estornada: devolve cada item à sua variação no estoque (uma única vez). */
export function RestockSale({ saleId, code, done }: { saleId: string; code: string; done: boolean }) {
  const router = useRouter();
  const [dialog, setDialog] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function submit(pin: string) {
    setBusy(true); setError(null);
    const { data, error: err } = await createClient().rpc("restock_sale", { p_sale_id: saleId, p_pin: pin });
    setBusy(false);
    if (err) { setDialog(false); setMessage(friendlyError(err)); return; }
    const r = data as { ok: boolean; error?: string; variants?: number } | null;
    if (!r?.ok) { setError(r?.error ?? "Não foi possível devolver ao estoque."); return; }
    setDialog(false);
    setMessage(`Itens da venda ${code} devolvidos ao estoque (${r.variants} variação${r.variants === 1 ? "" : "ões"}).`);
    router.refresh();
  }

  return (
    <section className="adm-card space-y-3 p-4 sm:p-5">
      <h2 className="text-base font-bold text-ink">Estoque desta venda</h2>
      {done ? (
        <p className="flex items-center gap-2 text-sm font-semibold text-good"><PackageCheck size={18} /> Os itens já foram devolvidos ao estoque.</p>
      ) : (
        <>
          <p className="text-sm text-muted">O estorno devolve só o dinheiro. Se a mercadoria voltou para a loja, devolva as quantidades ao estoque: cada variação recebe de volta exatamente o que foi vendida dela. Só pode ser feito uma vez.</p>
          <button type="button" onClick={() => { setError(null); setDialog(true); }} className="adm-btn adm-btn-primary"><PackageCheck size={16} /> Devolver itens ao estoque</button>
        </>
      )}
      {message && <p role="status" className="rounded-xl bg-surface-2 p-3 text-sm font-semibold text-ink">{message}</p>}
      {dialog && <PinDialog title="Devolver itens ao estoque" description={`Venda ${code}. Informe o código de autorização.`} error={error} loading={busy} onCancel={() => setDialog(false)} onSubmit={submit} />}
    </section>
  );
}
