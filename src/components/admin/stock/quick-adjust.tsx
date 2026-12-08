"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/security/errors";

/**
 * Entrada/saída rápida de estoque (compra recebida, perda, contagem). Usa adjust_stock: registra no histórico com o
 * motivo e o autor. A baixa por uso em reparo NÃO passa por aqui: acontece sozinha ao concluir a OS.
 */
export function QuickAdjust({ variantId, stock, name }: { variantId: string; stock: number; name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState<null | "add" | "remove" | "set">(null);
  const [qty, setQty] = useState("1");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function apply() {
    if (!open || busy) return;
    const n = Number(qty);
    if (!Number.isInteger(n) || n < (open === "set" ? 0 : 1) || n > 1000000) { setError("Quantidade inválida."); return; }
    setBusy(true); setError(null);
    const { error: err } = await createClient().rpc("adjust_stock", { p_variant_id: variantId, p_mode: open, p_quantity: n, p_reason: reason.trim() || null });
    setBusy(false);
    if (err) { setError(friendlyError(err)); return; }
    setOpen(null); setQty("1"); setReason("");
    router.refresh();
  }

  if (!open) {
    return (
      <div className="flex flex-wrap gap-2" aria-label={`Ajustar estoque de ${name}`}>
        <button type="button" onClick={() => setOpen("add")} className="adm-btn min-h-10 px-3"><Plus size={15} /> Entrada</button>
        <button type="button" onClick={() => setOpen("remove")} disabled={stock === 0} className="adm-btn min-h-10 px-3"><Minus size={15} /> Saída</button>
        <button type="button" onClick={() => { setOpen("set"); setQty(String(stock)); }} className="adm-btn min-h-10 px-3">Contagem</button>
      </div>
    );
  }
  const title = open === "add" ? "Entrada (compra/devolução)" : open === "remove" ? "Saída manual (perda/defeito)" : "Contagem: quantidade real na prateleira";
  return (
    <div className="w-full space-y-2 rounded-xl border border-line bg-surface p-3">
      <p className="text-xs font-bold text-ink">{title}</p>
      <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2">
        <input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} aria-label="Quantidade" className="adm-input text-center" />
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder={open === "add" ? "Ex.: NF 1234 – Fornecedor X" : "Motivo (opcional)"} aria-label="Motivo" className="adm-input" />
      </div>
      {error && <p role="alert" className="text-xs font-semibold text-bad">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => { setOpen(null); setError(null); }} className="adm-btn min-h-10 flex-1">Cancelar</button>
        <button type="button" onClick={() => void apply()} disabled={busy} className="adm-btn adm-btn-primary min-h-10 flex-1">{busy ? "Salvando..." : "Confirmar"}</button>
      </div>
    </div>
  );
}
