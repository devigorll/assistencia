import { requireRole } from "@/lib/auth/require-staff";
import { PageHeader } from "@/components/admin/page-header";
import { CustomerForm } from "@/components/repair/customer-form";

export const dynamic = "force-dynamic";

export default async function NewCustomerPage() {
  await requireRole(["admin", "manager", "staff"]);
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader title="Novo cliente" />
      <CustomerForm />
    </div>
  );
}
