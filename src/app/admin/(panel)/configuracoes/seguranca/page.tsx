import { requireStaff } from "@/lib/auth/require-staff";
import { createClient } from "@/lib/supabase/server";
import { fmtDateTime } from "@/lib/dates";
import { SettingsSection } from "@/components/admin/settings-section";
import { PinForm } from "@/components/admin/pin-form";
import { MfaPanel } from "@/components/admin/mfa-panel";

export const dynamic = "force-dynamic";

export default async function SecurityPage() {
  const profile = await requireStaff();
  const supabase = await createClient();
  const { data } = await supabase.rpc("pin_status");
  const status = data as { is_set?: boolean; updated_at?: string | null } | null;
  const isSet = Boolean(status?.is_set);

  return (
    <SettingsSection slug="seguranca">
      <div className="max-w-xl space-y-6">
        <div className="adm-card flex flex-wrap items-center justify-between gap-2 p-4">
          <span className="text-sm font-semibold text-muted">Situação do código</span>
          <span className={`adm-badge ${isSet ? "bg-good/15 text-good" : "bg-warn/15 text-warn"}`}>{isSet ? "Definido" : "Ainda não definido"}</span>
          {status?.updated_at && <p className="w-full text-xs text-muted">Atualizado em {fmtDateTime(status.updated_at)}</p>}
        </div>

        <MfaPanel />

        <div className="adm-card p-5">
          {profile.role === "admin"
            ? <PinForm isSet={isSet} />
            : <p className="text-sm text-muted">Apenas administradores podem {isSet ? "alterar" : "definir"} o código.</p>}
        </div>
      </div>
    </SettingsSection>
  );
}
