"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2, Copy, Send } from "lucide-react";
import { createPublicClient } from "@/lib/supabase/public";
import { friendlyError } from "@/lib/security/errors";
import { whatsappChatUrl } from "@/lib/whatsapp";

const BRANDS = ["Apple", "Samsung", "Motorola", "Xiaomi", "LG", "Asus", "Realme", "Infinix", "Nokia", "Positivo", "Multilaser"];

/** Solicitação de serviço feita pelo cliente. A validação e o limite de abuso são do banco (create_service_request). */
export function RequestForm({ storeId, storeName, whatsapp, defaultProblem }: { storeId: string; storeName: string; whatsapp: string | null; defaultProblem: string }) {
  const [f, setF] = useState({ name: "", phone: "", brand: "", model: "", problem: defaultProblem, website: "" });
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ code: string; token: string } | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => setKey(crypto.randomUUID()), []); // o mesmo envio repetido (duplo clique) não cria duas OS

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !key) return;
    if (f.website) { setDone({ code: "", token: "" }); return; } // campo-isca preenchido por robôs: finge sucesso e não envia
    setBusy(true); setError(null);
    const { data, error: err } = await createPublicClient().rpc("create_service_request", {
      p_store_id: storeId, p_name: f.name, p_phone: f.phone, p_brand: f.brand, p_model: f.model, p_problem: f.problem, p_idempotency_key: key,
    });
    setBusy(false);
    if (err) { setError(friendlyError(err, "Não foi possível enviar agora. Tente novamente ou fale conosco pelo WhatsApp.")); return; }
    const r = data as { code: string; tracking_token: string } | null;
    if (!r?.code) { setError("Não foi possível enviar agora. Tente novamente."); return; }
    setDone({ code: r.code, token: r.tracking_token });
  }

  if (done) {
    const link = typeof window !== "undefined" && done.token ? `${window.location.origin}/acompanhar/${done.token}` : "";
    // Abre a conversa com a LOJA já com o número da solicitação e o link de acompanhamento (fica salvo no histórico do cliente)
    const wa = done.token ? whatsappChatUrl(whatsapp, `Olá, ${storeName}! Acabei de solicitar um orçamento pelo site (${done.code}). Meu link de acompanhamento: ${link}`) : null;
    return (
      <div className="space-y-4 rounded-2xl border border-line bg-surface p-6 text-center sm:p-8" role="status">
        <CheckCircle2 size={44} className="mx-auto text-accent" />
        <h2 className="sh-display text-3xl">Solicitação enviada!</h2>
        <p className="text-muted">Recebemos o seu pedido{done.token ? <> — número <strong className="text-ink">{done.code}</strong></> : ""}. A equipe da {storeName} vai entrar em contato.</p>
        {done.token && (
          <>
            <p className="text-sm text-muted">Guarde este link para acompanhar o andamento e aprovar o orçamento:</p>
            <p className="break-all rounded-xl bg-surface-2 p-3 text-sm">{link}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Link href={`/acompanhar/${done.token}`} className="sh-btn sh-btn-primary">Acompanhar agora</Link>
              <button type="button" className="sh-btn sh-btn-outline" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* sem permissão: o link está na tela */ } }}><Copy size={16} /> {copied ? "Copiado!" : "Copiar link"}</button>
              {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="sh-btn sh-btn-outline">Avisar a loja no WhatsApp</a>}
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="relative space-y-4 rounded-2xl border border-line bg-surface p-5 sm:p-7">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">Seu nome<input required minLength={2} maxLength={120} autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="sh-field mt-1" /></label>
        <label className="block text-sm font-medium">WhatsApp / telefone<input required inputMode="tel" autoComplete="tel" maxLength={30} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="(11) 98888-7777" className="sh-field mt-1" /></label>
        <label className="block text-sm font-medium">Marca do aparelho<input required maxLength={40} list="req-brands" value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} className="sh-field mt-1" /></label>
        <datalist id="req-brands">{BRANDS.map((b) => <option key={b} value={b} />)}</datalist>
        <label className="block text-sm font-medium">Modelo<input required maxLength={60} value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} placeholder="Ex.: iPhone 12" className="sh-field mt-1" /></label>
      </div>
      <label className="block text-sm font-medium">O que está acontecendo?
        <textarea required minLength={3} maxLength={500} rows={4} value={f.problem} onChange={(e) => setF({ ...f, problem: e.target.value })} placeholder="Ex.: a tela quebrou e o toque não responde" className="sh-field mt-1" />
      </label>
      {/* campo-isca: invisível para pessoas */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden"><label>Site<input tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} /></label></div>
      <p className="text-xs text-muted">Não informe senhas. Ao enviar, você concorda que {storeName} use estes dados para falar com você sobre este atendimento.</p>
      {error && <p role="alert" className="rounded-xl border border-line bg-surface-2 p-3 text-sm font-semibold">{error}</p>}
      <button type="submit" disabled={busy || !key} className="sh-btn sh-btn-primary sh-btn-block"><Send size={16} /> {busy ? "Enviando..." : "Enviar solicitação"}</button>
    </form>
  );
}
