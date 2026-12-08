import { OFFICE_ROLES, requireRole } from "@/lib/auth/require-staff";
import { createClient } from "@/lib/supabase/server";
import { SettingsSection } from "@/components/admin/settings-section";
import { CategoryImages, type AdminCategory } from "@/components/admin/category-images";

export const dynamic = "force-dynamic";

export default async function CustomizationPage() {
  const profile = await requireRole(OFFICE_ROLES);
  const supabase = await createClient();
  // Só categorias de VENDA aparecem no site (as de uso interno ficam fora). Antes da 0021, todas.
  let res = await supabase.from("categories").select("id, name, image_url, is_active").eq("stock_kind", "sale").order("position");
  if (res.error) res = await supabase.from("categories").select("id, name, image_url, is_active").order("position");
  const { data, error } = res;

  return (
    <SettingsSection slug="personalizacao">
      <div className="space-y-3">
        <div>
          <h3 className="text-base font-bold text-ink">Imagens das categorias</h3>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Escolha a imagem de cada card de categoria de produtos da página inicial. Ela é independente das fotos dos produtos: trocar aqui não altera nenhum produto.
            Use imagens verticais (proporção 4:5, ex.: 800 × 1000 px), em JPG, PNG, WebP ou AVIF, até 5 MB.
          </p>
        </div>
        {error ? (
          <p role="alert" className="rounded-xl bg-bad/15 p-4 text-sm font-semibold text-bad">
            Não foi possível carregar as categorias. Se esta é a primeira vez nesta versão, aplique a migração <code>0014_category_images.sql</code> no Supabase. ({error.message})
          </p>
        ) : (
          <CategoryImages categories={(data ?? []) as AdminCategory[]} storeId={profile.store_id} />
        )}
      </div>
    </SettingsSection>
  );
}
