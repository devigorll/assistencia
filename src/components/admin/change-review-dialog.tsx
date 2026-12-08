"use client";

import { useEffect, useState } from "react";
import { Ban, Check, PackagePlus, Pencil, Power, Trash2 } from "lucide-react";
import type { Change } from "@/lib/admin/variants";

type Props = {
  changes: Change[];
  busy: boolean;
  error: string | null;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
  onReload: () => void;
};

const ICON = { new: PackagePlus, remove: Trash2, stock: Pencil, active: Power, info: Pencil } as const;
const REASONS = ["Reposição de estoque", "Contagem / inventário", "Correção de erro"];

/** Lista tudo o que vai mudar nas variações antes de gravar (evita alterações acidentais). */
export function ChangeReviewDialog({ changes, busy, error, onConfirm, onCancel, onReload }: Props) {
  const [reason, setReason] = useState("");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onCancel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel, busy]);

  const removes = changes.filter((c) => c.kind === "remove").length;
  const conflict = !!error && error.includes("mudou desde");

  return (
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => { if (!busy) onCancel(); }}>
      <div role="dialog" aria-modal="true" aria-label="Revisar alterações" onClick={(e) => e.stopPropagation()}
        className="adm-card flex max-h-[90dvh] w-full max-w-lg flex-col rounded-b-none sm:rounded-b-2xl">
        <div className="space-y-1 p-5 pb-3">
          <h2 className="text-lg font-bold text-ink">Revisar alterações</h2>
          <p className="text-sm text-muted">{changes.length} {changes.length === 1 ? "alteração" : "alterações"} nas variações. Confira antes de salvar.</p>
        </div>

        <ul className="flex-1 space-y-2 overflow-y-auto px-5 py-2">
          {changes.map((c, i) => {
            const Icon = ICON[c.kind];
            return (
              <li key={i} className={`flex items-start gap-3 rounded-xl border p-3 ${c.kind === "remove" ? "border-bad/40 bg-bad/10" : "border-line bg-surface-2"}`}>
                <Icon size={16} className="mt-0.5 shrink-0 text-muted" />
                <div className="min-w-0"><p className="text-sm font-bold text-ink">{c.label}</p><p className="text-sm text-muted">{c.detail}</p></div>
              </li>
            );
          })}
        </ul>

        <div className="space-y-3 p-5 pt-3">
          {removes > 0 && <p className="rounded-xl bg-warn/15 p-3 text-xs font-semibold text-warn">Variações excluídas não podem ser recuperadas. Se já foram vendidas, o sistema vai recusar: nesse caso desative-as.</p>}
          <label className="block text-xs font-medium text-muted">Motivo do ajuste de estoque <span className="font-normal">(opcional, fica no histórico)</span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} list="stock-reasons" placeholder="Ex.: Reposição de estoque" className="adm-input mt-1" />
            <datalist id="stock-reasons">{REASONS.map((r) => <option key={r} value={r} />)}</datalist>
          </label>
          {error && (
            <div role="alert" className="space-y-2 rounded-xl bg-bad/15 p-3 text-sm font-semibold text-bad">
              <p className="flex items-start gap-2"><Ban size={16} className="mt-0.5 shrink-0" />{error}</p>
              {conflict && <button type="button" onClick={onReload} className="adm-btn w-full">Recarregar valores atuais</button>}
            </div>
          )}
          <div className="flex gap-3">
            <button type="button" onClick={onCancel} disabled={busy} className="adm-btn flex-1">Voltar e editar</button>
            <button type="button" onClick={() => onConfirm(reason)} disabled={busy} className="adm-btn adm-btn-primary flex-1"><Check size={16} /> {busy ? "Salvando..." : "Confirmar e salvar"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
