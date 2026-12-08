"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createPublicClient } from "@/lib/supabase/public";
import { friendlyError } from "@/lib/security/errors";

/** Aprovar ou recusar o orçamento pelo link de acompanhamento (a regra e o limite de abuso são do banco). */
export function BudgetActions({ token }: { token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"yes" | "no" | null>(null);
  const [confirmNo, setConfirmNo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function answer(approve: boolean) {
    if (busy) return;
    setBusy(approve ? "yes" : "no"); setError(null);
    const { error: err } = await createPublicClient().rpc("respond_service_budget", { p_token: token, p_approve: approve });
    setBusy(null);
    if (err) { setError(friendlyError(err, "Não foi possível registrar a sua resposta. Tente novamente.")); return; }
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Só iniciamos o conserto depois da sua aprovação.</p>
      {error && <p role="alert" className="rounded-xl border border-line bg-surface-2 p-3 text-sm font-semibold">{error}</p>}
      {!confirmNo ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void answer(true)} disabled={busy !== null} className="sh-btn sh-btn-primary">{busy === "yes" ? "Enviando..." : "Aprovar orçamento"}</button>
          <button type="button" onClick={() => setConfirmNo(true)} disabled={busy !== null} className="sh-btn sh-btn-outline">Recusar</button>
        </div>
      ) : (
        <div className="space-y-2 rounded-xl bg-surface-2 p-3">
          <p className="text-sm font-semibold">Recusar o orçamento? O aparelho ficará disponível para retirada, sem conserto.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => void answer(false)} disabled={busy !== null} className="sh-btn sh-btn-outline">{busy === "no" ? "Enviando..." : "Sim, recusar"}</button>
            <button type="button" onClick={() => setConfirmNo(false)} disabled={busy !== null} className="sh-btn sh-btn-outline">Voltar</button>
          </div>
        </div>
      )}
    </div>
  );
}
