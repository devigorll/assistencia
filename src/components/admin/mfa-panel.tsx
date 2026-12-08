"use client";

import { useCallback, useEffect, useState } from "react";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/security/errors";
import { ConfirmDialog } from "./confirm-dialog";

type Enroll = { factorId: string; qr: string; secret: string };

/** Verificação em duas etapas (TOTP) da própria conta. Cada pessoa da equipe ativa a sua. */
export function MfaPanel() {
  const [loading, setLoading] = useState(true);
  const [factorId, setFactorId] = useState<string | null>(null); // fator ativo (verificado)
  const [enroll, setEnroll] = useState<Enroll | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);

  const load = useCallback(async () => {
    const { data, error: err } = await createClient().auth.mfa.listFactors();
    if (err) setError(friendlyError(err));
    setFactorId(data?.totp?.[0]?.id ?? null);
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function start() {
    setBusy(true); setError(null); setMessage(null);
    const supabase = createClient();
    // remove tentativas antigas que nunca foram concluídas
    const { data: all } = await supabase.auth.mfa.listFactors();
    for (const f of all?.all ?? []) if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error: err } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Painel ${new Date().toISOString().slice(0, 10)}` });
    setBusy(false);
    if (err || !data) { setError(friendlyError(err, "Não foi possível iniciar a ativação.")); return; }
    setEnroll({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    setCode("");
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!enroll || busy) return;
    setBusy(true); setError(null);
    const { error: err } = await createClient().auth.mfa.challengeAndVerify({ factorId: enroll.factorId, code: code.trim() });
    setBusy(false);
    if (err) { setError("Código inválido. Confira o aplicativo e tente de novo."); setCode(""); return; }
    setEnroll(null);
    setMessage("Verificação em duas etapas ativada. No próximo login será pedido o código.");
    await load();
  }

  async function turnOff() {
    if (!factorId) return;
    setBusy(true); setError(null);
    const { error: err } = await createClient().auth.mfa.unenroll({ factorId });
    setBusy(false); setConfirmOff(false);
    if (err) { setError(friendlyError(err, "Não foi possível desativar.")); return; }
    setMessage("Verificação em duas etapas desativada.");
    await load();
  }

  if (loading) return <div className="adm-card h-28 animate-pulse" aria-hidden="true" />;

  return (
    <div className="adm-card space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {factorId ? <ShieldCheck size={20} className="text-good" /> : <ShieldOff size={20} className="text-muted" />}
          <h3 className="text-base font-bold text-ink">Verificação em duas etapas</h3>
        </div>
        <span className={`adm-badge ${factorId ? "bg-good/15 text-good" : "bg-warn/15 text-warn"}`}>{factorId ? "Ativada" : "Desativada"}</span>
      </div>
      <p className="text-sm text-muted">Além da senha, o login pede um código de 6 dígitos de um aplicativo autenticador (Google Authenticator, Microsoft Authenticator, Authy, 1Password...). Protege a conta mesmo que a senha vaze. Recomendado para administradores.</p>

      {message && <p role="status" className="rounded-xl bg-good/15 p-3 text-sm font-semibold text-good">{message}</p>}
      {error && <p role="alert" className="rounded-xl bg-bad/15 p-3 text-sm font-semibold text-bad">{error}</p>}

      {enroll ? (
        <form onSubmit={confirm} className="space-y-4">
          <ol className="list-decimal space-y-2 pl-5 text-sm text-ink">
            <li>Abra o aplicativo autenticador e escaneie o QR code.</li>
            <li>Digite o código de 6 dígitos que o aplicativo mostrar.</li>
          </ol>
          <div className="flex flex-wrap items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={enroll.qr} alt="QR code para o aplicativo autenticador" width={160} height={160} className="rounded-xl border border-line bg-white p-2" />
            <div className="min-w-0 space-y-1 text-xs text-muted">
              <p>Sem câmera? Digite esta chave no aplicativo:</p>
              <code className="block break-all rounded-lg bg-surface-2 p-2 text-sm font-semibold text-ink">{enroll.secret}</code>
            </div>
          </div>
          <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000"
            aria-label="Código de 6 dígitos" className="adm-input max-w-[12rem] text-center text-xl font-bold tracking-[0.3em]" />
          <div className="flex gap-2">
            <button type="submit" disabled={busy || code.length !== 6} className="adm-btn adm-btn-primary">{busy ? "Verificando..." : "Ativar"}</button>
            <button type="button" disabled={busy} onClick={() => { setEnroll(null); setError(null); }} className="adm-btn">Cancelar</button>
          </div>
        </form>
      ) : factorId ? (
        <button type="button" disabled={busy} onClick={() => setConfirmOff(true)} className="adm-btn adm-btn-danger">Desativar</button>
      ) : (
        <button type="button" disabled={busy} onClick={() => void start()} className="adm-btn adm-btn-primary">{busy ? "Preparando..." : "Ativar verificação em duas etapas"}</button>
      )}

      {confirmOff && (
        <ConfirmDialog title="Desativar a verificação em duas etapas?" confirmLabel="Desativar" loading={busy}
          description="Sua conta voltará a depender só da senha. Você poderá ativar de novo quando quiser."
          onConfirm={() => void turnOff()} onCancel={() => setConfirmOff(false)} />
      )}
    </div>
  );
}
