"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { BADGE_OPTIONS, STATUS_HELP, STATUS_LABEL, parseMoney, type ProductDraft, type Status } from "@/lib/admin/products";
import { diffDraft, toPayload, validateDraft, type VariantsDraft } from "@/lib/admin/variants";
import { VariantEditor } from "./variant-editor";
import { ChangeReviewDialog } from "./change-review-dialog";
import { friendlyError } from "@/lib/security/errors";

export type { ProductDraft };

type Props = {
  mode: "create" | "edit";
  productId?: string;
  categories: { id: string; name: string }[];
  initial: ProductDraft;
  initialVariants: VariantsDraft;
};

const STATUSES: Status[] = ["active", "unavailable", "archived"];
const lbl = "block text-sm font-medium text-ink";

export function ProductForm({ mode, productId, categories, initial, initialVariants }: Props) {
  const router = useRouter();
  const [f, setF] = useState<ProductDraft>(initial);
  const [v, setV] = useState<VariantsDraft>(initialVariants);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof ProductDraft>(k: K, val: ProductDraft[K]) => setF((s) => ({ ...s, [k]: val }));
  const changes = useMemo(() => (mode === "edit" ? diffDraft(v) : []), [mode, v]);
  // Só dá para ligar/desligar "tem variações" no cadastro novo ou em produto simples sem histórico de opções
  const canToggle = mode === "create" || (!initialVariants.hasOptions && v.rows.filter((r) => !r.removed).length <= 1);

  function validate(): string | null {
    if (f.name.trim().length < 2) return "Informe o nome do produto.";
    const price = parseMoney(f.price);
    if (!Number.isFinite(price) || price < 0) return "Informe um preço válido.";
    if (f.promo_price.trim()) {
      const promo = parseMoney(f.promo_price);
      if (!Number.isFinite(promo) || promo < 0 || promo >= price) return "O preço promocional deve ser menor que o preço normal.";
    }
    return validateDraft(v);
  }

  async function save(reason: string) {
    if (busy) return;
    setError(null); setBusy(true);
    const payload = {
      name: f.name.trim(), description: f.description, category_id: f.category_id || null,
      price: parseMoney(f.price), promo_price: f.promo_price.trim() ? parseMoney(f.promo_price) : null,
      is_featured: f.is_featured, status: f.status, badge_override: f.badge_override || null,
      reason: reason.trim() || null,
      ...toPayload(v),
    };
    const { data, error: err } = await createClient().rpc("admin_save_product", { p_id: productId ?? null, p_data: payload });
    setBusy(false);
    if (err) { setError(friendlyError(err)); return; }
    const r = data as { ok: boolean; id: string } | null;
    if (!r?.ok) { setError("Não foi possível salvar o produto."); return; }
    setReview(false);
    router.push(`/admin/estoque/${r.id}?${mode === "create" ? "novo=1" : "salvo=1"}`);
    router.refresh();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const problem = validate();
    if (problem) { setError(problem); return; }
    setError(null);
    if (changes.length > 0) { setReview(true); return; } // mostra o que vai mudar antes de gravar
    void save("");
  }

  return (
    <>
    <form onSubmit={submit} className="space-y-6">
      <section className="adm-card space-y-4 p-4 sm:p-5">
        <h2 className="text-base font-bold text-ink">Informações</h2>
        <label className={lbl}>Nome do produto
          <input value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={120} required className="adm-input mt-1.5" />
        </label>
        <label className={lbl}>Descrição <span className="font-normal text-muted">(opcional)</span>
          <textarea value={f.description} onChange={(e) => set("description", e.target.value)} rows={3} maxLength={3000} className="adm-input mt-1.5 min-h-24 py-2.5" />
        </label>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className={lbl}>Categoria
            <select value={f.category_id} onChange={(e) => set("category_id", e.target.value)} className="adm-input mt-1.5">
              <option value="">Sem categoria</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className={lbl}>Preço (R$)
            <input inputMode="decimal" value={f.price} onChange={(e) => set("price", e.target.value)} placeholder="0,00" required className="adm-input mt-1.5" />
          </label>
          <label className={lbl}>Preço promocional <span className="font-normal text-muted">(opcional)</span>
            <input inputMode="decimal" value={f.promo_price} onChange={(e) => set("promo_price", e.target.value)} placeholder="0,00" className="adm-input mt-1.5" />
          </label>
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-ink">
          <input type="checkbox" checked={f.is_featured} onChange={(e) => set("is_featured", e.target.checked)} className="size-5 accent-[var(--accent)]" />
          Mostrar em “Em destaque” na página inicial
        </label>
      </section>

      <section className="adm-card space-y-4 p-4 sm:p-5">
        <h2 className="text-base font-bold text-ink">Situação no site</h2>
        <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Situação do produto">
          {STATUSES.map((s) => (
            <label key={s} className={`adm-card cursor-pointer p-3.5 transition ${f.status === s ? "border-accent ring-2 ring-accent/30" : ""}`}>
              <input type="radio" name="status" value={s} checked={f.status === s} onChange={() => set("status", s)} className="sr-only" />
              <span className="block text-sm font-bold text-ink">{STATUS_LABEL[s]}</span>
              <span className="mt-0.5 block text-xs text-muted">{STATUS_HELP[s]}</span>
            </label>
          ))}
        </div>
        <label className={lbl}>Selo
          <select value={f.badge_override} onChange={(e) => set("badge_override", e.target.value)} className="adm-input mt-1.5">
            {BADGE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <span className="mt-1 block text-xs font-normal text-muted">Escolher um selo aqui é uma decisão sua: as regras automáticas não mudam esse produto. “Automático” usa as regras de Novidade e Mais vendido.</span>
        </label>
      </section>

      <VariantEditor draft={v} setDraft={(fn) => setV(fn)} canToggle={canToggle} />

      <div className="adm-card sticky bottom-20 z-30 flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between lg:bottom-4">
        {error && !review ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p>
          : changes.length > 0 ? <p className="text-sm font-semibold text-ink">{changes.length} {changes.length === 1 ? "alteração" : "alterações"} nas variações <span className="font-normal text-muted">· você confere antes de salvar</span></p>
          : <p className="text-xs text-muted">{mode === "create" ? "As fotos são enviadas logo depois de salvar." : "Edite as quantidades direto na lista acima."}</p>}
        <button type="submit" disabled={busy} className="adm-btn adm-btn-primary w-full sm:w-auto">{busy ? "Salvando..." : mode === "create" ? "Cadastrar produto" : changes.length > 0 ? "Revisar e salvar" : "Salvar alterações"}</button>
      </div>
    </form>

    {review && (
      <ChangeReviewDialog changes={changes} busy={busy} error={error} onConfirm={(reason) => void save(reason)}
        onCancel={() => { setReview(false); setError(null); }} onReload={() => { setReview(false); setError(null); router.refresh(); }} />
    )}
    </>
  );
}
