import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft, ExternalLink } from "lucide-react";
import { OFFICE_ROLES, requireRole } from "@/lib/auth/require-staff";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/admin/page-header";
import { ProductActions } from "@/components/admin/product-actions";
import { ProductImages } from "@/components/admin/product-images";
import { ProductForm } from "@/components/admin/product-form";
import { PRODUCT_SELECT, STATUS_LABEL, statusOf, type AdminProduct, type ProductDraft } from "@/lib/admin/products";
import { draftFromProduct } from "@/lib/admin/variants";
import { loadCategoriesByKind, loadDetails, loadInternalIds } from "@/lib/admin/stock";
import { ProductDetailsForm } from "@/components/admin/stock/product-details-form";
import { MovementHistory, type Movement } from "@/components/admin/stock/movement-history";

export const dynamic = "force-dynamic";

export default async function EditProductPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const profile = await requireRole(OFFICE_ROLES);
  const supabase = await createClient();
  const [{ data }, { cats }, { data: moves }, internalIds, details] = await Promise.all([
    supabase.from("products").select(`${PRODUCT_SELECT},updated_at`).eq("id", id).maybeSingle(),
    loadCategoriesByKind(supabase, "sale"),
    supabase.from("stock_movements")
      .select("id, type, quantity_before, quantity_change, quantity_after, reason, created_at, product_variants(label, size, color)")
      .eq("product_id", id).order("created_at", { ascending: false }).limit(30),
    loadInternalIds(supabase),
    loadDetails(supabase, [id]),
  ]);
  // Componente de uso interno tem página própria (sem preço de venda)
  if (internalIds?.has(id)) redirect(`/admin/estoque/interno/${id}`);
  const p = data as unknown as (AdminProduct & { updated_at: string }) | null;
  if (!p) notFound();

  const st = statusOf(p);
  const initial: ProductDraft = {
    name: p.name, description: p.description ?? "", category_id: p.category_id ?? "",
    price: Number(p.price).toFixed(2), promo_price: p.promo_price ? Number(p.promo_price).toFixed(2) : "",
    is_featured: p.is_featured, status: st, badge_override: p.badge_override ?? "",
  };
  // Se algo mudar no estoque (uma venda, por exemplo) e a página for recarregada, o formulário recomeça com os valores novos
  const stockSig = p.product_variants.map((v) => `${v.id}:${v.stock}:${v.is_active}`).join(",");

  const movements = (moves ?? []) as unknown as Movement[];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link href="/admin/estoque" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-muted transition hover:text-ink"><ChevronLeft size={18} /> Estoque · produtos para venda</Link>

      <PageHeader title={p.name} subtitle={<span className="flex flex-wrap items-center gap-2"><span className={`adm-badge ${st === "active" ? "bg-ink text-surface" : "bg-surface-2 text-muted"}`}>{STATUS_LABEL[st]}</span>{st === "active" && <a href={`/produto/${p.slug}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-ink underline underline-offset-4">Ver no site <ExternalLink size={14} /></a>}</span>} />

      {sp.novo && <p role="status" className="rounded-xl bg-good/15 p-4 text-sm font-semibold text-good">Produto cadastrado! Agora <a href="#fotos" className="underline">adicione as fotos</a>.</p>}
      {sp.salvo && <p role="status" className="rounded-xl bg-good/15 p-4 text-sm font-semibold text-good">Alterações salvas. O site já foi atualizado.</p>}

      <ProductForm key={`${p.updated_at}-${stockSig}`} mode="edit" productId={p.id} categories={cats} initial={initial} initialVariants={draftFromProduct(p)} />

      <section id="fotos" className="adm-card scroll-mt-20 space-y-4 p-4 sm:p-5">
        <div>
          <h2 className="text-base font-bold text-ink">Fotos</h2>
          <p className="text-sm text-muted">A primeira foto é a principal (aparece no catálogo). Use “Trocar” para substituir uma foto por outra.</p>
        </div>
        <ProductImages productId={p.id} productName={p.name} images={p.product_images} storeId={profile.store_id} />
      </section>

      <ProductDetailsForm productId={p.id} details={details.get(p.id) ?? null} salePrice={Number(p.promo_price ?? p.price)} />

      <MovementHistory movements={movements} />

      <section className="adm-card space-y-3 p-4 sm:p-5">
        <h2 className="text-base font-bold text-ink">Situação do produto</h2>
        <p className="text-sm text-muted">Indisponibilizar tira do site temporariamente. Arquivar tira de circulação e guarda os dados. Excluir remove para sempre.</p>
        <ProductActions product={{ id: p.id, name: p.name, status: st }} isAdmin={profile.role === "admin"} afterDelete="/admin/estoque" full />
      </section>
    </div>
  );
}
