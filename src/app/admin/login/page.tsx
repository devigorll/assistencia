"use client";

import { useEffect, useState } from "react";
import { Store } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { loginError } from "@/lib/security/errors";
import { AdminThemeToggle } from "@/components/admin/admin-theme-toggle";

const MAX_FAILS = 5;
const LOCK_SECONDS = 30;

export default function AdminLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [fails, setFails] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  // Espera visível após erros repetidos (conforto e freio extra; o limite real é do servidor de autenticação)
  useEffect(() => {
    if (lockedUntil <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [lockedUntil]);
  const waitSeconds = Math.max(0, Math.ceil((lockedUntil - now) / 1000));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading || waitSeconds > 0) return;
    setLoading(true);
    setError(null);
    try {
      const { error } = await createClient().auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        const n = fails + 1;
        setFails(n);
        if (n >= MAX_FAILS) { setLockedUntil(Date.now() + LOCK_SECONDS * 1000); setNow(Date.now()); setFails(0); }
        setError(loginError(error.message));
        setLoading(false);
        return;
      }
      // Navegação completa: garante que o servidor receba o cookie de sessão recém-criado
      // (se a conta tem verificação em duas etapas, o servidor leva à tela do código).
      window.location.assign("/admin");
    } catch {
      setError("Falha de conexão. Verifique sua internet e tente novamente.");
      setLoading(false);
    }
  }

  return (
    <main className="adm-bg flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-4">
        <form onSubmit={handleSubmit} className="adm-card space-y-5 p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-xl bg-accent text-accent-ink"><Store size={22} /></span>
            <div>
              <h1 className="text-xl font-black tracking-tight text-ink">Acesso administrativo</h1>
              <p className="text-sm text-muted">Entre para gerenciar a loja</p>
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="email" className="text-sm font-medium text-ink">E-mail</label>
            <input id="email" type="email" required autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} className="adm-input" />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="password" className="text-sm font-medium text-ink">Senha</label>
            <input id="password" type="password" required autoComplete="current-password" maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} className="adm-input" />
          </div>
          {error && <p role="alert" className="rounded-xl bg-bad/15 p-3 text-sm font-medium text-bad">{error}</p>}
          {waitSeconds > 0 && <p role="status" className="text-sm text-muted">Várias tentativas seguidas. Aguarde {waitSeconds}s para tentar de novo.</p>}
          <button type="submit" disabled={loading || waitSeconds > 0} className="adm-btn adm-btn-primary w-full">{loading ? "Entrando..." : "Entrar"}</button>
        </form>
        <div className="mx-auto w-fit rounded-full bg-side"><AdminThemeToggle variant="icon" /></div>
      </div>
    </main>
  );
}
