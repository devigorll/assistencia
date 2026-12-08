import { requireRole } from "@/lib/auth/require-staff";
import { createClient } from "@/lib/supabase/server";
import { loadServiceCatalog } from "@/lib/repair/data";
import { SettingsSection } from "@/components/admin/settings-section";
import { ServiceCatalogManager } from "@/components/repair/service-catalog-manager";

export const dynamic = "force-dynamic";

export default async function ServicesSettingsPage() {
  const profile = await requireRole(["admin", "manager"]);
  const supabase = await createClient();
  const items = await loadServiceCatalog(supabase);
  return (
    <SettingsSection slug="servicos">
      <ServiceCatalogManager items={items} storeId={profile.store_id} />
    </SettingsSection>
  );
}
