"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ImagePlus, RotateCcw, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { IMAGE_TYPES } from "@/lib/admin/products";
import { imagePath, removeImageByPath, removeImageByUrl, uploadImage, validateImage } from "@/lib/admin/uploads";
import { DEFAULT_CATEGORY_IMAGE } from "@/lib/defaults";
import { isValidImageUrl } from "@/lib/hero-image";
import { ConfirmDialog } from "./confirm-dialog";
import { friendlyError } from "@/lib/security/errors";

export type AdminCategory = { id: string; name: string; image_url: string | null; is_active: boolean };
type Pending = { file: File; preview: string };

/**
 * Imagens dos cards de categoria da página inicial. Independentes das fotos dos produtos:
 * o arquivo vai para <loja>/categories/<categoria>/ e o endereço é gravado em categories.image_url.
 */
export function CategoryImages({ categories, storeId }: { categories: AdminCategory[]; storeId: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const target = useRef<string | null>(null);
  const [pending, setPending] = useState<Record<string, Pending>>({});
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [resetting, setResetting] = useState<AdminCategory | null>(null);

  // libera as pré-visualizações (memória do navegador) ao sair da tela
  useEffect(() => () => Object.values(pendingRef.current).forEach((p) => URL.revokeObjectURL(p.preview)), []);

  const setError = (id: string, msg: string | null) => setErrors((e) => { const n = { ...e }; if (msg) n[id] = msg; else delete n[id]; return n; });

  function discard(id: string) {
    const p = pendingRef.current[id];
    if (p) URL.revokeObjectURL(p.preview);
    setPending((s) => { const n = { ...s }; delete n[id]; return n; });
  }

  function onPick(file: File | undefined) {
    const id = target.current;
    target.current = null;
    if (inputRef.current) inputRef.current.value = "";
    if (!file || !id) return;
    setNotice(null);
    const problem = validateImage(file);
    if (problem) { setError(id, problem); return; }
    setError(id, null);
    discard(id);
    setPending((s) => ({ ...s, [id]: { file, preview: URL.createObjectURL(file) } }));
  }

  async function save(cat: AdminCategory) {
    const p = pending[cat.id];
    if (!p || busy) return;
    setError(cat.id, null); setNotice(null); setBusy(cat.id);
    const supabase = createClient();
    let uploaded: { path: string; url: string } | null = null;
    try {
      uploaded = await uploadImage(supabase, imagePath(storeId, `categories/${cat.id}`, p.file), p.file);
      const { data, error } = await supabase.from("categories").update({ image_url: uploaded.url }).eq("id", cat.id).select("id");
      if (error) throw new Error(friendlyError(error));
      if (!data || data.length === 0) throw new Error("Não foi possível salvar: a categoria não foi encontrada.");
      await removeImageByUrl(supabase, cat.image_url); // apaga a imagem anterior (melhor esforço)
      discard(cat.id);
      setNotice(`Imagem de “${cat.name}” atualizada. Já aparece na loja.`);
      router.refresh();
    } catch (e) {
      if (uploaded) await removeImageByPath(supabase, uploaded.path); // não deixa arquivo órfão se a gravação falhar
      setError(cat.id, friendlyError(e, "Falha ao salvar a imagem."));
    }
    setBusy(null);
  }

  async function restoreDefault() {
    const cat = resetting;
    if (!cat) return;
    setBusy(cat.id); setNotice(null); setError(cat.id, null);
    const supabase = createClient();
    const { error } = await supabase.from("categories").update({ image_url: null }).eq("id", cat.id);
    if (error) { setError(cat.id, friendlyError(error)); setBusy(null); setResetting(null); return; }
    await removeImageByUrl(supabase, cat.image_url);
    setBusy(null); setResetting(null);
    setNotice(`“${cat.name}” voltou a usar a imagem padrão.`);
    router.refresh();
  }

  if (categories.length === 0) {
    return <p className="rounded-xl border border-dashed border-line p-8 text-center text-sm text-muted">Nenhuma categoria cadastrada ainda.</p>;
  }

  return (
    <div className="space-y-4">
      <input ref={inputRef} type="file" accept={IMAGE_TYPES.join(",")} hidden onChange={(e) => onPick(e.target.files?.[0])} />
      {notice && <p role="status" className="flex items-center gap-2 rounded-xl bg-good/15 p-3 text-sm font-semibold text-good"><Check size={16} /> {notice}</p>}

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {categories.map((c) => {
          const p = pending[c.id];
          const custom = isValidImageUrl(c.image_url);
          const src = p ? p.preview : custom ? (c.image_url as string) : DEFAULT_CATEGORY_IMAGE;
          const working = busy === c.id;
          return (
            <li key={c.id} className="adm-card flex flex-col overflow-hidden">
              {/* Prévia no mesmo formato do card da loja */}
              <div className="relative aspect-[4/5] bg-surface-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={`Imagem da categoria ${c.name}`} loading="lazy" className="absolute inset-0 size-full object-cover" />
                <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                <span className="absolute inset-x-0 bottom-0 p-3 text-lg font-black uppercase leading-none tracking-tight text-white sm:text-xl">{c.name}</span>
                <div className="absolute left-2 top-2 flex flex-wrap gap-1">
                  {p ? <span className="adm-badge bg-accent text-accent-ink">Nova (não salva)</span>
                    : <span className="adm-badge bg-surface text-ink">{custom ? "Personalizada" : "Padrão"}</span>}
                  {!c.is_active && <span className="adm-badge bg-surface text-muted">Oculta na loja</span>}
                </div>
                {working && <div className="absolute inset-0 grid place-items-center bg-black/50 text-sm font-semibold text-white" role="status">Salvando...</div>}
              </div>

              <div className="space-y-2 p-2.5">
                {errors[c.id] && <p role="alert" className="rounded-lg bg-bad/15 p-2 text-xs font-semibold text-bad">{errors[c.id]}</p>}
                {p ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => void save(c)} disabled={busy !== null} className="adm-btn adm-btn-primary min-h-11 px-2"><Check size={16} /> Salvar</button>
                    <button type="button" onClick={() => discard(c.id)} disabled={busy !== null} className="adm-btn min-h-11 px-2"><X size={16} /> Cancelar</button>
                  </div>
                ) : (
                  <>
                    <button type="button" disabled={busy !== null} onClick={() => { target.current = c.id; inputRef.current?.click(); }} className="adm-btn min-h-11 w-full px-2">
                      <ImagePlus size={16} /> {custom ? "Trocar imagem" : "Escolher imagem"}
                    </button>
                    {custom && (
                      <button type="button" disabled={busy !== null} onClick={() => setResetting(c)} className="flex min-h-10 w-full items-center justify-center gap-1.5 text-xs font-semibold text-muted transition hover:text-ink disabled:opacity-50">
                        <RotateCcw size={13} /> Voltar ao padrão
                      </button>
                    )}
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {resetting && (
        <ConfirmDialog title="Voltar à imagem padrão?" confirmLabel="Voltar ao padrão" loading={busy !== null}
          description={`O card “${resetting.name}” deixa de usar a imagem personalizada. As fotos dos produtos não são afetadas.`}
          onConfirm={() => void restoreDefault()} onCancel={() => setResetting(null)} />
      )}
    </div>
  );
}
