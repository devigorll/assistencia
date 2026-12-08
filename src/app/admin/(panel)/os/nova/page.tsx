import { requireRole } from "@/lib/auth/require-staff";
import { createClient } from "@/lib/supabase/server";
import { loadTeam } from "@/lib/repair/data";
import { PageHeader } from "@/components/admin/page-header";
import { OsCreateForm } from "@/components/repair/os-create-form";

export const dynamic = "force-dynamic";

export default async function NewServiceOrderPage() {
  const profile = await requireRole(["admin", "manager", "staff"]);
  const supabase = await createClient();
  const team = await loadTeam(supabase, profile.store_id);
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title="Nova ordem de serviço" subtitle="Cadastre o cliente, o aparelho e o problema relatado." />
      <OsCreateForm team={team.filter((t) => ["technician", "admin", "manager"].includes(t.role))} />
    </div>
  );
}
