"use client";

import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { SignOutButton } from "@/components/admin/sign-out-button";

/** 2ª etapa do login (código do aplicativo autenticador). Só aparece para quem ativou a verificação em duas etapas. */
export default function MfaVerifyPage() {
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    createClient().auth.mfa.listFactors().then(({ data }) => {
      const f = data?.totp?.[0];
      if (f) setFactorId(f.id); else window.location.assign("/admin");
    });
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!factorId || busy) return;
    setBusy(true); setError(null);
    const { error: err } = await createClient().auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
    if (err) { setError("Código inválido ou expirado. Confira o aplicativo e tente de novo."); setBusy(false); setCode(""); return; }
    window.location.assign("/admin");
  }

  return (
    <main className="adm-bg flex min-h-dvh items-center justify-center p-4">
      <form onSubmit={submit} className="adm-card w-full max-w-sm space-y-5 p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-accent text-accent-ink"><ShieldCheck size={22} /></span>
          <div>
            <h1 className="text-xl font-black tracking-tight text-ink">Verificação em duas etapas</h1>
            <p className="text-sm text-muted">Digite o código de 6 dígitos do seu aplicativo autenticador.</p>
          </div>
        </div>
        <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" autoFocus
          placeholder="000000" aria-label="Código de 6 dígitos" className="adm-input text-center text-2xl font-bold tracking-[0.4em]" />
        {error && <p role="alert" className="rounded-xl bg-bad/15 p-3 text-sm font-medium text-bad">{error}</p>}
        <button type="submit" disabled={busy || code.length !== 6 || !factorId} className="adm-btn adm-btn-primary w-full">{busy ? "Verificando..." : "Confirmar"}</button>
        <SignOutButton className="w-full" />
      </form>
    </main>
  );
}
