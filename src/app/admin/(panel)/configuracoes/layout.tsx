import type { ReactNode } from "react";
import { PageHeader } from "@/components/admin/page-header";
import { SettingsNav } from "@/components/admin/settings-nav";
import { requireStaff } from "@/lib/auth/require-staff";

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const profile = await requireStaff();
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader title="Configurações" subtitle="Serviços, personalização do site e segurança do painel." />
      <SettingsNav role={profile.role} />
      {children}
    </div>
  );
}
